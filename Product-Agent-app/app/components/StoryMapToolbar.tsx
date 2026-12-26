"use client";

import { Copy, Maximize2, Minimize2 } from "lucide-react";
import type { Story } from "@/app/lib/schemas";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { buildUserStoryAcWriterPrompt } from "@/app/lib/utils";
import { analyticsEmitter } from "@/app/lib/analytics-events";
import { showToast } from "@/components/ui/toast";
import { useAppStore } from "@/app/lib/store";
import { isSettingsFieldFilled } from "@/app/lib/settings-redirect";
import { trackEvent } from "@/app/lib/analytics";

interface StoryMapToolbarProps {
  entityId: string;
  solutionTitle: string;
  stories: Story[];
  /** Copies the slicer prompt. Offered while the map has steps but no stories. */
  onSlice: () => void;
  fullScreen: boolean;
  onToggleFullScreen: () => void;
}

export function StoryMapToolbar({ entityId, solutionTitle, stories, onSlice, fullScreen, onToggleFullScreen }: StoryMapToolbarProps) {
  const productLine = useProductLine();
  const openSettingsWithRedirect = useAppStore((s) => s.openSettingsWithRedirect);
  // Only sliced stories (with narrative) are eligible for the AC writer.
  // Manual stories (no narrative) need refining first — they're handled via the slide-over.
  const slicedStoriesWithoutAcCount = stories.filter(
    (s) => !!s.narrative && !s.acceptanceCriteria,
  ).length;
  const hasAnyMissingAc = slicedStoriesWithoutAcCount > 0;
  const unrefinedCount = stories.filter((s) => !s.narrative && !s.acceptanceCriteria && !s.done).length;
  const alsoRefine = unrefinedCount > 0 ? ` ${unrefinedCount} more ${unrefinedCount === 1 ? "needs" : "need"} refining first.` : "";

  const title = `${stories.length} ${stories.length === 1 ? "story" : "stories"}`;
  const subtitle = stories.length === 0
    ? "Only steps so far. Slice the user journey, or add a story to a step."
    : hasAnyMissingAc
    ? stories.some((s) => s.acceptanceCriteria)
      ? `${slicedStoriesWithoutAcCount} of ${stories.length} still ${slicedStoriesWithoutAcCount === 1 ? "needs" : "need"} acceptance criteria.${alsoRefine}`
      : `No acceptance criteria yet. Add them before you plan & implement.${alsoRefine}`
    : unrefinedCount > 0
    ? `${unrefinedCount === 1 ? "1 story is" : `${unrefinedCount} stories are`} only a title so far. Open ${unrefinedCount === 1 ? "it" : "each one"} and pick Refine story.`
    : "Pick a scope to plan & implement: whole map, an iteration row, or a single story.";

  async function handleCopy() {
    if (!isSettingsFieldFilled(productLine.settings, "analyticsPlatform")) {
      openSettingsWithRedirect(productLine.id, {
        actionName: "Add acceptance criteria",
        missingFields: ["analyticsPlatform"],
        returnEntityId: entityId,
      });
      trackEvent("AIActionBlocked", { Action: "ac-writer", MissingFields: "analyticsPlatform" });
      return;
    }
    const text = buildUserStoryAcWriterPrompt(productLine, entityId);
    await navigator.clipboard.writeText(text);
    analyticsEmitter.emit("ac_writer_prompt_copied", {
      solution_id: entityId,
      stories_without_ac: slicedStoriesWithoutAcCount,
    });
    showToast({ message: "Prompt copied. Paste it into your coding agent.", tone: "success" });
  }

  return (
    <div id="story-map-header" tabIndex={-1} className="rounded-xl border border-border-subtle bg-surface-1 px-3.5 py-3 flex items-center gap-3 flex-wrap">
      <div className="flex flex-col gap-0.5 mr-auto min-w-0">
        {/* Full screen covers the page's own title, so the solution is named here */}
        <span className="text-[13px] font-semibold text-foreground wrap-anywhere">{fullScreen ? solutionTitle : title}</span>
        <span className="text-[11px] text-muted-foreground">{fullScreen ? `${title}. ${subtitle}` : subtitle}</span>
      </div>
      {stories.length === 0 && (
        <button
          onClick={onSlice}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
        >
          <Copy size={14} />
          Slice user journey into stories
        </button>
      )}
      {hasAnyMissingAc && (
        <button
          onClick={handleCopy}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
        >
          <Copy size={14} />
          Add acceptance criteria
        </button>
      )}
      <button
        type="button"
        onClick={onToggleFullScreen}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border-default bg-surface-2 text-foreground hover:bg-surface-hover transition-colors text-sm font-medium cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
      >
        {fullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        {fullScreen ? "Exit full screen" : "Full screen"}
      </button>
    </div>
  );
}
