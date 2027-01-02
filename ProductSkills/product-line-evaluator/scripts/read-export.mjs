/** Reads a product line, or a single outcome or opportunity, from the JSON that Product Agent uses. */

const ENTITY_LEVELS = new Set(["business_outcome", "product_outcome", "opportunity", "solution", "assumption", "test"]);
const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const isProductLine = (x) => isObject(x) && isObject(x.entities) && isObject(x.tree);
const isEntity = (x) => isObject(x) && ENTITY_LEVELS.has(x.level) && typeof x.title === "string";
const isMetric = (x) => isObject(x) && typeof x.id === "string" && typeof x.name === "string" && ("frequency" in x || "metricType" in x);

/** Product lines anywhere near the top: the file itself, the app's own data, or one inside a wrapper. */
function findProductLines(json) {
  if (isProductLine(json)) return [json];
  if (!isObject(json) && !Array.isArray(json)) return [];
  return Object.values(json).flatMap((x) => (isProductLine(x) ? [x] : isObject(x) ? Object.values(x).filter(isProductLine) : []));
}

/** Every item and metric in the file, wherever it sits. Items can be nested in `children`. */
function collect(json) {
  const items = new Map();
  const metrics = new Map();
  let personas = [];
  (function walk(x, parentId) {
    if (Array.isArray(x)) return x.forEach((y) => walk(y, parentId));
    if (!isObject(x)) return;
    if (isEntity(x)) {
      const id = x.id ?? `item-${items.size + 1}`;
      items.set(id, { ...x, id, parentId: x.parentId ?? parentId });
      parentId = id;
    } else if (isMetric(x)) {
      metrics.set(x.id, x);
    }
    if (Array.isArray(x.personas)) personas = x.personas.filter(isObject);
    Object.values(x).forEach((y) => walk(y, parentId));
  })(json);
  return { items: [...items.values()], metrics: [...metrics.values()], personas };
}

export function readExport(json, wantedLine) {
  let lines = findProductLines(json);
  if (wantedLine) {
    const wanted = wantedLine.toLowerCase();
    const exact = lines.filter((l) => l.id === wantedLine || l.name?.toLowerCase() === wanted);
    lines = exact.length ? exact : lines.filter((l) => l.name?.toLowerCase().includes(wanted));
    if (!lines.length) throw new Error(`No product line called "${wantedLine}" in this file.`);
  }
  if (lines.length > 1) {
    throw new Error(`This file has several product lines. Choose one with --line:\n${lines.map((l) => `- ${l.name} (${l.id})`).join("\n")}`);
  }
  const [productLine] = lines;
  const { items, metrics, personas } = collect(productLine ?? json);
  if (!items.length) throw new Error("There's no outcome or opportunity in this file.");

  const byId = new Map(items.map((e) => [e.id, e]));
  const metricById = new Map(metrics.map((m) => [m.id, m]));
  const attached = new Set(items.map((e) => e.metricId).filter(Boolean));

  const data = {
    /** False for a single outcome or opportunity. Then something missing may just not be in the file. */
    isWhole: Boolean(productLine),
    productLine, items, metrics, personas,
    parentOf: (item) => byId.get(item.parentId),
    ancestorsOf(item) {
      const above = [];
      for (let e = byId.get(item.parentId); e && e !== item && !above.includes(e); e = byId.get(e.parentId)) above.push(e);
      return above;
    },
    metricOf: (item) => metricById.get(item.metricId),
    /** The metrics below one, stopping at the ones that have an outcome of their own. */
    metricsUnder(metric) {
      const under = [];
      const add = (id) => metrics.filter((m) => m.parentMetricId === id && !attached.has(m.id) && !under.includes(m)).forEach((m) => {
        under.push(m);
        add(m.id);
      });
      add(metric.id);
      return under;
    },
    block: (item, label) => (item.blocks ?? []).find((b) => b.label?.trim().toLowerCase() === label.toLowerCase()),
    /** "Same goal and job as <title>" in the description. Gives the words, so callers can see what's shared. */
    sharesWithAnother: (item) => String(item.description ?? "").match(/\bsame\b[^.\n]*?\b(goal|job)\b[^.\n]*?\bas\b/i)?.[0].toLowerCase(),
    hasGuardrail(item) {
      const metric = data.metricOf(item);
      return Boolean(data.block(item, "Guardrail")?.content?.trim())
        || Boolean(metric && data.metricsUnder(metric).some((m) => /^guardrail:/i.test(m.name)));
    },
  };
  return data;
}
