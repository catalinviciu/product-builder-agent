/**
 * Sections of a solution that the story slicing skill writes and the app shows as tabs of their own.
 *
 * They are saved as ordinary sections and found by their title, so sharing, pulling and the coding
 * agent's tools need nothing special. The skill uses the same titles: ProductSkills/user-story-slicer.
 */
import { starterHint, type AccordionBlock, type Block, type Entity } from "./schemas";

export const SECTION_TABS = [
  { key: "decisions", label: "Decisions", section: "Story Map Decisions" },
  { key: "questions", label: "Open questions", section: "Story Map Open Questions" },
  { key: "first-slice", label: "Tell the story", section: "First Slice Story" },
] as const;

export type SectionTab = (typeof SECTION_TABS)[number]["key"];

/** The tab a section shows on, or null when it stays in Details. An empty one stays there too, so it can be filled in. */
export function sectionTabOf(solution: Pick<Entity, "level">, block: Block): SectionTab | null {
  if (solution.level !== "solution" || block.type !== "accordion") return null;
  if (!block.content.trim() || starterHint(block.content)) return null;
  const title = block.label.trim().toLowerCase();
  return SECTION_TABS.find((tab) => tab.section.toLowerCase() === title)?.key ?? null;
}

export function sectionsOfTab(solution: Pick<Entity, "level" | "blocks">, tab: SectionTab): AccordionBlock[] {
  return solution.blocks.filter((b): b is AccordionBlock => sectionTabOf(solution, b) === tab);
}

/** How many decisions or questions a tab holds: each one has its own small heading. */
export function countEntries(sections: AccordionBlock[]): number {
  return sections.reduce((sum, { content }) => sum + (content.match(/^### /gm)?.length ?? 0), 0);
}
