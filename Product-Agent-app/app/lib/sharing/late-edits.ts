/**
 * Edits made on the page while a pull is running. The page still has the old
 * story numbers then, and the pulled version may have given the person's new
 * stories others. No file access, so the page can use it.
 */
import type { ProductLine, Story } from "@/app/lib/schemas";
import type { RenumberedStory } from "./combine-stories";
import { idKeeper } from "./three-way";

interface PageVersions {
  /** The version the pull combined. */
  start: ProductLine;
  /** The version on the page, with the late edits. */
  current: ProductLine;
}

/**
 * Gives the stories on the page the numbers they have in the pulled version. A
 * story added since the pull started moves to the next free number when the
 * pull has just given its number out. Returns copies, and every number that
 * changed on the page.
 */
export function withNewStoryNumbers(
  { start, current }: PageVersions,
  pulled: ProductLine,
  renumbered: RenumberedStory[],
): PageVersions & { moved: RenumberedStory[] } {
  const out = { start: structuredClone(start), current: structuredClone(current) };
  const moved: RenumberedStory[] = [];
  const storiesIn = (pl: ProductLine, solutionId: string): Story[] => pl.entities[solutionId]?.stories ?? [];

  for (const solutionId of new Set(renumbered.map((r) => r.solutionId))) {
    const onPage = [...storiesIn(out.start, solutionId), ...storiesIn(out.current, solutionId)];
    const nextId = idKeeper("story", [...onPage, ...storiesIn(pulled, solutionId)].map((s) => s.id));
    const numbers = new Map<string, string>();
    for (const { from, to } of renumbered.filter((r) => r.solutionId === solutionId)) {
      // One the page never had was added by a coding agent. A late story with that number is another one.
      if (storiesIn(out.start, solutionId).some((s) => s.id === from)) numbers.set(from, nextId(to));
    }
    for (const { id } of onPage) if (!numbers.has(id)) numbers.set(id, nextId(id));
    for (const story of onPage) story.id = numbers.get(story.id)!;
    for (const [from, to] of numbers) if (from !== to) moved.push({ solutionId, from, to });
  }
  return { ...out, moved };
}
