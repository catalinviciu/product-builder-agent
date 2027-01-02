/**
 * The checks that need no judgement, from the output schema of the define product line skill
 * (ProductSkills/new-product-line-setup/SKILL.md). When that schema changes on purpose, change it
 * here too. It's a separate copy, so that a change nobody meant to make shows up as a failure.
 */

export const LEVELS = {
  business_outcome: {
    name: "Business outcome", prefix: "BO", hasMetric: true, metricType: "business",
    parents: ["business_outcome"], parentIsOptional: true,
    mandatory: ["Strategic Alignment"],
    optional: ["Why Now", "Risk of Inaction", "Assumptions to Test", "User's Goal", "Job They Hire the Product For", "How People Do It Today", "Where We Stopped"],
  },
  product_outcome: {
    name: "Product outcome", prefix: "PO", hasMetric: true, metricType: "product",
    parents: ["business_outcome", "product_outcome"],
    mandatory: ["User's Goal", "Job They Hire the Product For", "How People Do It Today", "Strategic Alignment", "Guardrail"],
    optional: ["Assumptions to Test", "Constraints", "Trade-offs"],
  },
  opportunity: {
    name: "Opportunity", prefix: "OP",
    parents: ["product_outcome"],
    mandatory: ["Trigger", "Current Workaround", "Competition View", "Desired end state", "Customer Evidence"],
    optional: ["Key Metric", "Input Metrics"],
  },
};

const LIMITS = { title: 120, description: 800, label: 40, content: 3000 };
const FREQUENCIES = ["daily", "weekly", "monthly", "quarterly"];
const FORMATS = ["number", "currency_usd", "currency_eur", "currency_gbp", "percentage"];
const DIRECTIONS = ["increase revenue", "protect revenue", "reduce costs"];
const STRATEGIES = ["market penetration", "product development", "market development", "diversification"];
/** What's kept on the business outcome until there's a product outcome to put it on. */
const MOVES_TO_PRODUCT_OUTCOME = ["User's Goal", "Job They Hire the Product For", "How People Do It Today"];

/** The app fills new items with a question in italics. That counts as empty. */
const filled = (text) => typeof text === "string" && text.trim() !== "" && !/^\*[^*]+\?\*$/.test(text.trim());
const plain = (text) => String(text ?? "").replace(/[*_]/g, "");
const list = (names) => names.map((n) => `"${n}"`).join(", ");

const pass = { result: "pass", detail: "" };
const fail = (detail) => ({ result: "fail", detail });
const unknown = (detail) => ({ result: "unknown", detail });
/** Passes when nothing is wrong. */
const none = (problems) => (problems.length ? fail(problems.join("\n")) : pass);

const textFields = (item) => none([
  !filled(item.title) && "The title is empty.",
  !filled(item.description) && "The description is empty.",
].filter(Boolean));

function parent(item, data) {
  const { parents, parentIsOptional } = LEVELS[item.level];
  if (!item.parentId) {
    if (parentIsOptional) return pass;
    return data.isWhole ? fail("It has no parent.") : unknown("The export doesn't say what it sits under.");
  }
  const above = data.parentOf(item);
  if (!above) return data.isWhole ? fail("Its parent isn't in the product line.") : unknown("The item above it isn't in the export.");
  return parents.includes(above.level) ? pass : fail(`It sits under a ${above.level.replace("_", " ")}: "${above.title}".`);
}

function metric(item, data) {
  if (!item.metricId) return fail("It has no metric.");
  const m = data.metricOf(item);
  if (!m) return data.isWhole ? fail("Its metric isn't in the product line.") : unknown("Its metric isn't in the export.");
  const { metricType } = LEVELS[item.level];
  return none([
    (!filled(m.name) || /^key metric$/i.test(m.name.trim())) && "The metric has no name of its own.",
    m.metricType !== metricType && `The metric type is ${m.metricType ?? "empty"}. It should be ${metricType}.`,
    !FREQUENCIES.includes(m.frequency) && "The metric has no frequency.",
    !FORMATS.includes(m.valueFormat) && "The metric has no value format.",
  ].filter(Boolean));
}

function mandatoryBlocks(item, data) {
  const missing = LEVELS[item.level].mandatory.filter((label) => !filled(data.block(item, label)?.content));
  // Today's map can wait until somebody works on the outcome, as long as another outcome has one
  const today = "How People Do It Today";
  if (missing.includes(today) && data.items.some((e) => e !== item && e.level === "product_outcome" && filled(data.block(e, today)?.content))) {
    missing.splice(missing.indexOf(today), 1);
  }
  return missing.length ? fail(`Missing or empty: ${list(missing)}.`) : pass;
}

