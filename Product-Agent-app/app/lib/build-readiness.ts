import type { Entity } from "./schemas";

/**
 * What a solution is missing before it can be built: at least one unfinished story
 * with acceptance criteria. Returns null when it's ready.
 */
export function getBuildMissing(solution: Entity): { missing: string; hint: string } | null {
  const stories = solution.stories ?? [];
  if (stories.length === 0) {
    return { missing: "user stories", hint: "Slice the user journey in the Stories tab." };
  }
  const unfinished = stories.filter((s) => !s.done);
  if (unfinished.length === 0) {
    return { missing: "a story that isn\u2019t done", hint: "Add one in the Stories tab." };
  }
  if (!unfinished.some((s) => s.acceptanceCriteria?.trim())) {
    return { missing: "acceptance criteria", hint: "Add them in the Stories tab." };
  }
  return null;
}
