import { z } from "zod";
import type { Entity, Block, CreateEntityInput, StoryMapActivity } from "../types.js";

/**
 * Zod runtime schemas for MCP tool inputs.
 *
 * Each schema below is followed by a compile-time assertion that the
 * z.infer<typeof X> matches the corresponding TypeScript type from
 * Product-Agent-app. If the app changes a type, tsc fails here.
 *
 * This is layer 2 of schema-drift prevention (see ARCHITECTURE.md).
 */

// ── Block schemas ─────────────────────────────────────────────────────

const AccordionBlockSchema = z.object({
  id: z.string(),
  type: z.literal("accordion"),
  label: z.string(),
  content: z.string(),
  defaultOpen: z.boolean().optional(),
});

const PillsBlockSchema = z.object({
  id: z.string(),
  type: z.literal("pills"),
  items: z.array(z.object({ label: z.string(), value: z.string() })),
});

const QuoteBlockSchema = z.object({
  id: z.string(),
  type: z.literal("quote"),
  content: z.string(),
  attribution: z.string().optional(),
});

export const BlockSchema = z.discriminatedUnion("type", [
  AccordionBlockSchema,
  PillsBlockSchema,
  QuoteBlockSchema,
]);

// ── Metrics ───────────────────────────────────────────────────────────
// A metric is a first-class object on the product line, not a block. An
// outcome extends a metric via Entity.metricId and the metric outlives it.

export const MetricFrequencySchema = z.enum(["daily", "weekly", "monthly", "quarterly"]);
export const MetricValueFormatSchema = z.enum([
  "number", "currency_usd", "currency_eur", "currency_gbp", "percentage",
]);

