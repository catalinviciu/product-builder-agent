import {
  DEFAULT_PRODUCT_LINE_SETTINGS,
  fillBlock,
  type ProductLine,
  todayIso,
} from "./schemas";
import { getStoryMapConfig } from "./story-map-config";
import { migrateProductLineToMetrics } from "./metrics";

/**
 * Brings a product line saved by an older version of the app up to the current
 * shape, in place. Runs when the page loads its data, and when a shared product
 * line arrives from a repo, so both end up with the same content.
 */
export function normalizeProductLine(pl: ProductLine): void {
  const today = todayIso();

  if (!pl.blocks) pl.blocks = [];
  pl.blocks.forEach(fillBlock);
  for (const entity of Object.values(pl.entities)) {
    entity.blocks ??= [];
    entity.blocks.forEach(fillBlock);
    // Backfill statusHistory for existing entities that predate this field
    if (!entity.statusHistory) {
      entity.statusHistory = [{ status: entity.status, date: today }];
    }
    if (entity.level === "solution" && !entity.stories) entity.stories = [];
    // Migrate iteration string enum → structured { kind, label }
    if (entity.stories) {
      for (const story of entity.stories) {
        const iter = story.iteration as unknown;
        if (typeof iter === "string") {
          if (iter === "WS") story.iteration = { kind: "ws", label: "Walking Skeleton" };
          else if (iter === "Enh") story.iteration = { kind: "enh", label: "Enhancement" };
          else if (iter === "GA") story.iteration = { kind: "ga", label: "GA" };
        }
        // Backfill taskType for stories that pre-date the field
        if (story.taskType === undefined) {
          story.taskType = story.persona === "System" ? "system" : "user";
        }
      }
    }
  }

  // Backfill settings for product lines that predate this field
  if (!pl.settings) {
    pl.settings = {
      ...DEFAULT_PRODUCT_LINE_SETTINGS,
      codebasePath: pl.codePath?.trim() ? pl.codePath.trim() : null,
    };
  }
  // Migrate legacy skillPath → skillName
  if (pl.settings.designSystem?.mode === "skill") {
    const ds = pl.settings.designSystem as unknown as { mode: "skill"; skillPath?: string | null; skillName?: string | null };
    if ("skillPath" in ds && ds.skillPath !== undefined) {
      pl.settings.designSystem = { mode: "skill", skillName: ds.skillPath ?? null };
    }
  }
  // Backfill missing otherName on manual analytics
  if (pl.settings.analyticsPlatform?.mode === "manual") {
    const ap = pl.settings.analyticsPlatform as { mode: "manual"; platform: string | null; otherName?: string | null };
    if (!("otherName" in ap)) {
      ap.otherName = null;
    }
  }
  // Backfill detectionError (added Story 3)
  pl.settings.detectionError ??= null;
  // Backfill storyMap.enabled for product lines with a known story map config
  if (getStoryMapConfig(pl.id)) {
    pl.settings.storyMap.enabled = true;
  }
  // Lift pre-v2 metric blocks and signals into the metric registry
  migrateProductLineToMetrics(pl);
  pl.metrics ??= [];
}
