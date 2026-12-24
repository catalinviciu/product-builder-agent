/**
 * Keeps the clash box of a pull that isn't finished in localStorage, so it is
 * still there after a reload. Each product line has a key of its own, so two
 * tabs don't overwrite each other's. Best-effort: without it, the box is only
 * there until the page closes.
 */
import type { ClashList } from "./types";

export interface ClashBoxState extends ClashList {
  promptCopied: boolean;
  /** Closed with X. The next Pull shows it again. */
  isHidden?: boolean;
}

const keyOf = (productLineId: string) => `pa-clashes-${productLineId}`;

export function readClashBox(productLineId: string): ClashBoxState | undefined {
  try {
    const saved = JSON.parse(window.localStorage.getItem(keyOf(productLineId)) ?? "null") as ClashBoxState | null;
    return Array.isArray(saved?.clashes) && Array.isArray(saved.listed) ? saved : undefined;
  } catch {
    return undefined;
  }
}

export function writeClashBox(productLineId: string, box: ClashBoxState | undefined): void {
  try {
    if (box) window.localStorage.setItem(keyOf(productLineId), JSON.stringify(box));
    else window.localStorage.removeItem(keyOf(productLineId));
  } catch {
    // It can be blocked or full
  }
}
