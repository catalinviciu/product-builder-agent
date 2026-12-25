import { useEffect, useRef } from "react";

/** Saves whatever is being typed right now. Each open editor adds itself while its text differs from what is stored. */
const openDrafts = new Set<() => void>();

/** Call before the current product line changes: the editors save into the current one. */
export function saveOpenDrafts() {
  for (const save of [...openDrafts]) save();
  openDrafts.clear();
}

/**
 * Keeps unsaved text when the builder clicks away to another item: the text is saved when the editor disappears.
 * Returns a function to call before Save or Cancel, which settle the draft themselves.
 */
export function useKeepDraft(isChanged: boolean, save: () => void): () => void {
  const pending = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isChanged) return;
    pending.current = save;
    openDrafts.add(save);
    return () => {
      openDrafts.delete(save);
    };
  });

  useEffect(() => {
    if (!isChanged) pending.current = null;
  }, [isChanged]);

  useEffect(() => () => {
    pending.current?.();
    pending.current = null;
  }, []);

  return () => {
    pending.current = null;
  };
}
