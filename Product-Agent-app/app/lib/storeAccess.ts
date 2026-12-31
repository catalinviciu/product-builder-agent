/**
 * Shared store-access helpers for /api/store/* routes.
 *
 * All scoped endpoints (entity, subtree, context, etc.) go through here so
 * read migration, atomic writes, and mutation serialization live in ONE place.
 *
 * Concurrency: writes are serialized via a process-wide Promise mutex. Multiple
 * concurrent route handlers will queue rather than race on the file.
 */
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { PRODUCT_LINES } from "@/app/lib/mock-data";
import {
  canParentMetric, createMetric, getMetric, isInside, outcomeForMetric, outcomesForMetric, placeOutcome, releaseMetricTarget,
  syncOutcomeParentage,
} from "@/app/lib/metrics";
import { replaceFile } from "@/app/lib/replace-file";
import { resolveBackbone } from "@/app/lib/story-backbone";
import {
  CHILD_LEVEL,
  ENTITY_STATUS_META,
  metricTypeForLevel,
  todayIso,
  type Block,
  type Entity,
  type EntityLevel,
  type EntityStatus,
  type ProductLine,
  type Story,
} from "@/app/lib/schemas";

export type Store = Record<string, ProductLine>;

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");
const BACKUPS_DIR = path.join(DATA_DIR, ".backups");
const MAX_BACKUPS = 5;

// ── Migration (shared with existing GET /api/store) ──────────────────

export function migrateData(data: Store): Store {
  for (const plId of Object.keys(data)) {
    if (!data[plId].personas) {
      data[plId].personas = PRODUCT_LINES[plId]?.personas ?? [];
    }
    if (data[plId].codePath === undefined) {
      data[plId].codePath = "";
    }
    for (const entity of Object.values(data[plId].entities)) {
      if (entity.level === "assumption") {
        for (const block of entity.blocks) {
          if (block.type === "accordion" && (block as { label?: string }).label === "Belief") {
            (block as { label?: string }).label = "Impact if True";
          }
        }
      }
    }
  }
  return data;
}

// ── Read / Write ──────────────────────────────────────────────────────

export async function readStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_FILE, "utf-8");
    return migrateData(JSON.parse(raw) as Store);
  } catch (err: unknown) {
    if (err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT") {
      return migrateData(JSON.parse(JSON.stringify(PRODUCT_LINES)) as Store);
    }
    throw err;
  }
}

export async function writeStore(store: Store): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });

  try {
    await fs.mkdir(BACKUPS_DIR, { recursive: true });
    await fs.access(STORE_FILE);
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    await fs.copyFile(STORE_FILE, path.join(BACKUPS_DIR, `store-${ts}.json`));
    const entries = await fs.readdir(BACKUPS_DIR);
    const backups = entries
      .filter((f) => f.startsWith("store-") && f.endsWith(".json"))
      .sort()
      .reverse();
    for (const old of backups.slice(MAX_BACKUPS)) {
      await fs.unlink(path.join(BACKUPS_DIR, old));
    }
  } catch (err) {
    console.error("[store-backup]", err);
  }

  await replaceFile(STORE_FILE, JSON.stringify(store, null, 2));
}

// ── Mutex: serialize all mutations to the store ───────────────────────

// On globalThis because Next can load this module once per route
const mutex = ((globalThis as Record<symbol, unknown>)[Symbol.for("product-agent.store-mutex")] ??= {
  chain: Promise.resolve(),
}) as { chain: Promise<unknown> };

/** Runs `fn` while no other store reader or writer that uses the mutex runs. */
export function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const next = mutex.chain.then(fn);
  mutex.chain = next.catch(() => undefined);
  return next;
}

/** Like withStoreMutex, but writes nothing by itself. Call writeStore only when something changed. */
export function withStoreLock<T>(fn: (store: Store) => Promise<T>): Promise<T> {
  return runExclusive(async () => fn(await readStore()));
}

