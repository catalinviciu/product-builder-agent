/**
 * Metric registry helpers — shared by the Zustand store (client) and the API
 * route handlers (server) so the two write paths can never drift.
 *
 * A metric is a first-class object on the product line. It forms the metric
 * tree through `parentMetricId`. An outcome entity may attach to a metric via
 * `Entity.metricId`, which extends that metric with a target and a discovery
 * tree; the metric itself is independent of any outcome.
 */

import { getPeriodDate, todayIso, formatMetricValue, CLOSED_OUTCOME_STATUSES, CURRENT_SCHEMA_VERSION } from "./schemas";
import type {
  Entity,
  EntityLevel,
  EntityStatus,
  Metric,
  MetricDataPoint,
  MetricFrequency,
  MetricValueFormat,
  ProductLine,
  LegacyMetricBlock,
  LegacySignal,
} from "./schemas";

// ── Lookup ────────────────────────────────────────────────────────────────

export function getMetric(pl: ProductLine, metricId: string): Metric | undefined {
  return pl.metrics?.find((m) => m.id === metricId);
}

export function getRootMetrics(pl: ProductLine): Metric[] {
  return (pl.metrics ?? []).filter((m) => !m.parentMetricId);
}

/** Direct children of a metric, in registry order. */
export function getChildMetrics(pl: ProductLine, metricId: string): Metric[] {
  return (pl.metrics ?? []).filter((m) => m.parentMetricId === metricId);
}

/** Every descendant id of a metric, breadth-first. */
export function getMetricDescendantIds(pl: ProductLine, metricId: string): Set<string> {
  const out = new Set<string>();
  const queue = [metricId];
  while (queue.length) {
    const id = queue.shift()!;
    for (const m of pl.metrics ?? []) {
      if (m.parentMetricId === id && !out.has(m.id)) {
        out.add(m.id);
        queue.push(m.id);
      }
    }
  }
  return out;
}

/** The metrics the tree shows: the active ones, and a paused one while something active sits under it. */
export function metricIdsInTree(pl: ProductLine): Set<string> {
  const byId = new Map((pl.metrics ?? []).map((m) => [m.id, m]));
  const out = new Set<string>();
  for (const metric of byId.values()) {
    if (metric.status !== "active") continue;
    for (let m: Metric | undefined = metric; m && !out.has(m.id); m = m.parentMetricId ? byId.get(m.parentMetricId) : undefined) {
      out.add(m.id);
    }
  }
  return out;
}

/**
 * The metrics that stay full size when the tree is focused on one metric:
 * the metric itself, its parent, and its direct children. Everything else in
 * the tree shrinks to a tile, which is what gives the family room to sit
 * together on one screen.
 */
export function focusFamilyIds(pl: ProductLine, metricId: string | null, inTree = metricIdsInTree(pl)): Set<string> {
  const out = new Set<string>();
  if (!metricId) return out;

  const metric = getMetric(pl, metricId);
  if (!metric) return out;

  for (const id of [metric.id, metric.parentMetricId, ...getChildMetrics(pl, metricId).map((m) => m.id)]) {
    if (id && inTree.has(id)) out.add(id);
  }

  return out;
}

/**
 * The metrics whose children are rendered when the tree opens: the focused
 * metric and every ancestor above it. Everything else starts collapsed, so a
 * branch the builder is not reading takes up no width.
 */
export function defaultExpandedMetricIds(pl: ProductLine, metricId: string | null): Set<string> {
  const out = new Set<string>();
  if (!metricId) return out;
  let current: Metric | undefined = getMetric(pl, metricId);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    out.add(current.id);
    current = current.parentMetricId ? getMetric(pl, current.parentMetricId) : undefined;
  }
  return out;
}

/** How many of the metrics the tree shows sit under this one, at any depth. */
export function descendantCountInTree(pl: ProductLine, metricId: string, inTree: Set<string>): number {
  return [...getMetricDescendantIds(pl, metricId)].filter((id) => inTree.has(id)).length;
}

