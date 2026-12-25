/**
 * Combines the stories and the story map of one solution. Stories, steps and
 * activities are numbered per solution, so two people can give the same number
 * to different things. A story points at its step by name, so stories are
 * matched to steps before anything is renamed.
 */
import type { Entity, Story, StoryMapActivity, StoryMapStep } from "@/app/lib/schemas";
import { resolveBackbone } from "@/app/lib/story-backbone";
import { clashKey, hadThing, type AddClash, type ClashPlace, type ClashWords, type Returned, type Shown } from "./clashes";
import { combineOrder, idKeeper, pick, pickFields, same, type Three } from "./three-way";

export interface RenumberedStory {
  solutionId: string;
  from: string;
  to: string;
}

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

/** The clashes the person was shown, and the approved version of the solution at that time. */
type ShownSolution = Pick<Shown, "listed"> & { theirs: Entity; words: ClashWords };

/** Tells a story apart in clash keys, also from one that had its number before. */
const rowPart = (row: StoryRow, id: string) => (row.base ? id : `new/${id}`);

/**
 * Stories both people changed, from the clashes the person was shown. Settling
 * one can change its title and texts, and it must still be the same story then.
 */
function listedStories(listed: Shown["listed"], solutionId: string): Set<string> {
  const prefix = `story:${solutionId}:`;
  return new Set([...listed.keys()].filter((key) => key.startsWith(prefix) && !key.endsWith(":deleted"))
    .map((key) => key.slice(prefix.length, key.lastIndexOf(":"))));
}