export function withStoreMutex<T>(fn: (store: Store) => Promise<{ store: Store; result: T }>): Promise<T> {
  return withStoreLock(async (store) => {
    const { store: nextStore, result } = await fn(store);
    await writeStore(nextStore);
    return result;
  });
}

/**
 * Read-only counterpart to withStoreMutex. Reads the store and returns a value
 * without writing anything back. Use this for every GET handler — going through
 * withStoreMutex would rewrite store.json (and rotate a backup) on every read,
 * and could write stale data over a concurrent edit.
 */
export async function withStoreRead<T>(fn: (store: Store) => T | Promise<T>): Promise<T> {
  return fn(await readStore());
}

// ── Lookups ───────────────────────────────────────────────────────────

export interface FoundEntity {
  entity: Entity;
  productLine: ProductLine;
  productLineId: string;
}

export function findEntity(store: Store, entityId: string): FoundEntity | null {
  for (const productLineId of Object.keys(store)) {
    const pl = store[productLineId];
    const entity = pl.entities[entityId];
    if (entity) return { entity, productLine: pl, productLineId };
  }
  return null;
}

/** Walk parent chain from root → leaf, excluding the target entity itself. */
export function getAncestors(productLine: ProductLine, entityId: string): Entity[] {
  const chain: Entity[] = [];
  let current = productLine.entities[entityId];
  if (!current) return chain;
  let safety = 100;
  while (current.parentId && safety-- > 0) {
    const parent = productLine.entities[current.parentId];
    if (!parent) break;
    chain.unshift(parent);
    current = parent;
  }
  return chain;
}

export interface EntityNode {
  entity: Entity;
  children: EntityNode[];
}

export function buildSubtree(productLine: ProductLine, entityId: string, depth = 99): EntityNode | null {
  const root = productLine.entities[entityId];
  if (!root) return null;
  const build = (e: Entity, d: number): EntityNode => ({
    entity: e,
    children: d <= 0
      ? []
      : e.children
          .map((cid) => productLine.entities[cid])
          .filter((c): c is Entity => Boolean(c))
          .map((c) => build(c, d - 1)),
  });
  return build(root, depth);
}

// ── Mutations ─────────────────────────────────────────────────────────

export interface CreateEntityInput {
  productLineId: string;
  level: EntityLevel;
  title: string;
  description?: string;
  parentId?: string;
  status?: EntityStatus;
  personaId?: string;
  secondaryPersonaIds?: string[];
  assumptionType?: Entity["assumptionType"];
  testType?: Entity["testType"];
}

/** Validates parent/level relationship per CHILD_LEVEL hierarchy. */
export function validateParentChild(parentLevel: EntityLevel | null, childLevel: EntityLevel): string | null {
  if (parentLevel === null) {
    if (childLevel !== "business_outcome") {
      return `Top-level entities must be business_outcome (got ${childLevel}).`;
    }
    return null;
  }
  if (parentLevel === "product_outcome" && childLevel === "product_outcome") {
    return null;
  }
  const expected = CHILD_LEVEL[parentLevel];
  if (expected !== childLevel) {
    return `A ${parentLevel} cannot have a ${childLevel} child (expected ${expected ?? "none"}).`;
  }
  return null;
}

const ICON_BY_LEVEL: Record<EntityLevel, string> = {
  business_outcome: "Target",
  product_outcome: "TrendingUp",
  opportunity: "Lightbulb",
  solution: "Puzzle",
  assumption: "HelpCircle",
  test: "FlaskConical",
};

/** Refuses a persona the product line doesn't have. One the item already had is left alone. */
export function checkPersonas(
  pl: ProductLine,
  next: Pick<Partial<Entity>, "personaId" | "secondaryPersonaIds">,
  current?: Entity,
): void {
  const known = new Set([
    ...(pl.personas ?? []).map((p) => p.id),
    current?.personaId,
    ...(current?.secondaryPersonaIds ?? []),
  ]);
  const missing = [next.personaId, ...(next.secondaryPersonaIds ?? [])].find((id) => id && !known.has(id));
  if (missing) throw new Error(`Persona not found: ${missing}`);
}