/**
 * Outcome lookup comes in two flavours, because two different questions were
 * being asked of one function:
 *
 *  - "Is someone working this metric right now?" -> `activeOutcomeForMetric`.
 *    Drives the card, the attach guards, the status badge and the sort. A metric
 *    whose outcome is done/dropped/archived answers no, and can take a new one.
 *
 *  - "Who owns this node in the discovery tree?" -> `outcomeForMetric`.
 *    Answers with the active outcome, or the most recent finished one when there
 *    is none. The hierarchy walk uses this so the discovery tree does not
 *    restructure itself the moment you mark something done.
 *
 * A metric therefore holds at most one active outcome plus any number of
 * finished ones. `Entity.metricId` stays the single truth on all of them.
 */

/** Every outcome ever attached to this metric, active or finished. */
export function outcomesForMetric(pl: ProductLine, metricId: string): Entity[] {
  return Object.values(pl.entities).filter((e) => e.metricId === metricId);
}

/** The outcome currently being worked on this metric, if any. */
export function activeOutcomeForMetric(pl: ProductLine, metricId: string): Entity | undefined {
  return outcomesForMetric(pl, metricId).find((e) => !CLOSED_OUTCOME_STATUSES.has(e.status));
}

/** Finished outcomes, most recently closed first, for the links on the metric card. */
export function pastOutcomesForMetric(pl: ProductLine, metricId: string): Entity[] {
  return outcomesForMetric(pl, metricId)
    .filter((e) => CLOSED_OUTCOME_STATUSES.has(e.status))
    .sort((a, b) => closedAt(b).localeCompare(closedAt(a)));
}

/** When an outcome was closed, from its status history. Empty string sorts last. */
function closedAt(entity: Entity): string {
  const history = entity.statusHistory ?? [];
  for (let i = history.length - 1; i >= 0; i--) {
    if (CLOSED_OUTCOME_STATUSES.has(history[i].status)) return history[i].date;
  }
  return "";
}

/** The outcome that owns this metric's node in the discovery tree. */
export function outcomeForMetric(pl: ProductLine, metricId: string): Entity | undefined {
  return activeOutcomeForMetric(pl, metricId) ?? pastOutcomesForMetric(pl, metricId)[0];
}

/** The outcome already being worked on this entity's metric, when a finished entity is about to get an open status. */
export function reopenBlockedBy(pl: ProductLine, entity: Entity, status: EntityStatus): Entity | undefined {
  if (!entity.metricId || !CLOSED_OUTCOME_STATUSES.has(entity.status) || CLOSED_OUTCOME_STATUSES.has(status)) return undefined;
  return activeOutcomeForMetric(pl, entity.metricId);
}

/**
 * Clears the target after an outcome let go of its metric. The target belongs to
 * the outcome being worked on, so it stays while there still is one.
 */
export function releaseMetricTarget(pl: ProductLine, metricId: string): void {
  const metric = getMetric(pl, metricId);
  if (!metric || activeOutcomeForMetric(pl, metricId)) return;
  metric.numericTarget = undefined;
  metric.endDate = undefined;
  metric.legacyTargetValue = undefined;
  metric.legacyTimeframe = undefined;
}

/** metricId -> the outcome currently being worked on it. */
export function activeMetricToOutcome(pl: ProductLine): Record<string, Entity> {
  const map: Record<string, Entity> = {};
  for (const e of Object.values(pl.entities)) {
    if (e.metricId && !CLOSED_OUTCOME_STATUSES.has(e.status)) map[e.metricId] = e;
  }
  return map;
}

/** metricId -> its finished outcomes, most recently closed first. */
export function pastMetricToOutcomes(pl: ProductLine): Record<string, Entity[]> {
  const map: Record<string, Entity[]> = {};
  for (const e of Object.values(pl.entities)) {
    if (!e.metricId || !CLOSED_OUTCOME_STATUSES.has(e.status)) continue;
    (map[e.metricId] ??= []).push(e);
  }
  for (const list of Object.values(map)) {
    list.sort((a, b) => closedAt(b).localeCompare(closedAt(a)));
  }
  return map;
}

