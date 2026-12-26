import { useCallback, useLayoutEffect, useRef } from "react";
import { useAppStore } from "@/app/lib/store";

const OVERVIEW = "overview";

/** True when `id` is the overview or sits above `fromId` in the tree. */
export function isAbove(id: string | null, fromId: string | null): boolean {
  if (!fromId) return false;
  if (!id) return true;
  const { productLines, currentProductLineId } = useAppStore.getState();
  const entities = productLines[currentProductLineId]?.entities ?? {};
  let parentId = entities[fromId]?.parentId;
  while (parentId && parentId !== id) parentId = entities[parentId]?.parentId;
  return parentId === id;
}

/**
 * Where the page is scrolled to when the builder moves between items. An item opens at its top.
 * Going back up, or back from Settings, returns to the place they left.
 */
export function usePageScroll() {
  const pageRef = useRef<HTMLElement>(null);
  const entityId = useAppStore((s) => s.currentEntityId);
  const productLineId = useAppStore((s) => s.currentProductLineId);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const last = useRef({ entityId, productLineId });
  const places = useRef<Record<string, number>>({});
  const top = useRef(0);

  useLayoutEffect(() => {
    const from = last.current;
    if (from.entityId === entityId && from.productLineId === productLineId) return;
    last.current = { entityId, productLineId };
    if (from.productLineId !== productLineId) places.current = {};
    const page = pageRef.current;
    const target = isAbove(entityId, from.entityId) ? places.current[entityId ?? OVERVIEW] ?? 0 : 0;
    // Settings covers the page: another product line picked there opens at its top
    if (!page) top.current = 0;
    // Touching the scroll position makes the browser lay out the page right away, so only when it has to move
    if (!page || target === top.current || useAppStore.getState().viewMode === "metric-tree") return;
    page.scrollTop = target;
  }, [entityId, productLineId]);

  // Settings takes the page off the screen, and it comes back scrolled to the top
  useLayoutEffect(() => {
    if (!settingsOpen && pageRef.current && top.current > 0) pageRef.current.scrollTop = top.current;
  }, [settingsOpen]);

  const onScroll = useCallback(() => {
    if (!pageRef.current) return;
    top.current = pageRef.current.scrollTop;
    places.current[last.current.entityId ?? OVERVIEW] = top.current;
  }, []);

  return { pageRef, onScroll };
}