export function createEntityIn(store: Store, input: CreateEntityInput): Entity {
  const pl = store[input.productLineId];
  if (!pl) throw new Error(`Product line not found: ${input.productLineId}`);

  let parentLevel: EntityLevel | null = null;
  if (input.parentId) {
    const parent = pl.entities[input.parentId];
    if (!parent) throw new Error(`Parent entity not found: ${input.parentId}`);
    parentLevel = parent.level;
  }
  const validationError = validateParentChild(parentLevel, input.level);
  if (validationError) throw new Error(validationError);
  checkPersonas(pl, input);

  const id = randomUUID();
  const today = todayIso();
  const status: EntityStatus = input.status ?? "draft";

  const entity: Entity = {
    id,
    level: input.level,
    title: input.title,
    icon: ICON_BY_LEVEL[input.level],
    description: input.description ?? "",
    status,
    statusHistory: [{ status, date: today }],
    parentId: input.parentId,
    personaId: input.personaId,
    secondaryPersonaIds: input.secondaryPersonaIds,
    assumptionType: input.assumptionType,
    testType: input.testType,
    children: [],
    blocks: [],
  };

  pl.entities[id] = entity;
  if (input.parentId) {
    pl.entities[input.parentId].children.push(id);
  } else {
    pl.tree.rootChildren.push(id);
  }

  // An outcome always arrives with a metric of its own, hung under the parent
  // outcome's metric so the metric tree matches the discovery tree.
  if (input.level === "business_outcome" || input.level === "product_outcome") {
    pl.metrics ??= [];
    const metric = createMetric(`metric-${id}`, {
      name: "Key metric",
      metricType: metricTypeForLevel(input.level),
      parentMetricId: input.parentId ? pl.entities[input.parentId]?.metricId : undefined,
    });
    pl.metrics.push(metric);
    entity.metricId = metric.id;
  }

  return entity;
}

/**
 * Deletes a leaf entity. Refuses if it still has children — the caller must
 * delete the children first. This matches the UI (see EntityView.tsx:389
 * which only renders the delete button when entity.children.length === 0).
 *
 * Returns the list of child IDs that block the delete, so callers can
 * surface a useful error to the user.
 */
export class EntityHasChildrenError extends Error {
  childIds: string[];
  constructor(childIds: string[]) {
    super(
      `Cannot delete: entity has ${childIds.length} child ${childIds.length === 1 ? "entity" : "entities"}. ` +
        `Delete the children first. Child IDs: ${childIds.join(", ")}`
    );
    this.name = "EntityHasChildrenError";
    this.childIds = childIds;
  }
}

export class EntityHasContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EntityHasContentError";
  }
}

export function deleteEntity(store: Store, entityId: string): void {
  const found = findEntity(store, entityId);
  if (!found) throw new Error(`Entity not found: ${entityId}`);
  const { entity, productLine } = found;

  if (entity.children.length > 0) {
    throw new EntityHasChildrenError(entity.children);
  }

  if (entity.blocks.length > 0) {
    throw new EntityHasContentError(
      `Cannot delete: entity has ${entity.blocks.length} block${entity.blocks.length === 1 ? "" : "s"}. Clear the blocks first.`
    );
  }

  if (entity.stories && entity.stories.length > 0) {
    throw new EntityHasContentError(
      `Cannot delete: entity has ${entity.stories.length} ${entity.stories.length === 1 ? "story" : "stories"}. Clear the stories first.`
    );
  }

  // With no stories left, whatever the backbone still shows was added on its own.
  const steps = resolveBackbone(entity).flatMap((a) => a.steps).length;
  if (steps > 0) {
    throw new EntityHasContentError(
      `Cannot delete: entity has ${steps} story map ${steps === 1 ? "step" : "steps"}. Clear the steps first.`
    );
  }

  // Unlink from parent (or root)
  if (entity.parentId) {
    const parent = productLine.entities[entity.parentId];
    if (parent) parent.children = parent.children.filter((c) => c !== entityId);
  } else {
    productLine.tree.rootChildren = productLine.tree.rootChildren.filter((c) => c !== entityId);
  }

  delete productLine.entities[entityId];

  // The metric outlives the outcome; only the target the outcome set is cleared.
  if (entity.metricId) releaseMetricTarget(productLine, entity.metricId);
}

