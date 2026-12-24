/**
 * Combines the stories and the story map of one solution. Stories, steps and
 * activities are numbered per solution, so two people can give the same number
 * to different things. A story points at its step by name, so stories are
 * matched to steps before anything is renamed.
 */
import type { Entity, Story, StoryMapActivity, StoryMapStep } from "@/app/lib/schemas";
import { resolveBackbone } from "@/app/lib/story-backbone";
import { combineOrder, idKeeper, pick, pickFields, same, type Three } from "./three-way";

export interface RenumberedStory {
  solutionId: string;
  from: string;
  to: string;
}

type AddClash = (text: string) => void;
type Side = "base" | "mine" | "theirs";
const SIDES: Side[] = ["base", "mine", "theirs"];

const STORY_FIELDS: Record<string, string> = {
  title: "title",
  narrative: "narrative",
  context: "context",
  acceptanceCriteria: "acceptance criteria",
  humanVerification: "human verification",
  outOfScope: "out of scope",
  dependencies: "dependencies",
  analyticsEvents: "analytics events",
  iteration: "slice",
  persona: "persona",
  done: "done mark",
};

const LONG_FIELDS = ["narrative", "context", "acceptanceCriteria", "humanVerification"] as const;

/** Deleting the last story frees its number, so a new story can carry the number of a deleted one. */
function isReusedNumber(before: Story, now: Story): boolean {
  const written = LONG_FIELDS.filter((f) => before[f]);
  return before.title !== now.title && written.length > 0 && written.every((f) => !same(before[f], now[f]));
}

/**
 * With no text to compare, a new title can be a rename or another story on the
 * same number. Tells who gave it the title, unless both did.
 */
function retitledBy({ base, mine, theirs }: Three<Story>): "mine" | "theirs" | null {
  if (!base || !mine || !theirs || LONG_FIELDS.some((f) => base[f])) return null;
  const [byMine, byTheirs] = [mine.title !== base.title, theirs.title !== base.title];
  return byMine === byTheirs ? null : byMine ? "mine" : "theirs";
}

interface StoryRow extends Three<Story> {
  key: string;
}

function matchStories(base: Story[], mine: Story[], theirs: Story[]): StoryRow[] {
  const rows = new Map<string, StoryRow>();
  for (const story of base) rows.set(story.id, { key: story.id, base: story, mine: undefined, theirs: undefined });
  const place = (story: Story, side: "mine" | "theirs") => {
    const row = rows.get(story.id);
    if (row?.base && !isReusedNumber(row.base, story)) {
      row[side] = story;
      return;
    }
    // New on this side. The same number and title on both sides is one story.
    const key = `new:${story.id}:${story.title}`;
    const added = rows.get(key) ?? { key, base: undefined, mine: undefined, theirs: undefined };
    added[side] = story;
    rows.set(key, added);
  };
  for (const story of theirs) place(story, "theirs");
  for (const story of mine) place(story, "mine");
  return [...rows.values()];
}

// ── Story map ─────────────────────────────────────────────────────────────

const nameKey = (...names: string[]) => `new:${names.join("\u0000")}`;

interface MapIndex {
  activities: Map<string, StoryMapActivity>;
  steps: Map<string, { step: StoryMapStep; activityKey: string }>;
  /** Step keys per activity key, in order. */
  order: Map<string, string[]>;
  /** The step a story belongs to. */
  stepOf: (story: Story) => string;
}

/** Finds the same activity or step in the starting version: by name first, then by number after a rename. */
function matcher(baseItems: { key: string; id: string; name: string }[], names: Set<string>) {
  const taken = new Set<string>();
  return (id: string, name: string): string | undefined => {
    const match =
      baseItems.find((b) => b.name === name && !taken.has(b.key)) ??
      baseItems.find((b) => b.id === id && !taken.has(b.key) && !names.has(b.name));
    if (match) taken.add(match.key);
    return match?.key;
  };
}

function indexMap(solution: Entity, base: MapIndex | null): MapIndex {
  const backbone = resolveBackbone(solution);
  const index: MapIndex = { activities: new Map(), steps: new Map(), order: new Map(), stepOf: () => "" };
  const byName = new Map<string, string>();
  const stepName = (activity: string, step: string) => nameKey(activity, step);

  const baseActivities = [...(base?.activities ?? [])].map(([key, a]) => ({ key, id: a.id, name: a.name }));
  const baseSteps = [...(base?.steps ?? [])].map(([key, s]) => ({
    key, id: s.step.id, name: stepName(base!.activities.get(s.activityKey)!.name, s.step.name),
  }));
  const matchActivity = matcher(baseActivities, new Set(backbone.map((a) => a.name)));
  const matchStep = matcher(baseSteps, new Set(backbone.flatMap((a) => a.steps.map((s) => stepName(a.name, s.name)))));

  for (const activity of backbone) {
    const activityKey = base ? matchActivity(activity.id, activity.name) ?? nameKey(activity.name) : activity.id;
    index.activities.set(activityKey, activity);
    index.order.set(activityKey, []);
    for (const step of activity.steps) {
      const name = stepName(activity.name, step.name);
      const key = base ? matchStep(step.id, name) ?? name : step.id;
      index.steps.set(key, { step, activityKey });
      index.order.get(activityKey)!.push(key);
      byName.set(name, key);
    }
  }
  index.stepOf = (story) => byName.get(stepName(story.activity, story.task))!;
  return index;
}