/** The most recent data point, or undefined on an empty series. */
export function latestPoint(metric: Metric): MetricDataPoint | undefined {
  return metric.dataSeries.length ? metric.dataSeries[metric.dataSeries.length - 1] : undefined;
}

/**
 * A metric with its recorded series replaced by a three-field digest. List
 * reads return these: a product line with fifty metrics carries thousands of
 * data points, which is far more than any caller listing metrics asked for.
 * Read the series itself one metric at a time, through the single-metric GET.
 */
export type MetricSummary = Omit<Metric, "dataSeries"> & {
  pointCount: number;
  latestDate?: string;
  latestValue?: number;
};

/** Strips the recorded series off a metric, keeping a digest of it. */
export function toMetricSummary(metric: Metric): MetricSummary {
  const { dataSeries, ...rest } = metric;
  const last = latestPoint(metric);
  return {
    ...rest,
    pointCount: dataSeries.length,
    ...(last ? { latestDate: last.date, latestValue: last.value } : {}),
  };
}

/** True once a metric carries a real target — the structured shape. Legacy metrics carry strings instead. */
export function hasTarget(metric: Metric): boolean {
  return metric.numericTarget !== undefined;
}

/**
 * One-line summary for a collapsed card: where the metric is now and where it
 * is headed. Falls back to the pre-v2 display strings when there is no target.
 */
export function metricPreview(metric: Metric): string {
  const last = latestPoint(metric);
  const fmt = (v: number) => formatMetricValue(v, metric.valueFormat);
  const current = last ? fmt(last.value) : metric.legacyCurrentValue;
  const target = metric.numericTarget !== undefined ? fmt(metric.numericTarget) : metric.legacyTargetValue;

  if (current && target) return `Now ${current}, target ${target}`;
  if (current) return `Now ${current}`;
  if (target) return `Target ${target}`;
  return "";
}

// ── Hierarchy ─────────────────────────────────────────────────────────────

/**
 * Walks up `parentMetricId` and returns the first ancestor that has an outcome
 * attached. Metrics with no outcome are transparent — they are skipped, so a
 * PO can sit under a BO through any number of plain tracking metrics.
 */
export function nearestOutcomeAncestor(pl: ProductLine, metricId: string): Entity | undefined {
  let current = getMetric(pl, metricId);
  const seen = new Set<string>([metricId]);
  while (current?.parentMetricId) {
    if (seen.has(current.parentMetricId)) return undefined; // corrupt cycle; refuse to loop
    seen.add(current.parentMetricId);
    const outcome = outcomeForMetric(pl, current.parentMetricId);
    if (outcome) return outcome;
    current = getMetric(pl, current.parentMetricId);
  }
  return undefined;
}

/**
 * Whether `metricId` may be moved under `newParentId`.
 * Rejects cycles, and rejects a placement that would put a Business Outcome
 * underneath a Product Outcome — the entity hierarchy has no such shape.
 */
export function canParentMetric(
  pl: ProductLine,
  metricId: string,
  newParentId: string | undefined,
): boolean {
  if (!newParentId) return true; // promoting to a root is always legal
  if (newParentId === metricId) return false;
  if (getMetricDescendantIds(pl, metricId).has(newParentId)) return false;
  if (!getMetric(pl, newParentId)) return false;

  // Everything under the metric moves along, so a BO anywhere in there counts too
  return !hasBusinessOutcome(pl, [metricId, ...getMetricDescendantIds(pl, metricId)]) || !isUnderProductOutcome(pl, newParentId);
}

function hasBusinessOutcome(pl: ProductLine, metricIds: string[]): boolean {
  return metricIds.some((id) => outcomesForMetric(pl, id).some((o) => o.level === "business_outcome"));
}

