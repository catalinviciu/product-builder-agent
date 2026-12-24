/** Small rules for combining one value, list or order out of three versions. Used by combine.ts. */

/** The version both people started from, your version, and the one someone else got approved. */
export interface Three<T> {
  base: T | undefined;
  mine: T | undefined;
  theirs: T | undefined;
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (typeof value !== "object" || value === null) return value;
  const object = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(object).sort().map((key) => [key, sorted(object[key])]));
}

/** Equal as saved data: key order and undefined values don't count. */
export function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

/** What tells the items of a list apart: their id, or their content when they have none. */
function itemKey(item: unknown): string {
  const id = (item as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : JSON.stringify(sorted(item));
}

/**
 * How many values differ between two versions. An item only one of them has
 * counts once, however much is in it, and so does another order of a list.
 */
export function countDifferences(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (Array.isArray(a) && Array.isArray(b)) {
    const [inA, inB] = [a, b].map((list) => new Map(list.map((item) => [itemKey(item), item])));
    const moved = sameOrder([...inA.keys()], [...inB.keys()]) ? 0 : 1;
    return moved + countDifferences(Object.fromEntries(inA), Object.fromEntries(inB));
  }
  const isObject = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);
  if (!isObject(a) || !isObject(b)) return 1;
  const [left, right] = [a, b] as Record<string, unknown>[];
  let count = 0;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) count += countDifferences(left[key], right[key]);
  return count;
}

/** Takes the side that changed. Calls `clash` when both changed it differently, and then keeps theirs. */
export function pick<T>({ base, mine, theirs }: Three<T>, clash: () => void): T | undefined {
  if (same(mine, theirs) || same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  clash();
  return theirs;
}

/** Combines two objects field by field, leaving out the fields in `skip`. */
export function pickFields<T extends object>(
  { base, mine, theirs }: { base: T | undefined; mine: T; theirs: T },
  skip: ReadonlyArray<string>,
  clash: (field: string) => void,
): T {
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    if (skip.includes(key)) continue;
    const field = key as keyof T;
    const value = pick({ base: base?.[field], mine: mine[field], theirs: theirs[field] }, () => clash(key));
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

/** Members of a set after both people added to it and removed from it. */
export function combineSet(base: string[], mine: string[], theirs: string[]): string[] {
  const kept = theirs.filter((id) => mine.includes(id) || !base.includes(id));
  return [...kept, ...mine.filter((id) => !theirs.includes(id) && !base.includes(id))];
}

/** True when the items found in both lists come in the same order. */
function sameOrder(a: string[], b: string[]): boolean {
  return same(a.filter((id) => b.includes(id)), b.filter((id) => a.includes(id)));
}

/**
 * The order of a combined list. A reorder by one person is kept. When both
 * reordered it, theirs stays. Items only the other list has go after the item
 * they followed there, and yours go after theirs in the same spot.
 */
export function combineOrder(base: string[], mine: string[], theirs: string[], members: ReadonlySet<string>): string[] {
  const useMine = sameOrder(base, theirs) && !sameOrder(base, mine);
  const [first, second] = useMine ? [mine, theirs] : [theirs, mine];
  const out = first.filter((id) => members.has(id));
  second.forEach((id, i) => {
    if (!members.has(id) || out.includes(id)) return;
    const before = second.slice(0, i).findLast((other) => out.includes(other));
    let at = before === undefined ? 0 : out.indexOf(before) + 1;
    while (at < out.length && !second.includes(out[at])) at++;
    out.splice(at, 0, id);
  });
  return out;
}

/** Gives out the preferred id, or the next free number when it is taken. */
export function idKeeper(prefix: string, reserved: Iterable<string>) {
  const used = new Set<string>();
  let max = 0;
  const note = (id: string) => {
    const n = new RegExp(`^${prefix}-(\\d+)$`).exec(id)?.[1];
    if (n) max = Math.max(max, Number(n));
  };
  for (const id of reserved) note(id);
  return (preferred: string): string => {
    const id = used.has(preferred) ? `${prefix}-${++max}` : preferred;
    used.add(id);
    note(id);
    return id;
  };
}
