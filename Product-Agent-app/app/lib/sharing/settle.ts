/**
 * Decides what a pull comes to: clashes to settle, a question, or a combined
 * version. No Git and no file access.
 */
import type { ProductLine } from "@/app/lib/schemas";
import { BACK_WORDS, isAboutDeleted, type Clash, type ListedClash } from "./clashes";
import { combine, type Combined } from "./combine";
import { hashOf } from "./shared-file";
import type { ClashList } from "./types";

/** The clash list the page got earlier, when that pull wasn't finished. */
export type ShownList = Pick<ClashList, "blob" | "listed" | "sentBlob" | "revision">;

export type ComparedClash = Clash & Pick<ListedClash, "mineHash" | "theirsHash"> & { isNew: boolean; isSettled: boolean };

export interface Versions {
  start: ProductLine;
  mine: ProductLine;
  /** The approved version, and its blob id. */
  incoming: ProductLine;
  blob: string;
  /** The approved version the clashes in the list were with. */
  incomingThen: ProductLine;
  /** Going back after a decline, where `start` is what was pushed. */
  isBack?: boolean;
}

export type Settled =
  | { outcome: "clashes"; clashes: ComparedClash[] }
  | { outcome: "confirm-finish"; unsettled: number }
  | { outcome: "combined"; result: Extract<Combined, { ok: true }> };

/** `finish` is there when the person finishes. `confirmed` is true once they agreed to keep theirs of what isn't settled. */
export function settle(
  { start, mine, incoming, blob, incomingThen, isBack }: Versions, list?: ShownList, finish?: { confirmed: boolean },
): Settled {
  const result = combine(start, mine, incoming, {
    listed: new Map(list?.listed.map((clash) => [clash.key, clash])),
    theirs: incomingThen,
    ...(isBack ? { words: BACK_WORDS } : {}),
  });
  const clashes = (result.ok ? result.settled : result.clashes).map((clash) => compare(clash, list));
  const unsettled = clashes.filter((clash) => !clash.isSettled && !isAboutDeleted(clash)).length;
  // The person decides about each clash with the version they saw, so a newer one gives them a new list
  const isNews = clashes.some((clash) => clash.isNew) || (unsettled > 0 && list?.blob !== blob);
  if (!result.ok || (clashes.length > 0 && (!finish || isNews))) return { outcome: "clashes", clashes };
  if (unsettled > 0 && !finish?.confirmed) return { outcome: "confirm-finish", unsettled };
  return { outcome: "combined", result };
}

/** Whether the person was shown this clash with the same approved text, and changed theirs since. */
function compare(clash: Clash, list: ShownList | undefined): ComparedClash {
  const hash = (value: unknown) => (value === undefined ? undefined : hashOf(value));
  const [mineHash, theirsHash] = [hash(clash.mine), hash(clash.theirs)];
  const before = list?.listed.find((x) => x.key === clash.key);
  const isNew = !before || before.theirsHash !== theirsHash;
  const isSettled = !isNew && !clash.needsChange && !isAboutDeleted(clash) && before.mineHash !== mineHash;
  return { ...clash, mineHash, theirsHash, isNew, isSettled };
}

/**
 * The list for the page. Clashes from an earlier list keep the copy with the person's original text.
 * `copyFor` gives the path of that copy, or of a new one when there is none.
 */
export async function newList(
  clashes: ComparedClash[], list: ShownList | undefined, copyFor: (earlier: string | undefined) => Promise<string>,
): Promise<Pick<ClashList, "clashes" | "listed">> {
  const listed = new Map(list?.listed.map((x) => [x.key, x]));
  const out: ClashList["clashes"] = [];
  for (const { isNew, isSettled, mineHash, theirsHash, ...clash } of clashes) {
    let before = listed.get(clash.key);
    if (isNew && mineHash === undefined) {
      // They deleted it, and it changed again since. From now on it comes back, like anything else they had deleted.
      const place = clash.key.slice(0, clash.key.lastIndexOf(":"));
      const places = [place, ...(place.startsWith("item:") ? [place.replace("item", "story"), place.replace("item", "story-map")] : [])];
      for (const [key, old] of listed) {
        if (!places.some((p) => key.startsWith(`${p}:`))) continue;
        before ??= old;
        listed.delete(key);
      }
    }
    const copyPath = await copyFor(before?.copyPath);
    listed.set(clash.key, before && !isNew ? { ...before, copyPath } : { key: clash.key, mineHash, theirsHash, copyPath });
    out.push({ ...clash, copyPath, ...(isSettled ? { isSettled: true as const } : {}) });
  }
  return { clashes: out, listed: [...listed.values()] };
}
