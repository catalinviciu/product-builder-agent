"use client";

import { useState, useEffect } from "react";
import { LayoutGrid, Copy } from "lucide-react";
import type { Entity } from "@/app/lib/schemas";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { cn, buildUserStorySlicerPrompt } from "@/app/lib/utils";
import { analyticsEmitter } from "@/app/lib/analytics-events";
import { showToast } from "@/components/ui/toast";
import { listMapPersonas } from "@/app/lib/story-map-utils";
import { resolveBackbone } from "@/app/lib/story-backbone";
import { PattonMap } from "./PattonMap";
import { PersonaStrip } from "./PersonaStrip";
import { StoryMapToolbar } from "./StoryMapToolbar";

interface StoriesTabProps {
  entity: Entity;
}

export function StoriesTab({ entity }: StoriesTabProps) {
  const productLine = useProductLine();
  const stories = entity.stories ?? [];

  const mapPersonas = listMapPersonas(stories, entity.backbone);
  const [activePersona, setActivePersona] = useState<string | null>(
    mapPersonas[0]?.name ?? null,
  );

  // Reset activePersona if the previously selected persona disappears from the list
  useEffect(() => {
    if (activePersona === null || mapPersonas.some((p) => p.name === activePersona)) return;
    setActivePersona(mapPersonas[0]?.name ?? null);
  }, [mapPersonas, activePersona]);

  const [fullScreen, setFullScreen] = useState(false);

  // Escape leaves full screen, unless it just closed something on top of the map.
  useEffect(() => {
    if (!fullScreen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if ((e.target as HTMLElement).matches?.("input, textarea")) return;
      setFullScreen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullScreen]);

  async function handleCopy() {
    const text = buildUserStorySlicerPrompt(productLine, entity.id);
    await navigator.clipboard.writeText(text);
    analyticsEmitter.emit("slicer_prompt_copied", {
      solution_id: entity.id,
      persona_count: (productLine.personas ?? []).length,
    });
    showToast({ message: "Prompt copied. Paste it into your coding agent.", tone: "success" });
  }

  if (resolveBackbone(entity).length > 0) {
    return (
      <div
        className={cn(
          "flex flex-col gap-3",
          fullScreen
            ? "fixed inset-0 z-40 bg-background p-4 max-md:pt-14"
            : "px-[var(--spacing-content-px)] py-[var(--spacing-content-py)]",
        )}
      >
        <StoryMapToolbar
          entityId={entity.id}
          solutionTitle={entity.title}
          stories={stories}
          onSlice={handleCopy}
          fullScreen={fullScreen}
          onToggleFullScreen={() => setFullScreen((on) => !on)}
        />
        {mapPersonas.length > 0 && (
          <PersonaStrip
            personas={mapPersonas}
            activePersona={activePersona ?? mapPersonas[0].name}
            onSelect={setActivePersona}
          />
        )}
        <PattonMap
          entityId={entity.id}
          stories={stories}
          backbone={entity.backbone}
          activePersona={activePersona ?? undefined}
          fullScreen={fullScreen}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center py-16 px-6 gap-4">
      <div className="max-w-md w-full rounded-xl border border-border-subtle bg-surface-1 px-8 py-10 flex flex-col items-center text-center gap-3">
        {/* Icon */}
        <div className="w-12 h-12 rounded-xl bg-[color-mix(in_oklch,var(--tier-sol)_15%,transparent)] flex items-center justify-center">
          <LayoutGrid size={32} className="text-[var(--tier-sol)]" />
        </div>

        {/* Title */}
        <div className="text-base font-semibold text-foreground">No stories yet</div>

        {/* Subtitle */}
        <p className="text-sm text-muted-foreground leading-relaxed">
          Your co-worker reads the user journey on this solution and splits it into small stories, laid out step by step, with the thinnest version that works at the top.
        </p>

        {/* CTA */}
        <button
          onClick={handleCopy}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
        >
          <Copy size={14} />
          Slice user journey into stories
        </button>

        {/* Hint */}
        <div className="text-xs text-muted-foreground">
          Copies a prompt. Paste it into your coding agent, and the stories appear here on their own.
        </div>
      </div>
    </div>
  );
}