/** A move the tree doesn't allow. Nothing was changed. */
export class EntityMoveError extends Error {}

export interface MovedEntity {
  id: string;
  title: string;
  level: EntityLevel;
  parentId: string | null;
  /** Other outcomes on the same metric, such as finished ones. They always stay together. */
  alsoMoved: { id: string; title: string }[];
}

/**
 * Moves an entity, with everything under it, to another parent, or to the top
 * when `newParentId` is null. An outcome takes its metric along, so the
 * discovery tree and the metric tree stay locked together.
 */
export function moveEntity(store: Store, entityId: string, newParentId: string | null): MovedEntity {
  const found = findEntity(store, entityId);
  if (!found) throw new Error(`Entity not found: ${entityId}`);
  const { entity, productLine: pl } = found;
  const parent = newParentId === null ? undefined : pl.entities[newParentId];
  if (newParentId !== null && !parent) {
    if (findEntity(store, newParentId)) throw new EntityMoveError("The new parent is in another product line. An entity can only move within its own.");
    throw new Error(`Parent entity not found: ${newParentId}`);
  }

  const result = (alsoMoved: Entity[]): MovedEntity => ({
    id: entity.id, title: entity.title, level: entity.level, parentId: newParentId,
    alsoMoved: alsoMoved.map(({ id, title }) => ({ id, title })),
  });
  // Its metric may sit under a plain metric in between, so leave everything as it is
  if ((entity.parentId ?? null) === newParentId) return result([]);

  const wrongLevel = validateParentChild(parent?.level ?? null, entity.level);
  if (wrongLevel) throw new EntityMoveError(wrongLevel);
  if (parent && isInside(pl, parent.id, entity.id)) {
    throw new EntityMoveError(`"${parent.title}" is "${entity.title}" itself or sits under it, so it can't be its parent.`);
  }

  const metric = entity.metricId ? getMetric(pl, entity.metricId) : undefined;
  if (!metric) {
    placeOutcome(pl, entity, parent?.id);
    return result([]);
  }

  // The metric tree only shows one outcome above another: the one its metric is being worked on for now
  const owner = parent?.metricId ? outcomeForMetric(pl, parent.metricId) : undefined;
  if (parent && owner && owner.id !== parent.id) {
    throw new EntityMoveError(`"${parent.title}" shares its metric with "${owner.title}", which is the one being worked on. Move it under "${owner.title}" instead.`);
  }
  if (!canParentMetric(pl, metric.id, parent?.metricId)) {
    throw new EntityMoveError(
      `The metric "${metric.name}" can't go under the metric of "${parent?.title}": that would create a cycle, or put a Business Outcome underneath a Product Outcome.`,
    );
  }
  const together = outcomesForMetric(pl, metric.id);
  metric.parentMetricId = parent?.metricId;
  for (const outcome of together) placeOutcome(pl, outcome, parent?.id);
  syncOutcomeParentage(pl, metric.id);
  return result(together.filter((outcome) => outcome.id !== entity.id));
}

/** Allowed-field patch — silently drops keys not in the safe list. */
const SAFE_ENTITY_FIELDS: ReadonlyArray<keyof Entity> = [
  "title",
  "description",
  "status",
  "personaId",
  "secondaryPersonaIds",
  "assumptionType",
  "testType",
  "iceScore",
  "stories",
  "backbone",
];