function combineMaps(
  maps: Record<Side, MapIndex>,
  stories: { row: StoryRow; story: Story }[],
  solutionTitle: string,
  addClash: AddClash,
): StoryMapActivity[] {
  const { base, mine, theirs } = maps;

  // Where each story ended up, by step rather than by name
  const stepOfStory = new Map<Story, string>();
  for (const { row, story } of stories) {
    const at = (side: Side) => row[side] && maps[side].stepOf(row[side]);
    const key = pick({ base: at("base"), mine: at("mine") ?? at("theirs"), theirs: at("theirs") ?? at("mine") }, () =>
      addClash(`You and someone else moved the story "${story.title}" to different steps.`)
    );
    stepOfStory.set(story, key!);
  }
  const used = new Set(stepOfStory.values());

  const steps = new Map<string, { step: StoryMapStep; activityKey: string }>();
  for (const key of new Set([...theirs.steps.keys(), ...mine.steps.keys(), ...base.steps.keys()])) {
    const [b, m, t] = [base.steps.get(key), mine.steps.get(key), theirs.steps.get(key)];
    const name = (m ?? t ?? b)!.step.name;
    if (b && (!m || !t)) {
      const left = m ?? t;
      if (b.step.status !== undefined) {
        const changed = left && (!same({ ...left.step, id: "" }, { ...b.step, id: "" }) || left.activityKey !== b.activityKey);
        if (changed || used.has(key)) {
          addClash(`One of you deleted the story map step "${name}" in "${solutionTitle}", and the other changed it or added a story to it.`);
        }
        continue;
      }
      // Without a status, a step is there only while it has stories
      if (used.has(key)) steps.set(key, left ?? b);
      continue;
    }
    if (!m || !t) {
      steps.set(key, (m ?? t)!);
      continue;
    }
    const step = pickFields({ base: b?.step, mine: m.step, theirs: t.step }, ["id"], () =>
      addClash(`You and someone else changed the story map step "${name}" in "${solutionTitle}".`)
    );
    const activityKey = pick({ base: b?.activityKey, mine: m.activityKey, theirs: t.activityKey }, () =>
      addClash(`You and someone else moved the story map step "${name}" to different activities.`)
    )!;
    steps.set(key, { step: { ...step, id: (b ?? t).step.id }, activityKey });
  }

  const activityKeys = new Set([...steps.values()].map((s) => s.activityKey));
  const order = combineOrder(
    [...base.activities.keys()], [...mine.activities.keys()], [...theirs.activities.keys()], activityKeys,
  );
  const allActivityIds = SIDES.flatMap((side) => [...maps[side].activities.values()].map((a) => a.id));
  const allStepIds = SIDES.flatMap((side) => [...maps[side].steps.values()].map((s) => s.step.id));
  const activityId = idKeeper("activity", allActivityIds);
  const stepId = idKeeper("step", allStepIds);
  // Numbers go first to what was there before, then to theirs, then to yours
  const rank = (from: "activities" | "steps") => (a: string, b: string) => {
    const of = (key: string) => (base[from].has(key) ? 0 : theirs[from].has(key) ? 1 : 2);
    return of(a) - of(b);
  };

  const activities = new Map<string, StoryMapActivity>();
  for (const key of [...order].sort(rank("activities"))) {
    const [b, m, t] = [base.activities.get(key), mine.activities.get(key), theirs.activities.get(key)];
    const known = (m ?? t ?? b)!;
    const fields = m && t
      ? pickFields({ base: b, mine: m, theirs: t }, ["id", "steps"], () =>
          addClash(`You and someone else changed the story map activity "${known.name}" in "${solutionTitle}".`)
        )
      : known;
    activities.set(key, { ...fields, id: activityId((b ?? t ?? m)!.id), steps: [] });
  }

  const called = (all: Iterable<StoryMapActivity>, name: string) => [...all].filter((a) => a.name === name).length;
  for (const { name } of activities.values()) {
    // A map can already have had two of them before the pull
    const already = Math.max(1, called(mine.activities.values(), name), called(theirs.activities.values(), name));
    if (called(activities.values(), name) > already) {
      addClash(`Two activities are now called "${name}" in the story map of "${solutionTitle}".`);
    }
  }

  const stepIds = new Map([...steps.keys()].sort(rank("steps")).map((key) => [key, stepId(steps.get(key)!.step.id)]));
  for (const [activityKey, activity] of activities) {
    const members = new Set([...steps].filter(([, s]) => s.activityKey === activityKey).map(([key]) => key));
    const lists = SIDES.map((side) => maps[side].order.get(activityKey) ?? []);
    for (const key of combineOrder(lists[0], lists[1], lists[2], members)) {
      const step = { ...steps.get(key)!.step, id: stepIds.get(key)! };
      if (activity.steps.some((s) => s.name === step.name)) {
        addClash(`Two steps are now called "${step.name}" in the story map of "${solutionTitle}".`);
      }
      activity.steps.push(step);
    }
  }

  for (const [story, key] of stepOfStory) {
    const at = steps.get(key);
    if (!at) continue; // the step's deletion is already reported
    story.task = at.step.name;
    story.activity = activities.get(at.activityKey)!.name;
  }
  return order.map((key) => activities.get(key)!);
}

