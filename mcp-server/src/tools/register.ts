import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { StoreAdapter } from "../adapters/StoreAdapter.js";
import {
  BlockSchema,
  CreateEntityInputSchema,
  EntityPatchSchema,
  BlockPatchSchema,
  CreateMetricInputSchema,
  MetricPatchSchema,
  ProductLineSettingsPatchSchema,
  StoryPatchSchema,
  StoryStepStatusSchema,
} from "./schemas.js";
import type { Block, Entity, EntityNode, ProductLineSettings, Story } from "../types.js";
import type { CreateMetricInput, UpdateMetricPatch } from "../adapters/StoreAdapter.js";

/**
 * Sent to the client in the MCP `initialize` reply; Claude Code puts it in the
 * agent's system prompt for the whole session. Clients read it once at connect,
 * so a change here needs a rebuild and a `/mcp` reconnect to take effect.
 */
export const MCP_SERVER_INSTRUCTIONS = [
  "Product Agent holds this user's product context as a tree: business outcome > product outcome > opportunity > solution > assumption > test.",
  "Before answering a question or doing a task about the product, call pa_get_outline (on the entity the user pointed you at, or on the product line; use pa_list_product_lines if you don't know it) to see what exists, including done, dropped and archived work.",
  "Then open only the entities you need with pa_get_entity.",
  "Don't call pa_get_context or pa_get_subtree with a deep depth on an outcome: the result is too large.",
  "Before proposing a new entity, check the outline for an existing or dropped one with the same idea.",
].join(" ");

/**
 * Plain-text map of the tree: one indented line per entity, `level | status | title | id`.
 * Every status is kept, closed work included. Mirrors buildOutline() in the cloud app.
 */
function formatOutline(pl: { id: string; name: string }, ancestors: Entity[], roots: EntityNode[]): string {
  const lines: string[] = [];
  const line = (e: Entity, indent: number) =>
    lines.push(`${"  ".repeat(indent)}${e.level} | ${e.status} | ${e.title} | ${e.id}`);
  const walk = (n: EntityNode, indent: number) => {
    line(n.entity, indent);
    for (const c of n.children) walk(c, indent + 1);
  };
  ancestors.forEach((a, i) => line(a, i));
  for (const r of roots) walk(r, ancestors.length);
  const header = `Product line: ${pl.name} (${pl.id}) | ${lines.length} entities | format: level | status | title | id`;
  return [header, ...lines].join("\n");
}

/**
 * Registers all Product Agent MCP tools on the given server.
 *
 * Design rules (see ARCHITECTURE.md):
 *  - Narrow, named tools — no über-tool with many toggles.
 *  - No identity parameters (userId/orgId). Identity flows from the
 *    adapter's auth token, never from tool input.
 *  - Read tools are scoped by intent: entity / ancestors / subtree /
 *    context — pick the smallest one that answers the question.
 */
