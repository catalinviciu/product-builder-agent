import type { Entity, ProductLine, Story, StoryIterationKind, StoryMapActivity, StoryMapStep } from "@/app/lib/schemas";
import { resolveBackbone, storiesOfStep } from "@/app/lib/story-backbone";

export const SYSTEM_PERSONA = "System";

/** One column of the map: a step and the activity it sits under. */
export interface MapColumn {
  activity: string;
  task: string;
}

export interface IterationRow {
  kind: StoryIterationKind;
  label: string;
}

/**
 * Returns ordered iteration rows derived from the given stories:
 *   1. The single WS row (label taken from the first WS story)
 *   2. Enhancement rows in first-seen order, grouped by label
 *   3. The single GA row (label taken from the first GA story)
 * Rows with zero stories are omitted.
 */
export function deriveIterationRows(stories: Story[]): IterationRow[] {
  let ws: IterationRow | null = null;
  const enhMap = new Map<string, IterationRow>();
  let ga: IterationRow | null = null;
  for (const s of stories) {
    const { kind, label } = s.iteration;
    if (kind === "ws") {
      if (!ws) ws = { kind, label };
    } else if (kind === "ga") {
      if (!ga) ga = { kind, label };
    } else if (!enhMap.has(label)) {
      enhMap.set(label, { kind, label });
    }
  }
  return [...(ws ? [ws] : []), ...enhMap.values(), ...(ga ? [ga] : [])];
}

/** Whether a story belongs in this row. There is one row each for ws and ga, whatever their stories' labels say. */
export function isInRow({ iteration }: Story, row: IterationRow): boolean {
  return iteration.kind === row.kind && (row.kind !== "enh" || iteration.label === row.label);
}

const ITERATION_KIND_NAME: Record<StoryIterationKind, string> = {
  ws: "Walking skeleton",
  enh: "Enhancement",
  ga: "General availability",
};

/** What kind of slice this is, or null when its own label already says so. */
export function iterationKindName({ kind, label }: IterationRow): string | null {
  const name = ITERATION_KIND_NAME[kind];
  return label.trim().toLowerCase() === name.toLowerCase() ? null : name;
}

/**
 * Returns all stories matching the given column and iteration row, in their array order.
 * When more than one is present, the renderer stacks them vertically in the same cell.
 */
export function getStoriesAt(
  stories: Story[],
  column: MapColumn,
  row: IterationRow
): Story[] {
  return stories.filter(
    (s) => s.activity === column.activity && s.task === column.task && isInRow(s, row)
  );
}

/**
 * Returns a flat ordered list of stories in map reading order:
 *   iteration rows top-to-bottom (WS → ENH → GA),
 *   then columns left-to-right within each row,
 *   then stories in cell-array order within each cell.
 */
export function orderStoriesForTraversal(
  stories: Story[],
  columns: MapColumn[],
): Story[] {
  const rows = deriveIterationRows(stories);
  const result: Story[] = [];
  for (const row of rows) {
    for (const column of columns) {
      const cell = getStoriesAt(stories, column, row);
      for (const s of cell) result.push(s);
    }
  }
  return result;
}

/** The stories before and after this one, in the order of the map. */
export function storyNeighbours(
  solution: Pick<Entity, "stories" | "backbone">,
  storyId: string | null,
): { prev: Story | null; next: Story | null } {
  const stories = solution.stories ?? [];
  const columns = resolveBackbone(solution).flatMap((a) =>
    a.steps.map((step) => ({ activity: a.name, task: step.name })),
  );
  const ordered = orderStoriesForTraversal(stories, columns);
  const idx = ordered.findIndex((s) => s.id === storyId);
  return { prev: ordered[idx - 1] ?? null, next: idx < 0 ? null : ordered[idx + 1] ?? null };
}

/**
 * Finds the story a link points to. Story ids start again in every solution, so
 * the link names the solution too. Older links don't: for those, the product
 * line on screen goes first.
 */
export function findLinkedStory(
  productLines: Record<string, ProductLine>,
  currentId: string,
  storyId: string,
  solutionId: string | null,
): { productLineId: string; solutionId: string } | null {
  const ids = [currentId, ...Object.keys(productLines).filter((id) => id !== currentId)];
  for (const productLineId of ids) {
    const entities = productLines[productLineId]?.entities ?? {};
    const candidates = solutionId ? [entities[solutionId]] : Object.values(entities);
    const found = candidates.find((e) => e?.stories?.some((s) => s.id === storyId));
    if (found) return { productLineId, solutionId: found.id };
  }
  return null;
}

/**
 * Returns true if every story in the given column has taskType === "system".
 */
export function isSystemTask(stories: Story[], column: MapColumn): boolean {
  const forTask = stories.filter((s) => s.activity === column.activity && s.task === column.task);
  if (forTask.length === 0) return false;
  return forTask.every((s) => s.taskType === "system");
}

/**
 * Who does an activity: the personas of its stories and of its steps without stories, in map order.
 * Work the system does has no persona to show.
 */
export function personasOfActivity(activity: StoryMapActivity, stories: Story[]): string[] {
  const names = activity.steps.flatMap((step) => {
    const own = storiesOfStep(stories, activity.name, step.name);
    return own.length > 0 ? own.map((s) => s.persona) : [step.persona];
  });
  return [...new Set(names)].filter((name): name is string => !!name && name !== SYSTEM_PERSONA);
}

/** The persona for a story added by hand: the one of the closest stories, in its step, then its activity, then the map. */
export function personaForNewStory(backbone: StoryMapActivity[], stories: Story[], column: MapColumn): string | undefined {
  const activity = backbone.find((a) => a.name === column.activity);
  const step = activity?.steps.find((s) => s.name === column.task);
  const from = (steps: StoryMapStep[]) => (activity ? personasOfActivity({ ...activity, steps }, stories)[0] : undefined);
  return (step && from([step])) ?? from(activity?.steps ?? []) ?? backbone.flatMap((a) => personasOfActivity(a, stories))[0];
}