/** Sets `stories` and `backbone` on the combined solution. Returns the stories that got a new number. */
export function combineStories(
  { base, mine, theirs }: { base: Entity; mine: Entity; theirs: Entity },
  into: Entity,
  addClash: AddClash,
): RenumberedStory[] {
  const part = (e: Entity) => ({ stories: e.stories ?? [], backbone: e.backbone ?? [] });
  const from = same(part(mine), part(theirs)) || same(part(mine), part(base)) ? theirs
    : same(part(theirs), part(base)) ? mine
    : null;
  if (from) {
    if (from.stories) into.stories = structuredClone(from.stories);
    if (from.backbone) into.backbone = structuredClone(from.backbone);
    return [];
  }

  const rows = matchStories(part(base).stories, part(mine).stories, part(theirs).stories);
  const hasMap = [base, mine, theirs].some((e) => part(e).backbone.length > 0);
  const baseMap = hasMap ? indexMap(base, null) : null;
  const maps = baseMap && { base: baseMap, mine: indexMap(mine, baseMap), theirs: indexMap(theirs, baseMap) };
  /** Renaming a step renames it on its stories too, which isn't an edit of the story. */
  const isEdited = (before: Story, now: Story, side: "mine" | "theirs") => {
    const stayed = maps && maps[side].stepOf(now) === maps.base.stepOf(before);
    return !same(now, stayed ? { ...before, activity: now.activity, task: now.task } : before);
  };
  const kept = new Map<string, { row: StoryRow; story: Story }>();
  for (const row of rows) {
    const known = (row.mine ?? row.theirs ?? row.base)!;
    if (row.base && (!row.mine || !row.theirs)) {
      const left = row.mine ?? row.theirs;
      if (left && isEdited(row.base, left, row.mine ? "mine" : "theirs")) {
        const [who, other] = row.mine ? ["Someone else", "you"] : ["You", "someone else"];
        addClash(`${who} deleted the story "${known.title}", and ${other} changed it.`);
      }
      continue;
    }
    if (!row.mine || !row.theirs) {
      kept.set(row.key, { row, story: structuredClone(known) });
      continue;
    }
    const retitled = retitledBy(row);
    const other = retitled === "mine" ? "theirs" : "mine";
    if (retitled && isEdited(row.base!, row[other]!, other)) {
      const [who, them] = retitled === "mine" ? ["You", "someone else"] : ["Someone else", "you"];
      addClash(`${who} renamed the story "${row.base!.title}" or replaced it with another one, and ${them} changed it.`);
      kept.set(row.key, { row, story: structuredClone(known) });
      continue;
    }
    // Steps are renamed on the stories too, so with a story map they are combined by step below
    const skip = hasMap ? ["doneAt", "activity", "task"] : ["doneAt"];
    const story = structuredClone(pickFields({ base: row.base, mine: row.mine, theirs: row.theirs }, skip, (field) =>
      addClash(
        field === "activity" || field === "task"
          ? `You and someone else moved the story "${known.title}" to different steps.`
          : `You and someone else changed the ${STORY_FIELDS[field] ?? "details"} of the story "${known.title}".`
      )
    ));
    const doneAt = same(story.done, row.theirs.done) ? row.theirs.doneAt ?? row.mine.doneAt : row.mine.doneAt;
    if (story.done && doneAt) story.doneAt = doneAt;
    kept.set(row.key, { row, story });
  }

  const keys = (side: "base" | "mine" | "theirs") => {
    const byStory = new Map(rows.map((row) => [row[side], row.key]));
    return part({ base, mine, theirs }[side]).stories.map((s) => byStory.get(s)!);
  };
  const order = combineOrder(keys("base"), keys("mine"), keys("theirs"), new Set(kept.keys()));

  const renumbered: RenumberedStory[] = [];
  const storyId = idKeeper("story", [base, mine, theirs].flatMap((e) => part(e).stories.map((s) => s.id)));
  const rank = (key: string) => (kept.get(key)!.row.base ? 0 : kept.get(key)!.row.theirs ? 1 : 2);
  for (const key of [...order].sort((a, b) => rank(a) - rank(b))) {
    const { row, story } = kept.get(key)!;
    const id = storyId(story.id);
    if (id !== story.id && row.mine) renumbered.push({ solutionId: into.id, from: story.id, to: id });
    story.id = id;
  }

  if (maps) into.backbone = combineMaps(maps, [...kept.values()], into.title, addClash);
  into.stories = order.map((key) => kept.get(key)!.story);
  return renumbered;
}
