/**
 * The story map's backbone: its activities and steps, in order.
 *
 * A step shows up in one of two ways. It has stories, or it was saved with a
 * status because the user already does it today and there is nothing to build.
 * Stories point at their column by name (Story.activity + Story.task), so
 * renaming or moving a step or activity here updates its stories too.
 *
 * Used by the UI (through the Zustand store) and by the /api/store routes.
 */
import type { Entity, ProductLine, Story, StoryMapActivity, StoryMapStep, StoryStepStatus } from "./schemas";

type Solution = Pick<Entity, "stories" | "backbone">;

/** An edit the user or agent has to change before it can be saved. */
export class StoryMapError extends Error {}
export class StoryMapNotFoundError extends StoryMapError {}

const STATUSES: ReadonlyArray<StoryStepStatus> = ["in_product", "manual", "other_app"];

export function isOutsideProduct(status: StoryStepStatus | undefined): boolean {
  return status === "manual" || status === "other_app";
}

export function storiesOfStep(stories: Story[], activity: string, step: string): Story[] {
  return stories.filter((s) => s.activity === activity && s.task === step);
}

/** True when nothing in the activity is in the product or planned for it. */
export function isActivityOutside(activity: StoryMapActivity, stories: Story[]): boolean {
  return (
    activity.steps.length > 0 &&
    activity.steps.every(
      (step) => isOutsideProduct(step.status) && storiesOfStep(stories, activity.name, step.name).length === 0,
    )
  );
}

/** Stories and steps name their persona, so a new name goes to them too, unless another persona has the old one. */
export function renameInStories(pl: ProductLine, before: string, after: string): void {
  if (before === after || pl.personas?.some((p) => p.name === before)) return;
  for (const { stories, backbone } of Object.values(pl.entities)) {
    for (const item of [...(stories ?? []), ...(backbone ?? []).flatMap((a) => a.steps)]) {
      if (item.persona === before) item.persona = after;
    }
  }
}