/** Says what is wrong with values the page can't show, or null when they are fine. */
export function invalidEntityFields(fields: { title?: unknown; status?: unknown; iceScore?: unknown }): string | null {
  const { title, status, iceScore } = fields;
  if (title !== undefined && (typeof title !== "string" || !title.trim())) return "title must be a non-empty string";
  if (status !== undefined && !Object.hasOwn(ENTITY_STATUS_META, String(status))) {
    return `status must be one of ${Object.keys(ENTITY_STATUS_META).join(", ")}`;
  }
  if (iceScore != null) {
    const { i, c, e } = iceScore as Record<string, unknown>;
    if (![i, c, e].every((n) => typeof n === "number" && n >= 1 && n <= 10)) return "iceScore needs i, c and e, each from 1 to 10";
  }
  return null;
}

export function patchEntity(entity: Entity, patch: Partial<Entity>): Entity {
  const entityRec = entity as unknown as Record<string, unknown>;
  const statusBefore = entity.status;
  for (const key of SAFE_ENTITY_FIELDS) {
    if (key in patch && patch[key] !== undefined) {
      entityRec[key as string] = patch[key] as unknown;
    }
  }
  // The main persona is never a secondary one too
  if (entity.personaId) {
    entity.secondaryPersonaIds = entity.secondaryPersonaIds?.filter((id) => id !== entity.personaId);
  }
  // Track status transitions in history
  if (patch.status && patch.status !== statusBefore) {
    entity.statusHistory = entity.statusHistory ?? [];
    entity.statusHistory.push({ status: patch.status, date: todayIso() });
  }
  return entity;
}

const SAFE_BLOCK_FIELDS = ["label", "content", "defaultOpen", "attribution", "items", "metric", "currentValue", "targetValue", "timeframe", "frequency", "valueFormat", "initialValue", "numericTarget", "startDate", "endDate", "dataSeries"] as const;

export function patchBlock(block: Block, patch: Partial<Block>): Block {
  const blockRec = block as unknown as Record<string, unknown>;
  const patchRec = patch as unknown as Record<string, unknown>;
  for (const key of SAFE_BLOCK_FIELDS) {
    if (key in patch && patchRec[key] !== undefined) {
      blockRec[key as string] = patchRec[key];
    }
  }
  return block;
}

export function moveBlock(entity: Entity, blockId: string, toIndex: number): Entity {
  const from = entity.blocks.findIndex((b) => b.id === blockId);
  if (from < 0) throw new Error("Block not found");
  const [block] = entity.blocks.splice(from, 1);
  const clamped = Math.max(0, Math.min(toIndex, entity.blocks.length));
  entity.blocks.splice(clamped, 0, block);
  return entity;
}

const SAFE_STORY_FIELDS = [
  "title", "persona", "activity", "task", "iteration", "narrative", "context",
  "outOfScope", "dependencies", "humanVerification", "acceptanceCriteria",
  "analyticsEvents", "taskType", "done", "doneAt",
] as const;

export function patchStory(story: Story, patch: Partial<Story>): Story {
  const storyRec = story as unknown as Record<string, unknown>;
  const patchRec = patch as unknown as Record<string, unknown>;
  const wasDone = Boolean(story.done);
  for (const key of SAFE_STORY_FIELDS) {
    if (key in patch && patchRec[key] !== undefined) {
      storyRec[key as string] = patchRec[key];
    }
  }
  // Replicate the done -> doneAt coupling: if the caller toggles `done`
  // without supplying an explicit `doneAt`, derive it. A story that was already
  // done keeps the day it was finished.
  if (patch.done !== undefined && patch.doneAt === undefined && (patch.done !== wasDone || !patch.done)) {
    story.doneAt = patch.done ? new Date().toISOString() : undefined;
  }
  return story;
}