/** Whether this metric, or one above it, has a Product Outcome. */
function isUnderProductOutcome(pl: ProductLine, metricId: string | undefined): boolean {
  const seen = new Set<string>();
  let cursor = metricId;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    if (outcomeForMetric(pl, cursor)?.level === "product_outcome") return true;
    cursor = getMetric(pl, cursor)?.parentMetricId;
  }
  return false;
}

/** Why this outcome can't go on this metric, or undefined when it can. A Business Outcome never sits under a Product Outcome. */
export function attachBlockedBecause(pl: ProductLine, metricId: string, entity: Entity): string | undefined {
  if (entity.level === "business_outcome" && isUnderProductOutcome(pl, getMetric(pl, metricId)?.parentMetricId)) {
    return "a metric above this one has a Product Outcome, so a Business Outcome can't go here";
  }
  if (entity.level === "product_outcome" && hasBusinessOutcome(pl, [...getMetricDescendantIds(pl, metricId)])) {
    return "a metric below this one has a Business Outcome, so a Product Outcome can't go here";
  }
  return undefined;
}

/** Whether `entityId` is `ancestorId`, or sits somewhere under it. */
export function isInside(pl: ProductLine, entityId: string, ancestorId: string): boolean {
  const seen = new Set<string>();
  let cursor: string | undefined = entityId;
  while (cursor && !seen.has(cursor)) {
    if (cursor === ancestorId) return true;
    seen.add(cursor);
    cursor = pl.entities[cursor]?.parentId;
  }
  return false;
}

/** Detaches an entity from wherever it currently sits in the discovery tree. */
function unlinkFromTree(pl: ProductLine, entity: Entity): void {
  if (entity.parentId && pl.entities[entity.parentId]) {
    const parent = pl.entities[entity.parentId];
    parent.children = parent.children.filter((id) => id !== entity.id);
  }
  pl.tree.rootChildren = pl.tree.rootChildren.filter((id) => id !== entity.id);
}

/** Places an entity under `newParentId`, or at the root when undefined. */
export function placeOutcome(pl: ProductLine, entity: Entity, newParentId: string | undefined): void {
  if (entity.parentId === newParentId) {
    // Already correct, but make sure it is actually listed exactly once.
    const list = newParentId ? pl.entities[newParentId]?.children : pl.tree.rootChildren;
    if (list && !list.includes(entity.id)) list.push(entity.id);
    return;
  }
  // Its new parent sits below it now. That one takes its place first, or both would hang under each other
  // and disappear from the tree with everything in them.
  if (newParentId && pl.entities[newParentId] && isInside(pl, newParentId, entity.id)) {
    placeOutcome(pl, pl.entities[newParentId], entity.parentId);
  }
  unlinkFromTree(pl, entity);
  if (newParentId && pl.entities[newParentId]) {
    pl.entities[newParentId].children.push(entity.id);
    entity.parentId = newParentId;
  } else {
    pl.tree.rootChildren.push(entity.id);
    entity.parentId = undefined;
  }
}

/**
 * Re-derives discovery-tree parentage from metric parentage for a metric and
 * everything beneath it. This is what keeps the two trees locked together.
 */
export function syncOutcomeParentage(pl: ProductLine, metricId: string): void {
  const ids = [metricId, ...getMetricDescendantIds(pl, metricId)];
  for (const id of ids) {
    const parentId = nearestOutcomeAncestor(pl, id)?.id;
    // Every outcome on this metric travels with it, finished ones included, so
    // a metric move never strands past work somewhere unrelated.
    for (const outcome of outcomesForMetric(pl, id)) {
      // An outcome without a metric can't be found from the metrics, so what is under it stays there.
      const current = outcome.parentId ? pl.entities[outcome.parentId] : undefined;
      if (!parentId && current && !current.metricId) continue;
      placeOutcome(pl, outcome, parentId);
    }
  }
}

/** The level a new outcome on this metric takes. Above a Business Outcome it can only be another one. */
export function levelForMetric(pl: ProductLine, metricId: string): EntityLevel {
  if (!nearestOutcomeAncestor(pl, metricId)) return "business_outcome";
  return hasBusinessOutcome(pl, [...getMetricDescendantIds(pl, metricId)]) ? "business_outcome" : "product_outcome";
}