export const CreateMetricInputSchema = z.object({
  name: z.string().min(1),
  metricType: z.enum(["business", "product"]).optional(),
  status: z.enum(["active", "paused"]).optional(),
  frequency: MetricFrequencySchema.optional(),
  valueFormat: MetricValueFormatSchema.optional(),
  parentMetricId: z.string().optional(),
  initialValue: z.number().optional(),
  numericTarget: z.number().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

// Target fields also accept null, which clears them — see UpdateMetricPatch
// in StoreAdapter.ts. Every other field rejects null; the API 400s on it.
export const MetricPatchSchema = z.object({
  name: z.string().min(1).optional(),
  metricType: z.enum(["business", "product"]).optional(),
  frequency: MetricFrequencySchema.optional(),
  valueFormat: MetricValueFormatSchema.optional(),
  status: z.enum(["active", "paused"]).optional(),
  initialValue: z.number().nullable().optional(),
  numericTarget: z.number().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
});

// ── Create-entity input ───────────────────────────────────────────────

export const CreateEntityInputSchema = z.object({
  productLineId: z.string(),
  level: z.enum(["business_outcome", "product_outcome", "opportunity", "solution", "assumption", "test"]),
  title: z.string().min(1),
  description: z.string().optional(),
  parentId: z.string().optional(),
  status: z.enum(["draft", "explore", "commit", "done", "archived", "dropped"]).optional(),
  personaId: z.string().optional(),
  secondaryPersonaIds: z.array(z.string()).optional(),
  assumptionType: z.enum(["desirability", "usability", "feasibility", "viability", "ethical"]).optional(),
  testType: z.enum(["prototype", "survey", "data_mining", "research_spike"]).optional(),
});

// ── Compile-time drift assertions ─────────────────────────────────────
// If these fail to compile, Zod and TypeScript disagree about a type.
// Fix the Zod schema until both compile. Do NOT relax the assertion.

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _assertBlock: Exact<z.infer<typeof BlockSchema>, Block> = true;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _assertCreateEntityInput: Exact<z.infer<typeof CreateEntityInputSchema>, CreateEntityInput> = true;

// Re-export inferred types so tool handlers stay in lockstep
export type ZBlock = z.infer<typeof BlockSchema>;
export type ZCreateEntityInput = z.infer<typeof CreateEntityInputSchema>;

// ── Story map backbone ────────────────────────────────────────────────

export const StoryStepStatusSchema = z.enum(["in_product", "manual", "other_app"]);

export const StoryMapActivitySchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string().optional(),
  steps: z.array(z.object({
    id: z.string(),
    name: z.string().min(1),
    persona: z.string().optional(),
    status: StoryStepStatusSchema.optional(),
    description: z.string().optional(),
  })),
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _assertStoryMapActivity: Exact<z.infer<typeof StoryMapActivitySchema>, StoryMapActivity> = true;

// ── Partial-update schemas (Partial<Entity>, Partial<Block>) ──────────
// We don't drift-assert these — Partial<T> erases discriminated-union
// information that Zod can't faithfully model. The narrow tools below
// only allow patching a safe subset of fields.

export const EntityPatchSchema = z.object({
  title: z.string().optional(),
  description: z.string().optional(),
  status: z.enum(["draft", "explore", "commit", "done", "archived", "dropped"]).optional(),
  personaId: z.string().optional(),
  secondaryPersonaIds: z.array(z.string()).optional(),
  assumptionType: z.enum(["desirability", "usability", "feasibility", "viability", "ethical"]).optional(),
  testType: z.enum(["prototype", "survey", "data_mining", "research_spike"]).optional(),
  iceScore: z.object({
    i: z.number(),
    c: z.number(),
    e: z.number(),
    rationale: z.string().optional(),
  }).optional(),
  stories: z.array(z.object({
    id: z.string(),
    title: z.string(),
    persona: z.string(),
    activity: z.string(),
    task: z.string(),
    iteration: z.object({ kind: z.enum(["ws", "enh", "ga"]), label: z.string() }),
    narrative: z.object({ role: z.string(), action: z.string(), benefit: z.string() }).optional(),
    context: z.string().optional(),
    outOfScope: z.array(z.string()).optional(),
    dependencies: z.array(z.string()).optional(),
    humanVerification: z.string().optional(),
    acceptanceCriteria: z.string().optional(),
    analyticsEvents: z.array(z.object({ name: z.string(), properties: z.record(z.string()) })).optional(),
    taskType: z.enum(["user", "system"]).optional(),
    done: z.boolean().optional(),
    doneAt: z.string().optional(),
  })).optional(),
  backbone: z.array(StoryMapActivitySchema).optional()
    .describe("Replaces the whole story map backbone: every activity and step in order, steps without stories included"),
});

export const StoryPatchSchema = z.object({
  title: z.string().optional(),
  persona: z.string().optional(),
  activity: z.string().optional(),
  task: z.string().optional(),
  iteration: z.object({ kind: z.enum(["ws", "enh", "ga"]), label: z.string() }).optional(),
  narrative: z.object({ role: z.string(), action: z.string(), benefit: z.string() }).optional(),
  context: z.string().optional(),
  outOfScope: z.array(z.string()).optional(),
  dependencies: z.array(z.string()).optional(),
  humanVerification: z.string().optional(),
  acceptanceCriteria: z.string().optional(),
  analyticsEvents: z.array(z.object({ name: z.string(), properties: z.record(z.string()) })).optional(),
  taskType: z.enum(["user", "system"]).optional(),
  done: z.boolean().optional(),
  doneAt: z.string().optional(),
});

export const BlockPatchSchema = z.object({
  label: z.string().optional(),
  content: z.string().optional(),
  defaultOpen: z.boolean().optional(),
  attribution: z.string().optional(),
  items: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
});

// ── ProductLineSettings partial-update schema ─────────────────────────
// No drift assertion — Partial<ProductLineSettings> erases discriminated-union
// information that Zod can't faithfully model (same pattern as EntityPatchSchema).

export const ProductLineSettingsPatchSchema = z.object({
  codebasePath: z.string().nullable().optional(),
  designSystem: z.union([
    z.object({
      mode: z.literal("designMd"),
      designMd: z.string(),
      source: z.enum(["detected", "edited", "template"]),
      confidence: z.enum(["high", "medium", "low"]).optional(),
      reasoning: z.string().optional(),
      library: z.string().nullable().optional(),
      tokensHint: z.string().nullable().optional(),
    }),
    z.object({
      mode: z.literal("skill"),
      skillName: z.string().nullable().optional(),
    }),
  ]).optional(),
  analyticsPlatform: z.union([
    z.object({
      mode: z.literal("detected"),
      platform: z.enum(["pendo", "mixpanel", "amplitude", "google_analytics", "other"]).nullable().optional(),
      confidence: z.enum(["high", "medium", "low"]).optional(),
      reasoning: z.string().optional(),
    }),
    z.object({
      mode: z.literal("manual"),
      platform: z.enum(["pendo", "mixpanel", "amplitude", "google_analytics", "other"]).nullable().optional(),
      otherName: z.string().nullable().optional(),
    }),
  ]).optional(),
  storyMap: z.object({
    enabled: z.boolean().optional(),
    sourcePath: z.string().nullable().optional(),
  }).optional(),
  detectionError: z.string().nullable().optional(),
});