function matchStories(base: Story[], mine: Story[], theirs: Story[], known: Set<string>): StoryRow[] {
  const rows = new Map<string, StoryRow>();
  for (const story of base) rows.set(story.id, { key: story.id, base: story, mine: undefined, theirs: undefined });
  const place = (story: Story, side: "mine" | "theirs") => {
    const row = rows.get(story.id);
    if (row?.base && (known.has(story.id) || !isReusedNumber(row.base, story))) {
      row[side] = story;
      return;
    }
    // New on this side. The same number and title on both sides is one story.
    const key = known.has(`new/${story.id}`) ? `new:${story.id}` : `new:${story.id}:${story.title}`;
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
  stories: { row: StoryRow; story: Story; isReturned?: boolean }[],
  solution: Pick<Entity, "id" | "title">,
  addClash: AddClash,
  returned: Returned[],
  { listed, shownMap, words }: Pick<ShownSolution, "listed" | "words"> & { shownMap: MapIndex },
): StoryMapActivity[] {
  const { base, mine, theirs } = maps;
  const inMap = `in the story map of "${solution.title}"`;
  const about = (what: "step" | "activity" | "story", name: string, id: string, field: string) => ({
    place: { kind: what === "story" ? "story" : "story-map", id: solution.id, part: id, field } satisfies ClashPlace,
    where: `${what} "${name}" (id: ${id.replace("new/", "")}) ${inMap} (solution id: ${solution.id})`,
  });
  const wasListed = (kind: "story" | "story-map", part: string, field: string) =>
    listed.has(clashKey({ kind, id: solution.id, part, field }));
  const stepPlace = (map: MapIndex, key: string | undefined) => {
    const at = key === undefined ? undefined : map.steps.get(key);
    return at && { activity: map.activities.get(at.activityKey)!.name, task: at.step.name };
  };

  // Where each story ended up, by step rather than by name
  const stepOfStory = new Map<Story, string>();
  /** Steps with stories, and among them the ones somebody still wanted there. */
  const used = new Set<string>();
  const wanted = new Set<string>();
  for (const { row, story, isReturned } of stories) {
    const at = (side: Side) => row[side] && maps[side].stepOf(row[side]);
    // By now the story can have a new number
    const part = rowPart(row, (row.mine ?? row.theirs ?? row.base)!.id);
    const key = pick({ base: at("base"), mine: at("mine") ?? at("theirs"), theirs: at("theirs") ?? at("mine") }, () => {
      const { place, where } = about("story", story.title, part, "step");
      addClash({
        place, where,
        text: words.both(`moved the story "${story.title}" to different steps`, `moved the story "${story.title}" to another step`),
        before: stepPlace(base, at("base")), mine: stepPlace(mine, at("mine")), theirs: stepPlace(theirs, at("theirs")),
      });
    }, wasListed("story", part, "step"))!;
    stepOfStory.set(story, key);
    used.add(key);
    if (!isReturned) wanted.add(key);
  }

  const steps = new Map<string, { step: StoryMapStep; activityKey: string }>();
  for (const key of new Set([...theirs.steps.keys(), ...mine.steps.keys(), ...base.steps.keys()])) {
    const [b, m, t] = [base.steps.get(key), mine.steps.get(key), theirs.steps.get(key)];
    const name = (m ?? t ?? b)!.step.name;
    if (b && (!m || !t)) {
      const left = m ?? t;
      if (b.step.status !== undefined) {
        const isSame = (x: typeof b, y: typeof b | undefined) =>
          y && same({ ...x.step, id: "" }, { ...y.step, id: "" }) && x.activityKey === y.activityKey;
        const wasShown = hadThing(listed, `story-map:${solution.id}:${b.step.id}`);
        // The person deleted it to settle a clash
        if (t && wasShown && !used.has(key) && isSame(t, shownMap.steps.get(key))) continue;
        const changed = left && ((m && wasShown) || !isSame(left, b));
        if (!changed && !used.has(key)) continue;
        const values = (map: MapIndex, at: typeof b | undefined) => at && {
          ...at.step, activity: map.activities.get(at.activityKey)!.name,
          stories: stories.flatMap(({ row }) => {
            const story = row[map === mine ? "mine" : map === theirs ? "theirs" : "base"];
            return story && map.stepOf(story) === key ? [story.title] : [];
          }),
        };
        if (changed || wanted.has(key)) {
          addClash({
            ...about("step", name, (left ?? b).step.id, "deleted"),
            text: words.oneOfTwo(
              `One of you deleted the story map step "${name}" in "${solution.title}", and the other changed it or added a story to it.`,
              `The story map step "${name}" in "${solution.title}" is only in your tree or only in the approved version, and it's different from what you pushed.`,
            ),
            before: values(base, b), mine: values(mine, m), theirs: values(theirs, t),
          });
        }
        returned.push({ name: `the step "${name}"`, deletedBy: m ? "theirs" : "mine" });
        steps.set(key, left ?? b);
        continue;
      }
      // Without a status, a step is there only while it has stories. Giving it one keeps it.
      if (used.has(key) || left?.step.status !== undefined) steps.set(key, left ?? b);
      continue;
    }
    if (!m || !t) {
      steps.set(key, (m ?? t)!);
      continue;
    }
    const stepNumber = (b ?? m).step.id;
    const step = pickFields({ base: b?.step, mine: m.step, theirs: t.step }, ["id"], (field) => {
      const { place, where } = about("step", name, stepNumber, `step-${field}`);
      const value = (x: StoryMapStep | undefined) => x?.[field as keyof StoryMapStep];
      addClash({
        place, where: `${where}, ${field}`,
        text: words.both(`changed the story map step "${name}" in "${solution.title}"`),
        before: value(b?.step), mine: value(m.step), theirs: value(t.step),
      });
    }, (field) => wasListed("story-map", stepNumber, `step-${field}`));
    const activityKey = pick({ base: b?.activityKey, mine: m.activityKey, theirs: t.activityKey }, () =>
      addClash({
        ...about("step", name, stepNumber, "step-activity"),
        text: words.both(`moved the story map step "${name}" to different activities`, `moved the story map step "${name}" to another activity`),
        before: stepPlace(base, key)?.activity, mine: stepPlace(mine, key)?.activity, theirs: stepPlace(theirs, key)?.activity,
      }),
      wasListed("story-map", stepNumber, "step-activity"),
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
      ? pickFields({ base: b, mine: m, theirs: t }, ["id", "steps"], (field) => {
          const { place, where } = about("activity", known.name, (b ?? m).id, `activity-${field}`);
          const value = (x: StoryMapActivity | undefined) => x?.[field as keyof StoryMapActivity];
          addClash({
            place, where: `${where}, ${field}`,
            text: words.both(`changed the story map activity "${known.name}" in "${solution.title}"`),
            before: value(b), mine: value(m), theirs: value(t),
          });
        }, (field) => wasListed("story-map", (b ?? m).id, `activity-${field}`))
      : known;
    activities.set(key, { ...fields, id: activityId((b ?? t ?? m)!.id), steps: [] });
  }

  const called = (all: Iterable<StoryMapActivity>, name: string) => [...all].filter((a) => a.name === name).length;
  for (const { name } of activities.values()) {
    // A map can already have had two of them before the pull
    const already = Math.max(1, called(mine.activities.values(), name), called(theirs.activities.values(), name));
    if (called(activities.values(), name) > already) {
      const names = (map: MapIndex) => [...map.activities.values()].map((a) => a.name);
      addClash({
        place: { kind: "story-map", id: solution.id, part: name, field: "same-activity-name" },
        text: `Two activities are now called "${name}" ${inMap}.`,
        where: `the activities ${inMap} (solution id: ${solution.id})`,
        before: names(base), mine: names(mine), theirs: names(theirs),
        needsChange: true,
      });
    }
  }

  const stepIds = new Map([...steps.keys()].sort(rank("steps")).map((key) => [key, stepId(steps.get(key)!.step.id)]));
  for (const [activityKey, activity] of activities) {
    const members = new Set([...steps].filter(([, s]) => s.activityKey === activityKey).map(([key]) => key));
    const lists = SIDES.map((side) => maps[side].order.get(activityKey) ?? []);
    for (const key of combineOrder(lists[0], lists[1], lists[2], members)) {
      const step = { ...steps.get(key)!.step, id: stepIds.get(key)! };
      if (activity.steps.some((s) => s.name === step.name)) {
        const names = (map: MapIndex) => (map.order.get(activityKey) ?? []).map((k) => map.steps.get(k)!.step.name);
        addClash({
          place: { kind: "story-map", id: solution.id, part: `${activity.name}/${step.name}`, field: "same-step-name" },
          text: `Two steps are now called "${step.name}" ${inMap}.`,
          where: `the steps of the activity "${activity.name}" ${inMap} (solution id: ${solution.id})`,
          before: names(base), mine: names(mine), theirs: names(theirs),
          needsChange: true,
        });
      }
      activity.steps.push(step);
    }
  }

  for (const [story, key] of stepOfStory) {
    const at = steps.get(key)!;
    story.task = at.step.name;
    story.activity = activities.get(at.activityKey)!.name;
  }
  return order.map((key) => activities.get(key)!);
}

/** Sets `stories` and `backbone` on the combined solution. Returns the stories that got a new number, and what stays although one person deleted it. */
export function combineStories(
  { base, mine, theirs }: { base: Entity; mine: Entity; theirs: Entity },
  into: Entity,
  addClash: AddClash,
  shown: ShownSolution,
): { renumbered: RenumberedStory[]; returned: Returned[] } {
  const part = (e: Entity) => ({ stories: e.stories ?? [], backbone: e.backbone ?? [] });
  const { listed, words } = shown;
  const isShown = [...listed.keys()].some((key) => key.startsWith(`story:${into.id}:`) || key.startsWith(`story-map:${into.id}:`));
  const from = same(part(mine), part(theirs)) || (!isShown && same(part(mine), part(base))) ? theirs
    : same(part(theirs), part(base)) ? mine
    : null;
  if (from) {
    if (from.stories) into.stories = structuredClone(from.stories);
    if (from.backbone) into.backbone = structuredClone(from.backbone);
    return { renumbered: [], returned: [] };
  }

  const returned: Returned[] = [];
  const rows = matchStories(part(base).stories, part(mine).stories, part(theirs).stories, listedStories(listed, into.id));
  const hasMap = [base, mine, theirs].some((e) => part(e).backbone.length > 0);
  const baseMap = hasMap ? indexMap(base, null) : null;
  const maps = baseMap && { base: baseMap, mine: indexMap(mine, baseMap), theirs: indexMap(theirs, baseMap) };
  /** Renaming a step renames it on its stories too, which isn't an edit of the story. */
  const isEdited = (before: Story, now: Story, side: "mine" | "theirs") => {
    const stayed = maps && maps[side].stepOf(now) === maps.base.stepOf(before);
    return !same(now, stayed ? { ...before, activity: now.activity, task: now.task } : before);
  };
  const kept = new Map<string, { row: StoryRow; story: Story; isReturned?: boolean }>();
  for (const row of rows) {
    const known = (row.mine ?? row.theirs ?? row.base)!;
    const about = (field: string) => ({
      place: { kind: "story" as const, id: into.id, part: rowPart(row, known.id), field },
      where: `story "${known.title}" (id: ${known.id}) of the solution "${into.title}" (id: ${into.id})`,
      before: row.base, mine: row.mine, theirs: row.theirs,
    });
    const wasShown = hadThing(listed, `story:${into.id}:${rowPart(row, known.id)}`);
    // The person deleted it to settle a clash
    if (!row.mine && row.theirs && wasShown && same(row.theirs, part(shown.theirs).stories.find((s) => s.id === known.id))) continue;
    if (row.base && (!row.mine || !row.theirs)) {
      const left = row.mine ?? row.theirs;
      if (left && ((row.mine && wasShown) || isEdited(row.base, left, row.mine ? "mine" : "theirs"))) {
        const deletedBy = row.mine ? "theirs" : "mine";
        addClash({ ...about("deleted"), text: words.deleted(deletedBy, `the story "${known.title}"`, "changed it") });
        returned.push({ name: `the story "${known.title}"`, deletedBy });
        kept.set(row.key, { row, story: structuredClone(left), isReturned: true });
      }
      continue;
    }
    if (!row.mine || !row.theirs) {
      kept.set(row.key, { row, story: structuredClone(known) });
      continue;
    }
    const retitled = retitledBy(row);
    const other = retitled === "mine" ? "theirs" : "mine";
    const wasRenamed = listed.has(clashKey(about("renamed").place));
    if (wasRenamed ? !same(row.mine, row.theirs) : retitled && isEdited(row.base!, row[other]!, other)) {
      const [who, them] = row.theirs.title === row.base!.title ? ["You", "someone else"] : ["Someone else", "you"];
      addClash({
        ...about("renamed"),
        text: words.oneOfTwo(
          `${who} renamed the story "${row.base!.title}" or replaced it with another one, and ${them} changed it.`,
          `The story "${row.base!.title}" has another title or was replaced in your tree or in the approved version, and the other one has other changes.`,
        ),
      });
      kept.set(row.key, { row, story: structuredClone(known) });
      continue;
    }
    // Steps are renamed on the stories too, so with a story map they are combined by step below
    const skip = hasMap ? ["doneAt", "activity", "task"] : ["doneAt"];
    const story = structuredClone(pickFields({ base: row.base, mine: row.mine, theirs: row.theirs }, skip, (field) => {
      const isMove = field === "activity" || field === "task";
      const value = (s: Story | undefined) => s && (isMove ? { activity: s.activity, task: s.task } : s[field as keyof Story]);
      const { where, ...rest } = about(isMove ? "step" : field);
      addClash({
        ...rest,
        text: isMove
          ? words.both(`moved the story "${known.title}" to different steps`, `moved the story "${known.title}" to another step`)
          : words.both(`changed the ${STORY_FIELDS[field] ?? "details"} of the story "${known.title}"`),
        where: `${where}, ${isMove ? "its step" : field}`,
        before: value(row.base), mine: value(row.mine), theirs: value(row.theirs),
      });
    }, (field) => listed.has(clashKey(about(field === "activity" || field === "task" ? "step" : field).place))));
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

  if (maps) {
    const shownMap = indexMap(shown.theirs, maps.base);
    into.backbone = combineMaps(maps, [...kept.values()], into, addClash, returned, { listed, shownMap, words });
  }
  into.stories = order.map((key) => kept.get(key)!.story);
  return { renumbered, returned };
}
