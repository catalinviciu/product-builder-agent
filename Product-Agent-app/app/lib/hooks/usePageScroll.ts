import { useCallback, useLayoutEffect, useRef } from "react";
import { useAppStore } from "@/app/lib/store";

const OVERVIEW = "overview";

/** True when `id` is the overview or sits above `fromId` in the tree. */
function isAbove(id: string | null, fromId: string | null): boolean {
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
 * Going back up returns to the place they left, so they can carry on down the list.
 */
export function usePageScroll() {
  const pageRef = useRef<HTMLElement>(null);
  const entityId = useAppStore((s) => s.currentEntityId);
  const productLineId = useAppStore((s) => s.currentProductLineId);
  const last = useRef({ entityId, productLineId });
  const places = useRef<Record<string, number>>({});

  useLayoutEffect(() => {
    const from = last.current;
    if (from.entityId === entityId && from.productLineId === productLineId) return;
    last.current = { entityId, productLineId };
    if (from.productLineId !== productLineId) places.current = {};
    const page = pageRef.current;
    if (page) page.scrollTop = isAbove(entityId, from.entityId) ? places.current[entityId ?? OVERVIEW] ?? 0 : 0;
  }, [entityId, productLineId]);

  const onScroll = useCallback(() => {
    if (pageRef.current) places.current[last.current.entityId ?? OVERVIEW] = pageRef.current.scrollTop;
  }, []);

  return { pageRef, onScroll };
}
