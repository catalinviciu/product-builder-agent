/** How many items differ between two versions of a product line. */
import type { Entity, ProductLine } from "@/app/lib/schemas";
import { content, withoutDeletedPersonas } from "./combine";
import { same, sameOrder } from "./three-way";

const ids = (list: { id: string }[] | undefined) => (list ?? []).map((x) => x.id);

/** Everything about the product line itself, apart from its lists of items, metrics and personas. */
function lineItself({ name, description, status, blocks, tree }: ProductLine): unknown {
  return { name, description, status, blocks: blocks ?? [], title: tree.title, about: tree.description };
}

function countDiffering<T extends { id: string }>(before: T[], after: T[], isSame: (before: T, after: T) => boolean): number {
  const earlier = new Map(before.map((x) => [x.id, x]));
  const kept = after.filter((x) => earlier.has(x.id));
  const changed = kept.filter((x) => !isSame(earlier.get(x.id)!, x));
  return changed.length + (before.length - kept.length) + (after.length - kept.length);
}

/**
 * Counts each item, metric and persona that was added, deleted, moved or changed, and the product line itself.
 * What is only a result of another change doesn't count, such as a longer list of children.
 */
export function countChanges(before: ProductLine, after: ProductLine): number {
  const isSameItem = (a: Entity, b: Entity) =>
    same(content(withoutDeletedPersonas(a, after)), content(b)) && sameOrder(a.children, b.children);
  const isSameLine = same(lineItself(before), lineItself(after))
    && sameOrder(before.tree.rootChildren, after.tree.rootChildren)
    && sameOrder(ids(before.metrics), ids(after.metrics))
    && sameOrder(ids(before.personas), ids(after.personas));
  return countDiffering(Object.values(before.entities), Object.values(after.entities), isSameItem)
    + countDiffering(before.metrics ?? [], after.metrics ?? [], same)
    + countDiffering(before.personas ?? [], after.personas ?? [], same)
    + (isSameLine ? 0 : 1);
}
