/** The file a product line is shared as: product-agent/<id>.json in the repo. */
import { createHash } from "crypto";
import { normalizeProductLine } from "@/app/lib/normalize-product-line";
import { migrateData } from "@/app/lib/storeAccess";
import { CURRENT_SCHEMA_VERSION, DEFAULT_PRODUCT_LINE_SETTINGS, LEVEL_META, PRODUCT_LINE_STATUSES, type ProductLine } from "@/app/lib/schemas";

/** Ids become file and branch names. Names in other alphabets give ids such as "--1712345". */
export function isSafeId(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9-]{1,200}$/.test(id);
}

/** A copy of the product line in the current data shape. Settings are left as they are. */
export function normalizedCopy(pl: ProductLine): ProductLine {
  const copy = structuredClone(pl);
  const { settings } = copy;
  copy.settings = structuredClone(DEFAULT_PRODUCT_LINE_SETTINGS);
  normalizeProductLine(migrateData({ [copy.id]: copy })[copy.id]);
  copy.settings = settings ?? copy.settings;
  return copy;
}

/** The part of a product line that is shared, in the file's key order. */
function sharedContent(pl: ProductLine) {
  const copy = normalizedCopy(pl);
  const { title, description, rootChildren } = copy.tree;
  return {
    schemaVersion: copy.schemaVersion,
    id: copy.id,
    name: copy.name,
    description: copy.description,
    status: copy.status,
    personas: copy.personas ?? [],
    blocks: copy.blocks ?? [],
    tree: { title, description, rootChildren },
    entities: copy.entities,
    metrics: copy.metrics ?? [],
  };
}

/**
 * `hash` is given while there is no approved version yet. It stays in the file
 * when an approver edits the rest, so a pull can tell which push was approved.
 */
export function serializeSharedFile(pl: ProductLine, hash?: string): string {
  const { schemaVersion, id, ...content } = sharedContent(pl);
  return JSON.stringify({ schemaVersion, id, pushedContentHash: hash, ...content }, null, 2) + "\n";
}

/** The hash a push left in the file, if any. It isn't part of the product line, so parsing leaves it out. */
export function pushedHash(content: string): unknown {
  try {
    return JSON.parse(content)?.pushedContentHash;
  } catch {
    return undefined;
  }
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== "object" || value === null) return value;
  const object = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(object).sort().map((key) => [key, canonical(object[key])]));
}

/**
 * Tells whether the shared content changed. Status history is left out because
 * loading an older item fills it in with today's date.
 */
export function localHash(pl: ProductLine): string {
  const content = sharedContent(pl);
  for (const entity of Object.values(content.entities)) delete entity.statusHistory;
  return hashOf(content);
}

/** The same for the same data, whatever the order of its keys. */
export function hashOf(value: unknown): string {
  // Through JSON first, so undefined values disappear as they do on disk
  const plain = JSON.parse(JSON.stringify(value) ?? "null");
  return createHash("sha256").update(JSON.stringify(canonical(plain))).digest("hex");
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isOptionalArray = (x: unknown) => x === undefined || Array.isArray(x);

/** The product line held by the parsed data, with this computer's parts at their defaults. Null when it is damaged. */
export function toProductLine(data: unknown, id: string): ProductLine | null {
  if (!isSafeId(id) || !isObject(data) || data.id !== id) return null;
  const { name, tree, entities, metrics, personas, blocks } = data;
  if (typeof name !== "string" || !name.trim()) return null;
  if (!isObject(tree) || !Array.isArray(tree.rootChildren)) return null;
  if (!isOptionalArray(metrics) || !isOptionalArray(personas) || !isOptionalArray(blocks) || !isObject(entities)) return null;
  for (const [key, entity] of Object.entries(entities)) {
    if (!isObject(entity) || entity.id !== key || typeof entity.title !== "string") return null;
    if (!Object.hasOwn(LEVEL_META, String(entity.level))) return null;
    if (!Array.isArray(entity.children) || !Array.isArray(entity.blocks)) return null;
  }

  const productLine = {
    id,
    name,
    description: typeof data.description === "string" ? data.description : "",
    status: PRODUCT_LINE_STATUSES.find((s) => s === data.status) ?? "active",
    ...(personas !== undefined ? { personas } : {}),
    ...(blocks !== undefined ? { blocks } : {}),
    tree,
    entities,
    ...(metrics !== undefined ? { metrics } : {}),
    ...(typeof data.schemaVersion === "number" ? { schemaVersion: data.schemaVersion } : {}),
    codePath: "",
    settings: structuredClone(DEFAULT_PRODUCT_LINE_SETTINGS),
  } as unknown as ProductLine;
  try {
    normalizeProductLine(migrateData({ [id]: productLine })[id]);
  } catch {
    return null;
  }
  return productLine;
}

/** Null when it is damaged, or has newer data than this app knows. */
export function parseSharedFile(content: string, id: string): ProductLine | null {
  try {
    return readNewerFile(content, id) ? null : toProductLine(JSON.parse(content), id);
  } catch {
    return null;
  }
}

/** What the list of shared product lines shows of a file with newer data than this app knows. Null for any other file. */
export function readNewerFile(content: string, id: string): Pick<ProductLine, "name" | "description" | "status"> | null {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return null;
  }
  if (!isObject(data) || !(Number(data.schemaVersion) > CURRENT_SCHEMA_VERSION)) return null;
  const { name, description, status } = data;
  return {
    name: typeof name === "string" && name.trim() ? name : `${id}.json`,
    description: typeof description === "string" ? description : "",
    status: PRODUCT_LINE_STATUSES.find((s) => s === status) ?? "active",
  };
}