export function registerTools(server: McpServer, adapter: StoreAdapter): void {
  const ok = (data: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  });

  // ── Reads ────────────────────────────────────────────────────────

  server.registerTool(
    "pa_list_product_lines",
    {
      title: "List product lines",
      description: "Returns summaries (id, name, status, description) for every product line the current user owns. Use this when you need to pick or reference a product line by name.",
      inputSchema: {},
    },
    async () => ok(await adapter.listProductLines())
  );

  server.registerTool(
    "pa_get_product_line",
    {
      title: "Get product line shell",
      description: "Returns the full product line record EXCLUDING the entity tree (personas, blocks, settings, top-level metadata). Use this when you need the product line's name, personas, product-line-level blocks or settings (codebase, design system, analytics platform, story map) but NOT the discovery tree contents.",
      inputSchema: { productLineId: z.string() },
    },
    async ({ productLineId }) => ok(await adapter.getProductLine(productLineId))
  );

  server.registerTool(
    "pa_get_entity",
    {
      title: "Get a single entity",
      description: "Returns one entity with its blocks. Does NOT include parents or children. Use when you already know the entity ID and only need that entity's own content.",
      inputSchema: { entityId: z.string() },
    },
    async ({ entityId }) => ok(await adapter.getEntity(entityId))
  );

  server.registerTool(
    "pa_get_ancestors",
    {
      title: "Get parent chain",
      description: "Returns the parent chain from the entity up to the product line root, ordered root→leaf. Use when you need OST context (e.g. which Product Outcome this Solution sits under) without descendants.",
      inputSchema: { entityId: z.string() },
    },
    async ({ entityId }) => ok(await adapter.getAncestors(entityId))
  );

  server.registerTool(
    "pa_get_subtree",
    {
      title: "Get entity + descendants",
      description: "Returns the entity and its descendants, nested, to the requested depth (default 99 = full subtree). Use for read-only synthesis across a branch (e.g. WIP briefing, opportunity review).",
      inputSchema: {
        entityId: z.string(),
        depth: z.number().int().min(0).max(99).optional(),
      },
    },
    async ({ entityId, depth }) => ok(await adapter.getSubtree(entityId, depth))
  );

  server.registerTool(
    "pa_get_context",
    {
      title: "Get entity in context (composite)",
      description: "Returns { productLine, ancestors, entity, descendants } in one call. The recommended default for skills that need to reason about an entity in its surroundings. Cheaper than chaining pa_get_ancestors + pa_get_subtree.",
      inputSchema: {
        entityId: z.string(),
        ancestors: z.boolean().optional(),
        descendantsDepth: z.number().int().min(0).max(99).optional(),
        productLineMeta: z.boolean().optional(),
      },
    },
    async ({ entityId, ancestors, descendantsDepth, productLineMeta }) =>
      ok(await adapter.getContext(entityId, { ancestors, descendantsDepth, productLineMeta }))
  );

  server.registerTool(
    "pa_get_outline",
    {
      title: "Get tree outline (map)",
      description: "Call this FIRST for any question or task about the product. Returns the tree as plain text, one indented line per entity: level | status | title | id. Every status is included (done, dropped and archived too), so you can see what was already built, tested or dropped. Pass entityId to get that entity's ancestors plus its full subtree, or productLineId for the whole product line. Then open only the entities you need with pa_get_entity.",
      inputSchema: {
        productLineId: z.string().optional(),
        entityId: z.string().optional(),
      },
    },
    async ({ productLineId, entityId }) => {
      let text: string;
      if (entityId) {
        const ctx = await adapter.getContext(entityId, { ancestors: true, descendantsDepth: 99, productLineMeta: false });
        text = formatOutline(ctx.productLine, ctx.ancestors, [{ entity: ctx.entity, children: ctx.descendants }]);
      } else if (productLineId) {
        const pl = await adapter.getProductLine(productLineId);
        const roots = await Promise.all(pl.tree.rootChildren.map((id) => adapter.getSubtree(id, 99)));
        text = formatOutline(pl, [], roots);
      } else {
        throw new Error("Pass entityId or productLineId");
      }
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.registerTool(
    "pa_get_story",
    {
      title: "Get a single story by id",
      description: "Returns ONE story by id from a solution entity — its narrative, acceptance criteria, context, scope, dependencies, and analytics events. Use this instead of pa_get_entity when you only need a single story.",
      inputSchema: {
        entityId: z.string(),
        storyId: z.string(),
      },
    },
    async ({ entityId, storyId }) => ok(await adapter.getStory(entityId, storyId))
  );

  // ── Writes ───────────────────────────────────────────────────────

  server.registerTool(
    "pa_create_entity",
    {
      title: "Create entity",
      description: "Creates an entity at the specified level under the given parent. Parent level must match the OST hierarchy (e.g. an Opportunity's parent must be a Product Outcome). Returns the created entity.",
      inputSchema: CreateEntityInputSchema.shape,
    },
    async (input) => ok(await adapter.createEntity(input))
  );

  server.registerTool(
    "pa_update_entity",
    {
      title: "Update entity fields",
      description: "Partial update of safe fields on an entity (title, description, status, persona, ICE, assumption/test type). Does NOT touch blocks — use pa_add_block / pa_update_block / pa_delete_block / pa_move_block for those, and the pa_*_metric tools for the outcome's metric.",
      inputSchema: {
        entityId: z.string(),
        patch: EntityPatchSchema,
      },
    },
    async ({ entityId, patch }) => ok(await adapter.updateEntity(entityId, patch as Partial<Entity>))
  );

  server.registerTool(
    "pa_move_entity",
    {
      title: "Move an entity to another parent",
      description: "Moves an entity of any level under another parent in the same product line, as its last child. Everything under it moves along, and its text, status and stories stay the same. The new parent must be one level up: opportunity under product outcome, solution under opportunity, assumption under solution, test under assumption. A product outcome goes under a business outcome or another product outcome. Pass parentId null for the top, which only a business outcome can be at. An outcome takes its metric along in the metric tree, together with any other outcome on that metric (listed in alsoMoved). To move only a metric use pa_reparent_metric. A move that isn't allowed changes nothing and says why.",
      inputSchema: {
        entityId: z.string(),
        parentId: z.string().nullable().describe("Id of the new parent entity, or null to move to the top"),
      },
    },
    async ({ entityId, parentId }) => ok(await adapter.moveEntity(entityId, parentId))
  );

  server.registerTool(
    "pa_delete_entity",
    {
      title: "Delete a leaf entity",
      description: "Deletes an entity ONLY if it has no children. Mirrors the UI rule — to remove a branch, delete the deepest leaves first and work upward. The API returns HTTP 409 with the blocking child IDs if the entity is not a leaf, so the caller knows what to delete first.",
      inputSchema: { entityId: z.string() },
    },
    async ({ entityId }) => {
      await adapter.deleteEntity(entityId);
      return ok({ deleted: entityId });
    }
  );

  server.registerTool(
    "pa_add_block",
    {
      title: "Append a block",
      description: "Appends a new block (accordion/pills/quote) to an entity's blocks array. Use accordion for free-form sections, pills for key/value pairs, quote for verbatim user quotes. Metrics are NOT blocks — they live on the product line, see pa_create_metric.",
      inputSchema: {
        entityId: z.string(),
        block: z.object({
          type: z.enum(["accordion", "pills", "quote"]),
          label: z.string().optional(),
          content: z.string().optional(),
          attribution: z.string().optional(),
          defaultOpen: z.boolean().optional(),
          items: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
        }),
      },
    },
    async ({ entityId, block }) => ok(await adapter.addBlock(entityId, block as Block))
  );

  server.registerTool(
    "pa_update_block",
    {
      title: "Update a block by id",
      description: "Patches safe fields of an existing block (located by its string id). The block's id and type cannot be changed. To reorder use pa_move_block. Metric config lives on the metric itself — see pa_update_metric.",
      inputSchema: {
        entityId: z.string(),
        blockId: z.string(),
        patch: BlockPatchSchema,
      },
    },
    async ({ entityId, blockId, patch }) =>
      ok(await adapter.updateBlock(entityId, blockId, patch as Partial<Block>))
  );

  server.registerTool(
    "pa_delete_block",
    {
      title: "Delete a block by id",
      description: "Deletes ONE block (located by its string id) from an entity, leaving every other block untouched.",
      inputSchema: {
        entityId: z.string(),
        blockId: z.string(),
      },
    },
    async ({ entityId, blockId }) => {
      await adapter.deleteBlock(entityId, blockId);
      return ok({ deleted: blockId });
    }
  );

  // ── Metrics ───────────────────────────────────────────────────────────
  // A metric is a first-class object on the product line. It forms the metric
  // tree through parentMetricId and exists with or without an outcome. An
  // outcome (BO/PO) extends a metric via Entity.metricId, adding a target and
  // a discovery tree; deleting the outcome leaves the metric standing.

  server.registerTool(
    "pa_list_metrics",
    {
      title: "List a product line's metrics",
      description: "Returns the full metric registry for a product line, each metric digested — its recorded series is replaced by pointCount, latestDate and latestValue. Call pa_get_metric for one metric's full series. Each metric's parentMetricId builds the metric tree; a metric with no parentMetricId is a root. To find which outcome extends a metric, match it against the entities' metricId — several outcomes can share one metric over time, of which at most one is active; the rest are done, dropped or archived. Prefer pa_get_metric_tree when you want the shape rather than a flat list.",
      inputSchema: { productLineId: z.string() },
    },
    async ({ productLineId }) => ok(await adapter.listMetrics(productLineId))
  );

  server.registerTool(
    "pa_create_metric",
    {
      title: "Create a metric",
      description: "Creates a metric on a product line, optionally under a parent metric (making it an input metric, shown as a 'signal' on the parent's outcome). A metric needs no outcome — map the metric tree first, then attach outcomes to the metrics you want to move with pa_attach_outcome. metricType (business/product) is a label the builder sets; it does not decide the level of any outcome attached later. The target fields (initialValue, numericTarget, startDate, endDate) only mean something once an outcome is attached — a reading is logged with pa_record_metric_value, not written as a target.",
      inputSchema: {
        productLineId: z.string(),
        metric: CreateMetricInputSchema,
      },
    },
    async ({ productLineId, metric }) =>
      ok(await adapter.createMetric(productLineId, metric as CreateMetricInput))
  );

  server.registerTool(
    "pa_update_metric",
    {
      title: "Update a metric",
      description: "Patches a metric's name, metricType, recording cadence, value format, status, or its target fields (initialValue, numericTarget, startDate, endDate). Changing frequency re-snaps the existing series onto the new period boundaries. Passing null on a target field clears it; the other fields reject null. Target fields only mean something while an outcome is attached — a reading is logged with pa_record_metric_value, not written as a target. To read one metric use pa_get_metric.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
        patch: MetricPatchSchema,
      },
    },
    async ({ productLineId, metricId, patch }) =>
      ok(await adapter.updateMetric(productLineId, metricId, patch as UpdateMetricPatch))
  );

  server.registerTool(
    "pa_get_metric",
    {
      title: "Get a single metric",
      description: "Returns one metric by id, including its full recorded dataSeries — the list and tree reads digest the series away, so this is where you read it. Use this when you already know the metric id and only need that metric, not the whole registry.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
      },
    },
    async ({ productLineId, metricId }) => ok(await adapter.getMetric(productLineId, metricId))
  );

  server.registerTool(
    "pa_get_metric_tree",
    {
      title: "Get the metric tree, nested",
      description: "Returns the metric tree nested from the roots down, each node carrying a digested metric (recorded series replaced by pointCount, latestDate, latestValue) plus trimmed outcome summaries (id, title, level, status) instead of whole entities — cheap by design. This is the recommended way to read the metric tree; prefer it over pa_list_metrics plus cross-referencing entities yourself. For one metric's full series, follow up with pa_get_metric.",
      inputSchema: { productLineId: z.string() },
    },
    async ({ productLineId }) => ok(await adapter.getMetricTree(productLineId))
  );

  server.registerTool(
    "pa_delete_metric",
    {
      title: "Delete a metric",
      description: "Deletes a metric. Its child metrics rise to take its place rather than being deleted, and every outcome attached to it — the active one and any finished ones — is detached, not deleted. Returns what changed: the deleted id, where its children were re-hung, the detached outcome ids and how many metrics remain.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
      },
    },
    async ({ productLineId, metricId }) => ok(await adapter.deleteMetric(productLineId, metricId))
  );

  server.registerTool(
    "pa_record_metric_value",
    {
      title: "Record a metric value",
      description: "Upserts one data point on a metric, keeping the series sorted. The date is snapped to the metric's recording period, so a Wednesday value on a weekly metric lands on that week's Monday. Use this instead of editing store.json.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
        date: z.string().describe("ISO date, YYYY-MM-DD; snapped to the metric's period (week start, month start, quarter start)"),
        value: z.number(),
      },
    },
    async ({ productLineId, metricId, date, value }) =>
      ok(await adapter.recordMetricValue(productLineId, metricId, date, value))
  );

  server.registerTool(
    "pa_delete_metric_value",
    {
      title: "Delete a recorded metric value",
      description: "Deletes one data point from a metric's series by date. The date is snapped to the metric's recording period, same as recording, so you don't need to know which day a period landed on. Returns 404 if no point exists for that period.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
        date: z.string().describe("ISO date, YYYY-MM-DD; snapped to the metric's period before matching"),
      },
    },
    async ({ productLineId, metricId, date }) =>
      ok(await adapter.deleteMetricValue(productLineId, metricId, date))
  );

  server.registerTool(
    "pa_reorder_metrics",
    {
      title: "Reorder sibling metrics",
      description: "Reorders the children of one parent metric (or the roots, when parentMetricId is null) to match the given metricIds order. Every id must already be a sibling under that parent, or the call is rejected. Siblings you leave out keep their relative order after the ones you listed. Returns just that sibling row, digested, not the whole registry.",
      inputSchema: {
        productLineId: z.string(),
        parentMetricId: z.string().nullable().describe("The parent whose children are being reordered, or null for the roots"),
        metricIds: z.array(z.string()).min(1).describe("Every sibling under that parent, in the desired order"),
      },
    },
    async ({ productLineId, parentMetricId, metricIds }) =>
      ok(await adapter.reorderMetrics(productLineId, parentMetricId, metricIds))
  );

  server.registerTool(
    "pa_reparent_metric",
    {
      title: "Move a metric in the metric tree",
      description: "Moves a metric under another metric, or to the top of the tree when parentMetricId is null. Any outcome attached at or below the moved metric follows it in the discovery tree, since the two trees are locked together. Rejects cycles and any move that would put a Business Outcome underneath a Product Outcome.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
        parentMetricId: z.string().nullable().describe("Target parent metric id, or null to move to the top"),
      },
    },
    async ({ productLineId, metricId, parentMetricId }) =>
      ok(await adapter.reparentMetric(productLineId, metricId, parentMetricId))
  );

  server.registerTool(
    "pa_attach_outcome",
    {
      title: "Attach an outcome to a metric",
      description: "Turns a metric into something you are actively trying to move, by attaching an outcome to it. Pass entityId to attach an existing Business/Product Outcome, or title to create a new one. The level is derived from tree position, not from metricType: a metric with no outcome above it gets a Business Outcome at the root, otherwise a Product Outcome under the nearest ancestor that has one. A metric holds at most one ACTIVE outcome — once its outcome is done, dropped or archived the metric is free to take a new one, and the finished outcome stays linked to it.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
        entityId: z.string().optional().describe("Attach this existing outcome"),
        title: z.string().optional().describe("Or create a new outcome with this title"),
        description: z.string().optional(),
      },
    },
    async ({ productLineId, metricId, entityId, title, description }) =>
      ok(await adapter.attachOutcome(productLineId, metricId, { entityId, title, description }))
  );

  server.registerTool(
    "pa_detach_outcome",
    {
      title: "Detach an outcome from its metric",
      description: "Removes the link between a metric and its outcome. With no entityId, detaches today's active outcome (the metric's target is cleared). With entityId, detaches that specific outcome instead — active or already finished, as long as it is attached to this metric — and only clears the metric's target when the one detached was the active one. The outcome itself is not deleted.",
      inputSchema: {
        productLineId: z.string(),
        metricId: z.string(),
        entityId: z.string().optional().describe("Detach this specific outcome instead of the active one"),
      },
    },
    async ({ productLineId, metricId, entityId }) =>
      ok(await adapter.detachOutcome(productLineId, metricId, entityId))
  );

  server.registerTool(
    "pa_move_block",
    {
      title: "Move a block to a new position",
      description: "Moves a block to a new 0-based position within the entity's blocks array. Blocks are otherwise appended at the end when created.",
      inputSchema: {
        entityId: z.string(),
        blockId: z.string(),
        toIndex: z.number().int().min(0),
      },
    },
    async ({ entityId, blockId, toIndex }) =>
      ok(await adapter.moveBlock(entityId, blockId, toIndex))
  );

  server.registerTool(
    "pa_update_story",
    {
      title: "Update a story by id",
      description: "Patches safe fields of one story (located by its string id) on a solution entity, merging only the fields you provide and leaving every other field and every other story untouched. Use this for per-story edits (e.g. writing acceptanceCriteria/analyticsEvents) instead of pa_update_entity, which replaces the whole stories array.",
      inputSchema: {
        entityId: z.string(),
        storyId: z.string(),
        patch: StoryPatchSchema,
      },
    },
    async ({ entityId, storyId, patch }) =>
      ok(await adapter.updateStory(entityId, storyId, patch as Partial<Story>))
  );

  server.registerTool(
    "pa_delete_story",
    {
      title: "Delete a story by id",
      description: "Deletes ONE story (located by its string id) from a solution entity, leaving every other story untouched.",
      inputSchema: {
        entityId: z.string(),
        storyId: z.string(),
      },
    },
    async ({ entityId, storyId }) => {
      await adapter.deleteStory(entityId, storyId);
      return ok({ deleted: storyId });
    }
  );

  server.registerTool(
    "pa_get_story_map",
    {
      title: "Get a solution's story map",
      description: "Returns a solution's activities and steps in map order, with their ids and each step's stories in short (id, title, persona, iteration). Includes steps that have no stories: things the user already does in the product, by hand or in another app. Call it before editing steps or activities.",
      inputSchema: { entityId: z.string() },
    },
    async ({ entityId }) => ok(await adapter.getStoryMap(entityId))
  );

  server.registerTool(
    "pa_add_step",
    {
      title: "Add a step without stories to a story map",
      description: "Adds a step for something the user already does, with nothing to build. The activity is matched by name and created at the end of the map if it doesn't exist. To add something that has to be built, add a story instead: its step appears on the map by itself.",
      inputSchema: {
        entityId: z.string(),
        activity: z.string().min(1).describe("Activity name"),
        name: z.string().min(1).describe("What the user does, starting with a verb"),
        status: StoryStepStatusSchema.describe("in_product: works in the product today. manual: done by hand or in person. other_app: done in another tool"),
        description: z.string().optional().describe("How it happens. Only for manual and other_app"),
        persona: z.string().optional().describe("Who does the step: a persona name, as in the stories"),
        toIndex: z.number().int().min(0).optional().describe("0-based position within the activity. Last when absent"),
      },
    },
    async ({ entityId, ...input }) => ok(await adapter.addStep(entityId, input))
  );

  server.registerTool(
    "pa_update_step",
    {
      title: "Update a story map step",
      description: "Renames a step, moves it to another activity, or changes its status or description. Renaming or moving a step updates its stories too. Status and description are only for steps without stories, and description only for manual and other_app. An empty description clears it.",
      inputSchema: {
        entityId: z.string(),
        stepId: z.string().describe("From pa_get_story_map"),
        patch: z.object({
          name: z.string().min(1).optional(),
          activity: z.string().min(1).optional().describe("Name of the activity to move the step to. Created if it doesn't exist"),
          status: StoryStepStatusSchema.optional(),
          description: z.string().optional(),
        }),
      },
    },
    async ({ entityId, stepId, patch }) => ok(await adapter.updateStep(entityId, stepId, patch))
  );

  server.registerTool(
    "pa_move_step",
    {
      title: "Reorder a step within its activity",
      description: "Moves a step to a 0-based position within its activity. To move it to another activity, use pa_update_step.",
      inputSchema: { entityId: z.string(), stepId: z.string(), toIndex: z.number().int().min(0) },
    },
    async ({ entityId, stepId, toIndex }) => ok(await adapter.moveStep(entityId, stepId, toIndex))
  );

  server.registerTool(
    "pa_delete_step",
    {
      title: "Delete a story map step",
      description: "Deletes a step that has no stories. Refused while the step has stories.",
      inputSchema: { entityId: z.string(), stepId: z.string() },
    },
    async ({ entityId, stepId }) => ok(await adapter.deleteStep(entityId, stepId))
  );

  server.registerTool(
    "pa_update_activity",
    {
      title: "Update a story map activity",
      description: "Renames an activity, which updates its stories too, or sets its description. A description is only for an activity whose steps all happen outside the product (manual or other_app, no stories). An empty description clears it.",
      inputSchema: {
        entityId: z.string(),
        activityId: z.string().describe("From pa_get_story_map"),
        patch: z.object({ name: z.string().min(1).optional(), description: z.string().optional() }),
      },
    },
    async ({ entityId, activityId, patch }) => ok(await adapter.updateActivity(entityId, activityId, patch))
  );

  server.registerTool(
    "pa_move_activity",
    {
      title: "Reorder a story map activity",
      description: "Moves an activity, with all its steps, to a 0-based position on the story map.",
      inputSchema: { entityId: z.string(), activityId: z.string(), toIndex: z.number().int().min(0) },
    },
    async ({ entityId, activityId, toIndex }) => ok(await adapter.moveActivity(entityId, activityId, toIndex))
  );

  server.registerTool(
    "pa_update_product_line_settings",
    {
      title: "Update product line settings",
      description: "Partial update of settings fields on a product line (codebasePath, designSystem, analyticsPlatform, storyMap, detectionError). Does NOT touch the entity tree, personas, or blocks.",
      inputSchema: { productLineId: z.string(), patch: ProductLineSettingsPatchSchema },
    },
    async ({ productLineId, patch }) =>
      ok(await adapter.updateProductLineSettings(productLineId, patch as Partial<ProductLineSettings>))
  );
}
