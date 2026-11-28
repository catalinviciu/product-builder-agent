"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SparklineProps {
  dataSeries: { date: string; value: number }[];
  color?: { stroke: string; fill: string };
  height?: number;
  className?: string;
  formatValue?: (value: number) => string;
  formatLabel?: (date: string) => string;
}

const DEFAULT_COLOR = { stroke: "var(--accent-green)", fill: "var(--accent-green)" };
// Approximate half-width of the tooltip card, used to keep it inside the wrapper at the edges.
const TOOLTIP_HALF_WIDTH = 36;

function buildPath(
  values: number[],
  width: number,
  height: number,
): { area: string; line: string; points: { x: number; y: number }[] } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padding = 2; // top/bottom padding in SVG units

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = padding + ((max - v) / range) * (height - padding * 2);
    return { x, y };
  });

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height}Z`;

  return { area, line, points };
}

export function Sparkline({
  dataSeries,
  color = DEFAULT_COLOR,
  height = 40,
  className,
  formatValue,
  formatLabel,
}: SparklineProps) {
  const gradientId = React.useId();
  const [hoverIndex, setHoverIndex] = React.useState<number | null>(null);
  const [containerWidth, setContainerWidth] = React.useState(0);

  if (dataSeries.length < 2) {
    return <div style={{ height }} className={cn("w-full", className)} />;
  }

  const values = dataSeries.map((d) => d.value);
  const n = values.length;
  const viewWidth = 120;
  const { area, line, points } = buildPath(values, viewWidth, height);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - rect.left) / rect.width;
    const i = Math.min(n - 1, Math.max(0, Math.round(frac * (n - 1))));
    setContainerWidth(rect.width);
    setHoverIndex(i);
  };

  const handlePointerLeave = () => {
    setHoverIndex(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Keep the chart out of the parent card's dnd-kit drag handle.
    e.stopPropagation();
  };

  const hoverPoint = hoverIndex != null ? points[hoverIndex] : null;
  const hoverData = hoverIndex != null ? dataSeries[hoverIndex] : null;
  const xPx = hoverIndex != null && containerWidth > 0 ? (hoverIndex / (n - 1)) * containerWidth : 0;

  return (
    <div
      className={cn("relative w-full", className)}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
    >
      <svg
        viewBox={`0 0 ${viewWidth} ${height}`}
        preserveAspectRatio="none"
        className="w-full opacity-80"
        style={{ height }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color.fill} stopOpacity={0.15} />
            <stop offset="100%" stopColor={color.fill} stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gradientId})`} />
        <polyline
          points={line.replace(/[ML]/g, " ").trim()}
          fill="none"
          stroke={color.stroke}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {hoverPoint && hoverData && (
        <>
          {/* Vertical cursor line */}
          <div
            className="absolute top-0 pointer-events-none"
            style={{
              left: xPx,
              width: 1,
              height,
              backgroundColor: color.stroke,
              opacity: 0.2,
            }}
          />

          {/* Dot */}
          <div
            className="absolute rounded-full pointer-events-none"
            style={{
              left: xPx,
              top: hoverPoint.y,
              width: 6,
              height: 6,
              backgroundColor: color.stroke,
              border: "2px solid var(--surface-2)",
              transform: "translate(-50%, -50%)",
            }}
          />

          {/* Tooltip — clamp so it doesn't overflow the wrapper at the first/last points */}
          <div
            className="absolute z-50 pointer-events-none whitespace-nowrap"
            style={{
              left: Math.min(Math.max(xPx, TOOLTIP_HALF_WIDTH), containerWidth - TOOLTIP_HALF_WIDTH),
              bottom: height - hoverPoint.y + 10,
              transform: "translateX(-50%)",
            }}
          >
            <div className="bg-popover border border-border-default rounded-lg shadow-md px-2.5 py-1.5 text-xs">
              <div className="text-muted-foreground/60">
                {formatLabel ? formatLabel(hoverData.date) : hoverData.date}
              </div>
              <div className="font-semibold text-foreground">
                {formatValue ? formatValue(hoverData.value) : String(hoverData.value)}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
