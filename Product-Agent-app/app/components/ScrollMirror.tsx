"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { cn } from "@/app/lib/utils";

interface ScrollMirrorProps {
  /** The horizontally scrolling element this bar controls. */
  targetRef: RefObject<HTMLDivElement | null>;
  className?: string;
}

/** A second horizontal scroll bar for `targetRef`. Hidden while the content fits. */
export function ScrollMirror({ targetRef, className }: ScrollMirrorProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ content: 0, visible: 0 });
  const overflows = size.content > size.visible;

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    const measure = () => setSize({ content: target.scrollWidth, visible: target.clientWidth });
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    if (target.firstElementChild) observer.observe(target.firstElementChild);
    return () => observer.disconnect();
  }, [targetRef]);

  useEffect(() => {
    const target = targetRef.current;
    const bar = barRef.current;
    if (!target || !bar || !overflows) return;
    // Setting an unchanged scrollLeft fires no event, so the two can't loop.
    const toBar = () => { bar.scrollLeft = target.scrollLeft; };
    const toTarget = () => { target.scrollLeft = bar.scrollLeft; };
    toBar();
    target.addEventListener("scroll", toBar, { passive: true });
    bar.addEventListener("scroll", toTarget, { passive: true });
    return () => {
      target.removeEventListener("scroll", toBar);
      bar.removeEventListener("scroll", toTarget);
    };
  }, [targetRef, overflows, size]);

  return (
    <div
      ref={barRef}
      aria-hidden
      tabIndex={-1}
      data-slot="scroll-mirror"
      className={cn("overflow-x-auto overflow-y-hidden", !overflows && "hidden", className)}
      // The bar takes the target's visible width, so both share one scroll range.
      style={{ width: size.visible || undefined }}
    >
      <div className="h-px" style={{ width: size.content }} />
    </div>
  );
}