function idCounter(prefix: string, ids: string[]): () => string {
  let max = 0;
  for (const id of ids) {
    const m = new RegExp(`^${prefix}-(\\d+)$`).exec(id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return () => `${prefix}-${++max}`;
}

/**
 * The full backbone: the saved one, plus any step that only exists through a
 * story. Steps with no status whose stories are gone drop out. Ids are the same
 * on every call for the same input, so an id read here is safe to edit by.
 */
export function resolveBackbone(solution: Solution): StoryMapActivity[] {
  const stories = solution.stories ?? [];
  const saved = solution.backbone ?? [];
  const activities = saved.map((a) => ({ ...a, steps: a.steps.map((s) => ({ ...s })) }));
  const nextActivityId = idCounter("activity", saved.map((a) => a.id));
  const nextStepId = idCounter("step", saved.flatMap((a) => a.steps.map((s) => s.id)));

  for (const story of stories) {
    let activity = activities.find((a) => a.name === story.activity);
    if (!activity) {
      activity = { id: nextActivityId(), name: story.activity, steps: [] };
      activities.push(activity);
    }
    if (!activity.steps.some((s) => s.name === story.task)) {
      activity.steps.push({ id: nextStepId(), name: story.task });
    }
  }

  for (const activity of activities) {
    activity.steps = activity.steps.filter(
      (s) => s.status !== undefined || storiesOfStep(stories, activity.name, s.name).length > 0,
    );
  }
  return activities.filter((a) => a.steps.length > 0);
}

/** The part of the backbone one persona's map shows. */
export function backboneForPersona(
  backbone: StoryMapActivity[],
  stories: Story[],
  visibleStories: Story[],
  persona: string | null,
): StoryMapActivity[] {
  return backbone
    .map((a) => ({
      ...a,
      steps: a.steps.filter((s) => {
        if (storiesOfStep(visibleStories, a.name, s.name).length > 0) return true;
        if (s.status === undefined) return false;
        if (persona === null) return true;
        if (s.persona) return s.persona === persona;
        return storiesOfStep(stories, a.name, s.name).length === 0;
      }),
    }))
    .filter((a) => a.steps.length > 0);
}

// ── Edits ─────────────────────────────────────────────────────────────────

function requireName(value: string, what: string): string {
  const name = value.trim();
  if (!name) throw new StoryMapError(`${what} name can't be empty.`);
  return name;
}

function requireStatus(status: StoryStepStatus): StoryStepStatus {
  if (!STATUSES.includes(status)) {
    throw new StoryMapError(`Status must be one of: ${STATUSES.join(", ")}.`);
  }
  return status;
}

/** Saves the resolved backbone on the solution, so the edit has something to change. */
function open(solution: Solution): StoryMapActivity[] {
  solution.backbone = resolveBackbone(solution);
  return solution.backbone;
}

function locateStep(backbone: StoryMapActivity[], stepId: string) {
  for (const activity of backbone) {
    const index = activity.steps.findIndex((s) => s.id === stepId);
    if (index >= 0) return { activity, step: activity.steps[index], index };
  }
  throw new StoryMapNotFoundError("Step not found");
}

function locateActivity(backbone: StoryMapActivity[], activityId: string) {
  const index = backbone.findIndex((a) => a.id === activityId);
  if (index < 0) throw new StoryMapNotFoundError("Activity not found");
  return { activity: backbone[index], index };
}

function assertStepNameFree(activity: StoryMapActivity, name: string, exceptId?: string) {
  if (activity.steps.some((s) => s.name === name && s.id !== exceptId)) {
    throw new StoryMapError(`"${activity.name}" already has a step called "${name}".`);
  }
}

function findOrAddActivity(backbone: StoryMapActivity[], name: string): StoryMapActivity {
  const existing = backbone.find((a) => a.name === name);
  if (existing) return existing;
  const id = idCounter("activity", backbone.map((a) => a.id))();
  backbone.push({ id, name, steps: [] });
  return backbone[backbone.length - 1];
}

function setDescription(target: { description?: string }, value: string | undefined, allowed: boolean, what: string) {
  const description = value?.trim();
  if (description && !allowed) {
    throw new StoryMapError(`Only ${what} outside the product (manual or other_app) can have a description.`);
  }
  if (description) target.description = description;
  else delete target.description;
}

function moveItem<T>(items: T[], from: number, toIndex: number) {
  const [item] = items.splice(from, 1);
  items.splice(Math.max(0, Math.min(toIndex, items.length)), 0, item);
}

export interface AddStepInput {
  activity: string;
  name: string;
  status: StoryStepStatus;
  description?: string;
  persona?: string;
  /** 0-based position within the activity. Last when absent. */
  toIndex?: number;
}

export function addStep(solution: Solution, input: AddStepInput): StoryMapStep {
  const name = requireName(input.name, "Step");
  const activityName = requireName(input.activity, "Activity");
  const status = requireStatus(input.status);
  const backbone = open(solution);
  const id = idCounter("step", backbone.flatMap((a) => a.steps.map((s) => s.id)))();
  const activity = findOrAddActivity(backbone, activityName);
  assertStepNameFree(activity, name);

  const step: StoryMapStep = { id, name, status };
  if (input.persona) step.persona = input.persona;
  setDescription(step, input.description, isOutsideProduct(status), "steps");
  activity.steps.splice(Math.max(0, input.toIndex ?? activity.steps.length), 0, step);
  return step;
}

export interface StepPatch {
  name?: string;
  /** Moves the step to the end of this activity, which is created if needed. */
  activity?: string;
  status?: StoryStepStatus;
  description?: string;
}

export function updateStep(solution: Solution, stepId: string, patch: StepPatch): StoryMapStep {
  const backbone = open(solution);
  const { activity: from, step, index } = locateStep(backbone, stepId);
  const stories = storiesOfStep(solution.stories ?? [], from.name, step.name);
  const name = patch.name === undefined ? step.name : requireName(patch.name, "Step");
  const activityName = patch.activity === undefined ? from.name : requireName(patch.activity, "Activity");
  const to = activityName === from.name ? from : findOrAddActivity(backbone, activityName);
  assertStepNameFree(to, name, stepId);

  if (patch.status !== undefined) {
    if (stories.length > 0) {
      throw new StoryMapError("A step with stories has no status. Its stories show what will be built.");
    }
    step.status = requireStatus(patch.status);
    if (!isOutsideProduct(step.status)) delete step.description;
  }
  if (patch.description !== undefined) {
    setDescription(step, patch.description, stories.length === 0 && isOutsideProduct(step.status), "steps");
  }

  step.name = name;
  for (const story of stories) {
    story.task = name;
    story.activity = activityName;
  }
  if (to !== from) {
    from.steps.splice(index, 1);
    to.steps.push(step);
    if (from.steps.length === 0) backbone.splice(backbone.indexOf(from), 1);
  }
  return step;
}

/** Moves a step to a 0-based position within its activity. */
export function moveStep(solution: Solution, stepId: string, toIndex: number): void {
  const { activity, index } = locateStep(open(solution), stepId);
  moveItem(activity.steps, index, toIndex);
}

export function deleteStep(solution: Solution, stepId: string): void {
  const backbone = open(solution);
  const { activity, step, index } = locateStep(backbone, stepId);
  const count = storiesOfStep(solution.stories ?? [], activity.name, step.name).length;
  if (count > 0) {
    throw new StoryMapError(
      `Can't delete "${step.name}": it has ${count} ${count === 1 ? "story" : "stories"}. Move or delete ${count === 1 ? "it" : "them"} first.`,
    );
  }
  activity.steps.splice(index, 1);
  if (activity.steps.length === 0) backbone.splice(backbone.indexOf(activity), 1);
}

export function updateActivity(
  solution: Solution,
  activityId: string,
  patch: { name?: string; description?: string },
): StoryMapActivity {
  const backbone = open(solution);
  const { activity } = locateActivity(backbone, activityId);
  const stories = solution.stories ?? [];

  if (patch.description !== undefined) {
    setDescription(activity, patch.description, isActivityOutside(activity, stories), "activities");
  }
  if (patch.name !== undefined) {
    const name = requireName(patch.name, "Activity");
    if (backbone.some((a) => a.name === name && a.id !== activityId)) {
      throw new StoryMapError(`The map already has an activity called "${name}".`);
    }
    for (const story of stories) if (story.activity === activity.name) story.activity = name;
    activity.name = name;
  }
  return activity;
}

/** Moves an activity, with its steps, to a 0-based position on the map. */
export function moveActivity(solution: Solution, activityId: string, toIndex: number): void {
  const backbone = open(solution);
  moveItem(backbone, locateActivity(backbone, activityId).index, toIndex);
}
