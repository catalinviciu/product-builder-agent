/**
 * Brings what someone else wrote to the store file together with the edits on
 * this page: a coding agent, or the app in another tab. No file access, so the
 * page can use it.
 */
import { activeOutcomeForMetric, getMetric, outcomeForMetric, outcomesForMetric, syncOutcomeParentage } from "./metrics";
import { CLOSED_OUTCOME_STATUSES, type Entity, type ProductLine } from "./schemas";
import type { Clash, ListedClash } from "./sharing/clashes";
import { combine } from "./sharing/combine";
import type { RenumberedStory } from "./sharing/combine-stories";
import { pickFields, same } from "./sharing/three-way";

type Lines = Record<string, ProductLine>;

export interface CaughtUp {
  productLines: Lines;
  /** New stories of this page that got another number. */
  renumbered: RenumberedStory[];
  /** Names of the product lines where both changed the same thing, and this page's version was kept. */
  kept: string[];
}

/**
 * `base` is the file as this page last saw it, `mine` what the page shows, and
 * `file` what is in the file now. Lines in `skip` stay as they are on the page:
 * a pull changed those, and a pull has its own way in.
 */
export function catchUp(base: Lines, mine: Lines, file: Lines, skip: ReadonlySet<string> = new Set()): CaughtUp {
  const out: CaughtUp = { productLines: {}, renumbered: [], kept: [] };
  for (const id of new Set([...Object.keys(file), ...Object.keys(mine)])) {
    const [before, here, there] = [base[id], mine[id], file[id]];
    const put = (pl: ProductLine) => { out.productLines[id] = pl; };
    if (skip.has(id)) {
      if (here) put(here);
    } else if (!here || !there) {
      // Added on one side, or deleted on the other. A changed one isn't deleted from under the page.
      const left = here ?? there;
      if (!before || (here && here !== before)) put(left);
    } else if (here === before || same(here, there)) {
      put(there);
    } else if (!before || same(before, there)) {
      put(here);
    } else {
      put(combineOne(before, here, there, out));
    }
  }
  return out;
}

/**
 * Two changes that are fine one by one can be impossible together: an outcome
 * from each side on one metric, metrics moved under each other, or a Business
 * Outcome that ends up under a Product Outcome. The page's change stays, and the
 * other one gives way in just that place. An outcome that gives way stays in the
 * tree without the metric.
 */
function giveWay(clashes: Clash[], here: ProductLine, there: ProductLine): ProductLine {
  const misfits = clashes.filter((clash) => clash.needsChange && clash.place.id);
  if (misfits.length === 0) return there;
  const out = structuredClone(there);
  for (const { place } of misfits) {
    if (place.field === "loop" || place.field === "level") placeMetricsAs(here, out);
    if (place.kind !== "metric" || place.field !== "outcomes") continue;
    const id = place.id!;
    const working = activeOutcomeForMetric(here, id);
    for (const outcome of outcomesForMetric(out, id)) {
      if (outcome.id === working?.id || CLOSED_OUTCOME_STATUSES.has(outcome.status)) continue;
      const onPage = here.entities[outcome.id];
      if (onPage?.metricId === id) Object.assign(outcome, { status: onPage.status, statusHistory: onPage.statusHistory });
      else outcome.metricId = undefined;
    }
    syncOutcomeParentage(out, id);
  }
  return out;
}

/**
 * Puts every metric where the page has it. Putting back only some of them can
 * close another circle, and then the Metric Tree has nothing to draw.
 */
function placeMetricsAs(here: ProductLine, out: ProductLine): void {
  for (const metric of out.metrics) {
    const onPage = getMetric(here, metric.id);
    if (onPage) metric.parentMetricId = onPage.parentMetricId;
  }
  let misfit = misplacedOutcome(here, out);
  while (misfit) {
    misfit.metricId = undefined;
    misfit = misplacedOutcome(here, out);
  }
  for (const metric of out.metrics) syncOutcomeParentage(out, metric.id);
}

/**
 * An outcome of the other side that puts a Business Outcome under a Product
 * Outcome, now that the metrics are back. On the page itself they all fit.
 */
function misplacedOutcome(here: ProductLine, out: ProductLine): Entity | undefined {
  for (const id of Object.keys({ ...here.entities, ...out.entities })) {
    const onPage = here.entities[id]?.metricId;
    const metricId = onPage ?? out.entities[id]?.metricId;
    if (!metricId || (here.entities[id] ?? out.entities[id]).level !== "business_outcome") continue;
    const above = outcomeAbove(here, out, metricId);
    if (above?.level !== "product_outcome") continue;
    const misfit = out.entities[onPage ? above.id : id];
    if (misfit?.metricId) return misfit;
  }
  return undefined;
}

/** The nearest outcome over a metric once both sides are together. */
function outcomeAbove(here: ProductLine, out: ProductLine, metricId: string): Entity | undefined {
  const seen = new Set<string>();
  let id: string | undefined = metricId;
  while (id && !seen.has(id)) {
    seen.add(id);
    id = (getMetric(here, id) ?? getMetric(out, id))?.parentMetricId;
    const outcome = id && (outcomeForMetric(here, id) ?? outcomeForMetric(out, id));
    if (outcome) return outcome;
  }
  return undefined;
}

function combineOne(before: ProductLine, here: ProductLine, there: ProductLine, out: CaughtUp): ProductLine {
  try {
    let result = combine(before, here, there);
    if (!result.ok) out.kept.push(here.name);
    // Settling one clash can bring up another, so this takes a few rounds
    const listed = new Map<string, Pick<ListedClash, "mineHash">>();
    let theirs = there;
    for (let round = 0; !result.ok && round < 5; round++) {
      // Counting every clash as seen keeps this page's version of just those things
      for (const clash of result.clashes) listed.set(clash.key, { mineHash: undefined });
      theirs = giveWay(result.clashes, here, theirs);
      result = combine(before, here, theirs, { listed, theirs });
    }
    if (result.ok) {
      out.renumbered.push(...result.renumbered);
      // Sharing leaves these out, because they belong to one computer. Here both sides are on it.
      const settings = pickFields({ base: before.settings, mine: here.settings, theirs: there.settings }, [], () => {});
      const codePath = here.codePath === before.codePath ? there.codePath : here.codePath;
      return { ...result.productLine, settings, codePath };
    }
  } catch (err) {
    console.warn("[ProductAgent] Failed to combine with the file:", err);
    out.kept.push(here.name);
  }
  return here;
}