function blockNames(item) {
  const { mandatory, optional } = LEVELS[item.level];
  const known = [...mandatory, ...optional];
  const labels = (item.blocks ?? []).map((b) => b.label ?? `(${b.type} block)`);
  const wrong = labels.filter((l) => !known.includes(l));
  const twice = [...new Set(labels.filter((l, i) => labels.indexOf(l) !== i))];
  return none([wrong.length && `Not in the schema: ${list(wrong)}.`, twice.length && `There twice: ${list(twice)}.`].filter(Boolean));
}

function limits(item) {
  const over = (name, text, max) => String(text ?? "").length > max && `${name} has ${text.length} characters. The limit is ${max}.`;
  return none([
    over("The title", item.title, LIMITS.title),
    over("The description", item.description, LIMITS.description),
    ...(item.blocks ?? []).flatMap((b) => [over(`The label "${b.label}"`, b.label, LIMITS.label), over(`"${b.label}"`, b.content, LIMITS.content)]),
  ].filter(Boolean));
}

/** An opportunity has no such block. Its assumptions go on the product outcome. */
function nextSteps(item, data) {
  const block = data.block(item, "Assumptions to Test");
  const others = [item.description, ...(item.blocks ?? []).filter((b) => b !== block).map((b) => b.content)].map(plain);
  const marked = others.some((t) => /\bassumption:|\(assumed\)/i.test(t));
  if (!filled(block?.content)) return marked ? fail(`Something is marked as an assumption, and there's no "Assumptions to Test" block.`) : pass;
  const text = plain(block.content);
  const assumed = text.match(/we assume:/gi)?.length ?? 0;
  const steps = text.match(/next step:/gi)?.length ?? 0;
  const holds = text.match(/it holds if:/gi)?.length ?? 0;
  if (!assumed) return fail(`"Assumptions to Test" has no "We assume:" line.`);
  return none([
    steps < assumed && `${assumed - steps} of ${assumed} assumptions have no "Next step:".`,
    holds < assumed && `${assumed - holds} of ${assumed} assumptions have no "It holds if:".`,
  ].filter(Boolean));
}

function direction(item, data) {
  const text = plain(data.block(item, "Strategic Alignment")?.content);
  const named = text.match(/^\s*direction:\s*(.+)$/im)?.[1].toLowerCase();
  if (!named) return fail(`"Strategic Alignment" has no "Direction:" line.`);
  const found = DIRECTIONS.filter((d) => named.includes(d));
  if (found.length !== 1) return fail(`The direction is "${named.trim()}". It should be one of: ${DIRECTIONS.join(", ")}.`);
  const strategy = text.match(/^\s*growth strategy:\s*(.+)$/im)?.[1].toLowerCase();
  if (found[0] === "increase revenue") {
    return STRATEGIES.some((s) => strategy?.includes(s)) ? pass : fail(`It's to increase revenue, and "Growth strategy:" doesn't name one of: ${STRATEGIES.join(", ")}.`);
  }
  return strategy ? fail("It has a growth strategy, which is only for increasing revenue.") : pass;
}

function movedOn(item, data) {
  const left = MOVES_TO_PRODUCT_OUTCOME.filter((l) => data.block(item, l));
  if (!left.length) return pass;
  const hasOutcome = data.items.some((e) => e.level === "product_outcome" && e.parentId === item.id);
  if (hasOutcome) return fail(`Still on the business outcome, although there's a product outcome: ${list(left)}.`);
  return data.isWhole || data.block(item, "Where We Stopped") ? pass : unknown("The product outcomes aren't in the export.");
}

function hasProductOutcome(item, data) {
  const below = (e) => data.ancestorsOf(e).includes(item);
  if (data.items.some((e) => e.level === "product_outcome" && below(e))) return pass;
  if (data.block(item, "Where We Stopped")) return pass;
  return data.isWhole ? fail(`There's no product outcome under it, and no "Where We Stopped" block that says why.`) : unknown("The product outcomes aren't in the export.");
}

function job(item, data) {
  const text = plain(data.block(item, "Job They Hire the Product For")?.content);
  if (!filled(text)) return unknown("There's no job to check.");
  return /\bwhen\b[\s\S]+\bwant(s)?\b[\s\S]+\bso\b/i.test(text) ? pass : fail(`It isn't written as "When..., I want to..., so I can...".`);
}