// ── Data points ───────────────────────────────────────────────────────────

/**
 * Upserts one data point, snapped to the metric's recording period, keeping the
 * series sorted. The single implementation for both the UI and the MCP path —
 * the MCP path previously skipped snapping and could write a Wednesday value
 * onto a weekly metric.
 */
export function upsertDataPoint(metric: Metric, date: string, value: number): void {
  const snapped = snapToPeriod(date, metric.frequency);
  const existing = metric.dataSeries.find((dp) => dp.date === snapped);
  if (existing) {
    existing.value = value;
    return;
  }
  metric.dataSeries.push({ date: snapped, value });
  metric.dataSeries.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Lines the recorded values up with a new frequency. A longer period keeps its
 * last value. With the frequency it already has, nothing changes.
 */
export function changeFrequency(metric: Metric, frequency: MetricFrequency): void {
  if (metric.frequency === frequency) return;
  const points = metric.dataSeries;
  metric.frequency = frequency;
  metric.dataSeries = [];
  for (const { date, value } of points) upsertDataPoint(metric, date, value);
}

/** How many recorded values would stay with another frequency. */
export function valuesKept(metric: Metric, frequency: MetricFrequency): number {
  if (metric.frequency === frequency) return metric.dataSeries.length;
  return new Set(metric.dataSeries.map((dp) => snapToPeriod(dp.date, frequency))).size;
}

/** True for a day that exists, written as YYYY-MM-DD. Other dates would show as "Invalid Date". */
export function isIsoDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function snapToPeriod(date: string, frequency: MetricFrequency): string {
  const parsed = new Date(date + "T00:00:00");
  if (Number.isNaN(parsed.getTime())) return date;
  return getPeriodDate(parsed, frequency);
}

// ── Creation ──────────────────────────────────────────────────────────────

export interface NewMetricInput {
  name: string;
  metricType: Metric["metricType"];
  status?: Metric["status"];
  frequency?: MetricFrequency;
  valueFormat?: MetricValueFormat;
  parentMetricId?: string;
  initialValue?: number;
  numericTarget?: number;
  startDate?: string;
  endDate?: string;
}

export function createMetric(id: string, input: NewMetricInput): Metric {
  const metric: Metric = {
    id,
    name: input.name.trim(),
    metricType: input.metricType,
    status: input.status ?? "active",
    frequency: input.frequency ?? "weekly",
    valueFormat: input.valueFormat ?? "number",
    dataSeries: [],
    createdAt: todayIso(),
  };
  if (input.parentMetricId) metric.parentMetricId = input.parentMetricId;
  if (input.initialValue !== undefined) metric.initialValue = input.initialValue;
  if (input.numericTarget !== undefined) metric.numericTarget = input.numericTarget;
  if (input.startDate) metric.startDate = input.startDate;
  if (input.endDate) metric.endDate = input.endDate;
  return metric;
}

// ── Migration to schema v2 ────────────────────────────────────────────────

type PreV2Entity = Entity & { signals?: LegacySignal[] };

/**
 * Lifts pre-v2 data into the metric registry, in place.
 *
 * Before v2 the same idea was stored twice: a `metric` block on the BO/PO, and
 * a root signal on `entity.signals` mirroring it. Those collapse into the one
 * metric the outcome attaches to. Child signals become child metrics. Signals
 * that were stored on a Business Outcome — invisible in the old UI, since only
 * POs rendered a Signals tab — migrate the same way and become visible.
 *
 * Legacy metric blocks hold display strings ("$1.2M", "<3%") with no numbers
 * behind them. Those strings are preserved as-is; no values are invented.
 */
export function migrateProductLineToMetrics(pl: ProductLine): boolean {
  if (pl.schemaVersion !== undefined && pl.schemaVersion >= CURRENT_SCHEMA_VERSION) return false;
  if (pl.metrics !== undefined && pl.metrics.length > 0) {
    pl.schemaVersion = CURRENT_SCHEMA_VERSION;
    return false;
  }

  const metrics: Metric[] = [];
  /** old signal id -> new metric id, so child signals can find their parent */
  const signalToMetric: Record<string, string> = {};

  const entities = Object.values(pl.entities) as PreV2Entity[];
  const outcomes = entities.filter(
    (e) => e.level === "business_outcome" || e.level === "product_outcome",
  );

  // Pass 1 — one metric per outcome, from its metric block plus its root signal.
  for (const entity of outcomes) {
    const block = entity.blocks.find(
      (b) => (b as unknown as LegacyMetricBlock).type === "metric",
    ) as unknown as LegacyMetricBlock | undefined;
    const signals = entity.signals ?? [];
    const rootSignal = signals.find((s) => !s.parentSignalId);

    const name =
      block?.metric?.trim() || rootSignal?.name?.trim() || entity.title || "Key metric";

    const metric: Metric = {
      id: `metric-${entity.id}`,
      name,
      metricType: entity.level === "business_outcome" ? "business" : "product",
      status: "active",
      frequency: block?.frequency ?? rootSignal?.frequency ?? "weekly",
      valueFormat: block?.valueFormat ?? rootSignal?.valueFormat ?? "number",
      dataSeries: (block?.dataSeries?.length ? block.dataSeries : rootSignal?.dataSeries) ?? [],
      createdAt: rootSignal?.createdAt ?? todayIso(),
    };

    if (block?.initialValue !== undefined) metric.initialValue = block.initialValue;
    if (block?.numericTarget !== undefined) metric.numericTarget = block.numericTarget;
    if (block?.startDate) metric.startDate = block.startDate;
    if (block?.endDate) metric.endDate = block.endDate;

    // Legacy thin block: strings only, nothing numeric to carry across.
    if (block && block.frequency === undefined) {
      if (block.currentValue) metric.legacyCurrentValue = block.currentValue;
      if (block.targetValue) metric.legacyTargetValue = block.targetValue;
      if (block.timeframe) metric.legacyTimeframe = block.timeframe;
    }

    metrics.push(metric);
    entity.metricId = metric.id;
    if (rootSignal) signalToMetric[rootSignal.id] = metric.id;

    // The block and the signals array are now redundant.
    entity.blocks = entity.blocks.filter(
      (b) => (b as unknown as LegacyMetricBlock).type !== "metric",
    );
  }

  // Pass 2 — child signals become child metrics. Two passes over the list so a
  // signal nested under a signal resolves whatever the array order.
  const pending: Array<{ signal: LegacySignal; owner: PreV2Entity }> = [];
  for (const entity of outcomes) {
    for (const signal of entity.signals ?? []) {
      if (!signal.parentSignalId) continue;
      pending.push({ signal, owner: entity });
    }
  }

  for (const { signal } of pending) {
    signalToMetric[signal.id] = `metric-${signal.id}`;
  }

  for (const { signal, owner } of pending) {
    metrics.push({
      id: signalToMetric[signal.id],
      name: signal.name,
      metricType: "product",
      status: signal.status === "paused" ? "paused" : "active",
      frequency: signal.frequency,
      valueFormat: signal.valueFormat,
      dataSeries: signal.dataSeries ?? [],
      createdAt: signal.createdAt,
      parentMetricId:
        signalToMetric[signal.parentSignalId!] ?? owner.metricId ?? undefined,
    });
  }

  // Pass 3 — outcome metrics inherit the entity hierarchy they already had.
  for (const entity of outcomes) {
    if (!entity.parentId) continue;
    const parentMetricId = pl.entities[entity.parentId]?.metricId;
    if (!parentMetricId || !entity.metricId) continue;
    const metric = metrics.find((m) => m.id === entity.metricId);
    if (metric) metric.parentMetricId = parentMetricId;
  }

  for (const entity of entities) {
    delete entity.signals;
  }

  pl.metrics = metrics;
  pl.schemaVersion = CURRENT_SCHEMA_VERSION;
  return true;
}
