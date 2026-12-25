"use client";

import * as React from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TrendIndicatorProps {
  dataSeries: { value: number }[];
  className?: string;
}

function TrendIndicator({ dataSeries, className }: TrendIndicatorProps) {
  if (dataSeries.length < 2) return null;
  const latest = dataSeries[dataSeries.length - 1].value;
  const prev = dataSeries[dataSeries.length - 2].value;
  const diff = latest - prev;
  // Small moves keep one decimal, and one that still rounds to 0 counts as no change
  const exact = prev !== 0 ? Math.abs(diff / prev) * 100 : null;
  const pct = exact === null ? null : exact < 1 ? Math.round(exact * 10) / 10 : Math.round(exact);
  const pctLabel = pct !== null ? `${pct}%` : "";

  if (diff > 0 && pct !== 0) return (
    <span data-slot="trend-indicator" className={cn("inline-flex items-center gap-0.5 text-emerald-500 dark:text-emerald-400", className)}>
      <TrendingUp size={14} />
      <span className="text-[10px] font-medium">+{pctLabel || String(diff)}</span>
    </span>
  );

  if (diff < 0 && pct !== 0) return (
    <span data-slot="trend-indicator" className={cn("inline-flex items-center gap-0.5 text-rose-500 dark:text-rose-400", className)}>
      <TrendingDown size={14} />
      <span className="text-[10px] font-medium">-{pctLabel || String(Math.abs(diff))}</span>
    </span>
  );

  return (
    <span data-slot="trend-indicator" className={cn("text-[10px] text-muted-foreground font-medium", className)}>
      no change
    </span>
  );
}

export { TrendIndicator };