/** Each goal has one job and one product outcome. The judge finds goals that are the same in other words. */
function oneGoalOneJob(item, data) {
  const text = (e, label) => plain(data.block(e, label)?.content).trim();
  const goal = text(item, "User's Goal").toLowerCase();
  const jobs = text(item, "Job They Hire the Product For").split("\n").filter((l) => /\bwhen\b.+\bwant/i.test(l));
  if (!goal && !jobs.length) return unknown("There's no goal or job to check.");
  const same = data.items.filter((e) => e !== item && e.level === "product_outcome" && !["done", "archived", "dropped"].includes(e.status) && goal && text(e, "User's Goal").toLowerCase() === goal);
  return none([
    jobs.length > 1 && `It has ${jobs.length} jobs.`,
    same.length && `The same goal is on ${list(same.map((e) => e.title))}.`,
  ].filter(Boolean));
}

function guardrailBlock(item, data) {
  const text = plain(data.block(item, "Guardrail")?.content);
  if (!filled(text)) return unknown("There's no Guardrail block to check.");
  const missing = ["Metric:", "Protects:", "Limit:", "If we cross it:"].filter((part) => !text.toLowerCase().includes(part.toLowerCase()));
  return missing.length ? fail(`Missing in the block: ${list(missing)}.`) : pass;
}

function guardrailMetric(item, data) {
  const m = data.metricOf(item);
  if (!m) return unknown(item.metricId && !data.isWhole ? "Its metrics aren't in the export." : "The outcome has no metric.");
  const found = data.metrics.filter((g) => g.parentMetricId === m.id && /^guardrail:/i.test(g.name));
  if (!found.length) return data.isWhole ? fail(`There's no metric called "Guardrail: ..." directly under the outcome's metric.`) : unknown("The metrics under it may not be in the export.");
  return none([
    found.length > 2 && `There are ${found.length} guardrails. Two is the most.`,
    ...found.filter((g) => g.numericTarget !== undefined).map((g) => `"${g.name}" has a target. Its limit belongs in the Guardrail block.`),
  ].filter(Boolean));
}

function inputMetrics(item, data) {
  const m = data.metricOf(item);
  if (!m) return unknown(item.metricId && !data.isWhole ? "Its metrics aren't in the export." : "The outcome has no metric.");
  const inputs = data.metricsUnder(m).filter((i) => !/^guardrail:/i.test(i.name));
  const wrong = inputs.filter((i) => i.numericTarget !== undefined);
  if (wrong.length) return fail(`These have a target, which belongs to an outcome: ${list(wrong.map((i) => i.name))}.`);
  return inputs.length || data.isWhole ? pass : unknown("The metrics under it may not be in the export.");
}

function keyMetric(item, data) {
  const text = plain(data.block(item, "Key Metric")?.content);
  if (!filled(text)) return pass; // It's optional
  const line = text.match(/^\s*key metric:\s*(.+)$/im)?.[1];
  if (!line) return fail(`The block has no "Key metric:" line.`);
  if (data.metrics.some((m) => line.includes(plain(m.name)))) return pass;
  if (/\b(not|isn't|isn’t)\b[^.\n]{0,40}\b(saved|in the (metric )?tree|yet)\b/i.test(text)) return pass;
  return data.isWhole ? fail(`No metric has the name "${line.trim()}", and the block doesn't say that it isn't saved.`) : unknown("The metrics aren't in the export.");
}

const EVERY_LEVEL = [
  ["Title and description are filled in", textFields],
  ["It sits under the right parent", parent],
  ["The mandatory blocks are filled in", mandatoryBlocks],
  ["The block names are the ones in the schema", blockNames],
  ["Everything is within the length limits", limits],
];
const CHECKS = {
  business_outcome: [
    ...EVERY_LEVEL,
    ["The metric is set up", metric],
    ["The direction is named, with a growth strategy when it's to increase revenue", direction],
    ["Each assumption has a next step and says when it holds", nextSteps],
    ["There's a product outcome, or a note on where the work stopped", hasProductOutcome],
    ["The goal, the job and today's map have moved to the product outcome", movedOn],
  ],
  product_outcome: [
    ...EVERY_LEVEL,
    ["The metric is set up", metric],
    ["The job has a situation, what they want and what it gets them", job],
    ["The guardrail has a metric, what it protects, a limit and what happens when it's crossed", guardrailBlock],
    ["The guardrail is in the metric tree, without a target", guardrailMetric],
    ["Input metrics have no target", inputMetrics],
    ["Each assumption has a next step and says when it holds", nextSteps],
    ["It has one goal and one job, and no other outcome has the same goal", oneGoalOneJob],
  ],
  opportunity: [
    ...EVERY_LEVEL,
    ["The key metric is in the metric tree, or the block says it isn't saved", keyMetric],
  ],
};

export function schemaChecks(item, data) {
  const { prefix } = LEVELS[item.level];
  return CHECKS[item.level].map(([text, check], index) => ({ check: `${prefix}-S${index + 1}`, text, ...check(item, data) }));
}
