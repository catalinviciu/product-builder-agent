/**
 * Combines two versions of a product line that started from the same approved
 * one, item by item. A change by one person is kept. When both changed the same
 * thing differently, it is a clash and nothing is combined.
 *
 * No file access and no Git, so the page can use it too.
 */
import { outcomesForMetric, nearestOutcomeAncestor, placeOutcome } from "@/app/lib/metrics";
import {
  CLOSED_OUTCOME_STATUSES,
  LEVEL_META,
  type Block,
  type Entity,
  type Metric,
  type MetricDataPoint,
  type Persona,
  type ProductLine,
  type StatusHistoryEntry,
} from "@/app/lib/schemas";
import { combineStories, type RenumberedStory } from "./combine-stories";
import { combineOrder, combineSet, pick, pickFields, same } from "./three-way";

export type Combined =
  | { ok: true; productLine: ProductLine; renumbered: RenumberedStory[] }
  /** One plain sentence per clash. */
  | { ok: false; clashes: string[] };

/** The combined tree had a link to something that isn't there, so it must not be used. */
export class BrokenTreeError extends Error {}

interface Versions<T> {
  base: T;
  mine: T;
  theirs: T;
}

const FIELD_NAMES: Record<string, string> = {
  title: "title",
  description: "description",
  status: "status",
  iceScore: "ICE score",
  personaId: "persona",
  assumptionType: "assumption type",
  testType: "test type",
  level: "level",
  icon: "icon",
};

const METRIC_FIELD_NAMES: Record<string, string> = {
  name: "name",
  metricType: "type",
  status: "status",
  frequency: "frequency",
  valueFormat: "format",
  initialValue: "starting value",
  numericTarget: "target",
  legacyTargetValue: "target",
  startDate: "start date",
  endDate: "end date",
};

/**
 * Combines a list of things that each have an id. A thing one person deleted is
 * gone, unless the other changed it.
 */
function combineList<T extends { id: string }>(
  { base, mine, theirs }: Versions<T[]>,
  each: (base: T | undefined, mine: T, theirs: T) => T,
  onDeletedAndChanged: (item: T, deletedBy: "mine" | "theirs") => void,
): T[] {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((item) => [item.id, item])));
  const kept = new Map<string, T>();
  for (const id of new Set([...t.keys(), ...m.keys()])) {
    const [before, yours, other] = [b.get(id), m.get(id), t.get(id)];
    if (yours && other) kept.set(id, each(before, yours, other));
    else if (!before) kept.set(id, (yours ?? other)!);
    else if (!same(yours ?? other, before)) onDeletedAndChanged((yours ?? other)!, yours ? "theirs" : "mine");
  }
  const order = combineOrder([...b.keys()], [...m.keys()], [...t.keys()], new Set(kept.keys()));
  return order.map((id) => kept.get(id)!);
}

/** Adds the status changes only your version has, without repeating a status that is already the latest. */
function combineHistory({ base, mine, theirs }: Versions<StatusHistoryEntry[]>): StatusHistoryEntry[] {
  const isIn = (list: StatusHistoryEntry[], entry: StatusHistoryEntry) => list.some((e) => same(e, entry));
  const added = mine.filter((e) => !isIn(base, e) && !isIn(theirs, e));
  if (added.length === 0) return theirs;
  const all = [...theirs, ...added].sort((a, b) => a.date.localeCompare(b.date));
  return all.filter((entry, i) => entry.status !== all[i - 1]?.status);
}

function combineSeries(
  { base, mine, theirs }: Versions<MetricDataPoint[]>,
  clash: (date: string) => void,
): MetricDataPoint[] {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((p) => [p.date, p.value])));
  const out: MetricDataPoint[] = [];
  for (const date of new Set([...t.keys(), ...m.keys()])) {
    const value = pick({ base: b.get(date), mine: m.get(date), theirs: t.get(date) }, () => clash(date));
    if (value !== undefined) out.push({ date, value });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

/** What an edit is, apart from its place in the lists and the history kept beside it. */
function content(entity: Entity): Partial<Entity> {
  const copy: Partial<Entity> = { ...entity };
  delete copy.children;
  delete copy.statusHistory;
  return copy;
}

/** The same item without the personas that `pl` deleted. Deleting a persona clears it everywhere, which isn't an edit of the item. */
function withoutDeletedPersonas(entity: Entity, pl: ProductLine): Entity {
  const exists = (id: string) => pl.personas?.some((p) => p.id === id);
  const { personaId, secondaryPersonaIds } = entity;
  return {
    ...entity,
    personaId: personaId && exists(personaId) ? personaId : undefined,
    ...(secondaryPersonaIds ? { secondaryPersonaIds: secondaryPersonaIds.filter(exists) } : {}),
  };
}

/** Where metrics and outcomes sit. Outcomes follow their metrics, so this decides whether they need lining up again. */
function shape(pl: ProductLine): unknown {
  return {
    metrics: pl.metrics.map((m) => [m.id, m.parentMetricId ?? null]).sort(),
    outcomes: Object.values(pl.entities)
      .filter((e) => e.metricId)
      .map((e) => [e.id, e.metricId, e.parentId ?? null, CLOSED_OUTCOME_STATUSES.has(e.status)])
      .sort(),
  };
}

function siblings(pl: ProductLine, parentId: string | undefined): string[] {
  return (parentId ? pl.entities[parentId]?.children : pl.tree.rootChildren) ?? [];
}

function activeOutcomes(pl: ProductLine, metricId: string): Entity[] {
  return outcomesForMetric(pl, metricId).filter((e) => !CLOSED_OUTCOME_STATUSES.has(e.status));
}

/** Every link that points nowhere, or item that is missing from the tree or in it twice. */
export function brokenLinks(pl: ProductLine): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string, parentId: string | undefined) => {
    const entity = pl.entities[id];
    if (!entity) problems.push(`missing item ${id}`);
    else if (seen.has(id)) problems.push(`${id} is in two places`);
    else {
      seen.add(id);
      if ((entity.parentId ?? undefined) !== parentId) problems.push(`${id} names another parent`);
      for (const child of entity.children) visit(child, id);
    }
  };
  for (const id of pl.tree.rootChildren) visit(id, undefined);

  const metrics = new Map((pl.metrics ?? []).map((m) => [m.id, m]));
  const personas = new Set((pl.personas ?? []).map((p) => p.id));
  for (const entity of Object.values(pl.entities)) {
    if (!seen.has(entity.id)) problems.push(`${entity.id} can't be reached`);
    if (entity.metricId && !metrics.has(entity.metricId)) problems.push(`${entity.id} has no metric`);
    for (const id of [entity.personaId, ...(entity.secondaryPersonaIds ?? [])]) {
      if (id && !personas.has(id)) problems.push(`${entity.id} has no persona ${id}`);
    }
  }
  for (const metric of metrics.values()) {
    if (metric.parentMetricId && !metrics.has(metric.parentMetricId)) problems.push(`${metric.id} has no parent metric`);
    if (loopOf(metrics, metric.id)) problems.push(`${metric.id} is under itself`);
  }
  return problems;
}

/** The metrics in the loop this metric is part of, or null. */
function loopOf(metrics: Map<string, Metric>, id: string): string[] | null {
  const path = [id];
  for (let up = metrics.get(id)?.parentMetricId; up && !path.includes(up); up = metrics.get(up)?.parentMetricId) {
    path.push(up);
  }
  return metrics.get(path[path.length - 1])?.parentMetricId === id ? path : null;
}

export function combine(base: ProductLine, mine: ProductLine, theirs: ProductLine): Combined {
  const versions = { base, mine, theirs };
  const clashes = new Set<string>();
  const add = (text: string) => void clashes.add(text);
  const bothChanged = (what: string) => add(`You and someone else changed ${what}.`);
  const [deletedByYou, deletedByOther] = [["You", "someone else"], ["Someone else", "you"]];
  const from = <T>(read: (pl: ProductLine) => T): Versions<T> => ({ base: read(base), mine: read(mine), theirs: read(theirs) });

  const blocks = (lists: Versions<Block[]>, where: string) =>
    combineList<Block>(
      lists,
      (b, m, t) => pickFields<Block>({ base: b, mine: m, theirs: t }, [], () => bothChanged(`${blockName(m)} ${where}`)),
      (block, by) => {
        const [who, other] = by === "mine" ? deletedByYou : deletedByOther;
        add(`${who} deleted ${blockName(block)} ${where}, and ${other} changed it.`);
      },
    );

  // ── Product line ──
  const plFields = ["id", "personas", "blocks", "tree", "entities", "metrics", "settings", "codePath", "schemaVersion"];
  const line = pickFields(versions, plFields, (field) => bothChanged(`the ${FIELD_NAMES[field] ?? field} of the product line`));
  const tree = pickFields(from((pl) => pl.tree), ["rootChildren"], (field) =>
    bothChanged(`the ${field === "title" ? "name" : FIELD_NAMES[field] ?? field} of the product line`)
  );
  const personas = combineList<Persona>(
    from((pl) => pl.personas ?? []),
    (b, m, t) => pickFields({ base: b, mine: m, theirs: t }, [], () => bothChanged(`the persona "${m.name}"`)),
    (persona, by) => {
      const [who, other] = by === "mine" ? deletedByYou : deletedByOther;
      add(`${who} deleted the persona "${persona.name}", and ${other} changed it.`);
    },
  );

  // ── Metrics ──
  const metrics = combineList<Metric>(
    from((pl) => pl.metrics ?? []),
    (b, m, t) => {
      const fields = pickFields({ base: b, mine: m, theirs: t }, ["dataSeries"], (field) =>
        field === "parentMetricId"
          ? add(`You and someone else moved the metric "${m.name}" to different places.`)
          : bothChanged(`the ${METRIC_FIELD_NAMES[field] ?? "details"} of the metric "${m.name}"`)
      );
      const series = { base: b?.dataSeries ?? [], mine: m.dataSeries, theirs: t.dataSeries };
      return {
        ...fields,
        dataSeries: combineSeries(series, (date) =>
          add(`You and someone else recorded different values for the metric "${m.name}" on ${date}.`)
        ),
      };
    },
    (metric, by) => {
      const [who, other] = by === "mine" ? deletedByYou : deletedByOther;
      add(`${who} deleted the metric "${metric.name}", and ${other} changed it.`);
    },
  );

  // ── Items ──
  const entities: Record<string, Entity> = {};
  const renumbered: RenumberedStory[] = [];
  for (const id of new Set([...Object.keys(theirs.entities), ...Object.keys(mine.entities)])) {
    const [b, m, t] = [base.entities[id], mine.entities[id], theirs.entities[id]];
    if (!m || !t) {
      const left = m ?? t;
      if (!b) entities[id] = structuredClone(left);
      else if (!same(content(left), content(withoutDeletedPersonas(b, m ? mine : theirs)))) {
        const [who, other] = m ? deletedByOther : deletedByYou;
        const did = (left.parentId ?? null) !== (b.parentId ?? null) ? "moved" : "changed";
        add(`${who} deleted "${left.title}", and ${other} ${did} it.`);
      }
      continue;
    }
    const name = `"${m.title}"`;
    const special = ["children", "blocks", "statusHistory", "stories", "backbone", "secondaryPersonaIds"];
    const entity = structuredClone(pickFields({ base: b, mine: m, theirs: t }, special, (field) => {
      if (field === "metricId") add(`You and someone else attached ${name} to different metrics.`);
      // Outcomes follow their metrics, where a clashing move is already reported
      else if (field !== "parentId") bothChanged(`the ${FIELD_NAMES[field] ?? "details"} of ${name}`);
      else if (!m.metricId && !t.metricId) add(`You and someone else moved ${name} to different places.`);
    }));
    entity.children = [];
    entity.blocks = structuredClone(blocks({ base: b?.blocks ?? [], mine: m.blocks, theirs: t.blocks }, `in ${name}`));
    if (m.statusHistory || t.statusHistory) {
      entity.statusHistory = structuredClone(combineHistory({
        base: b?.statusHistory ?? [], mine: m.statusHistory ?? [], theirs: t.statusHistory ?? [],
      }));
    }
    if (m.secondaryPersonaIds || t.secondaryPersonaIds) {
      entity.secondaryPersonaIds = combineSet(b?.secondaryPersonaIds ?? [], m.secondaryPersonaIds ?? [], t.secondaryPersonaIds ?? []);
    }
    const before = b ?? { ...t, stories: [], backbone: [] };
    renumbered.push(...combineStories({ base: before, mine: m, theirs: t }, entity, add));
    entities[id] = entity;
  }

  const productLine: ProductLine = {
    ...structuredClone(line),
    id: mine.id,
    schemaVersion: theirs.schemaVersion,
    personas: structuredClone(personas),
    blocks: structuredClone(blocks(from((pl) => pl.blocks ?? []), "of the product line")),
    tree: { ...tree, rootChildren: [] },
    entities,
    metrics: structuredClone(metrics),
    settings: structuredClone(mine.settings),
    codePath: mine.codePath,
  };

  rebuildLists(versions, productLine);
  findLinkClashes(versions, productLine, add);
  if (clashes.size > 0) return { ok: false, clashes: [...clashes] };

  // One person's own moves already line up. Two people's may not.
  const start = shape(base);
  if (!same(shape(mine), start) && !same(shape(theirs), start)) {
    lineUpOutcomes(versions, productLine, add);
    findLevelClashes(versions, productLine, add);
    if (clashes.size > 0) return { ok: false, clashes: [...clashes] };
  }

  const known = new Set([...brokenLinks(mine), ...brokenLinks(theirs)]);
  const broken = brokenLinks(productLine).filter((problem) => !known.has(problem));
  if (broken.length > 0) throw new BrokenTreeError(broken.join("; "));
  return { ok: true, productLine, renumbered };
}

function blockName(block: Block): string {
  if (block.type === "accordion") return `the "${block.label}" text`;
  return block.type === "quote" ? "a quote" : "the pills";
}

/** Fills the children lists from each item's parent, so nothing is listed twice or left out. */
function rebuildLists({ base, mine, theirs }: Versions<ProductLine>, into: ProductLine): void {
  const order = (parentId: string | undefined) => {
    const lists = [base, mine, theirs].map((pl) => siblings(pl, parentId));
    const members = lists.flat().filter((id) => into.entities[id] && (into.entities[id].parentId ?? undefined) === parentId);
    return combineOrder(lists[0], lists[1], lists[2], new Set(members));
  };
  into.tree.rootChildren = order(undefined);
  for (const entity of Object.values(into.entities)) entity.children = order(entity.id);
}

/** Changes that are fine one by one, but don't fit together. */
function findLinkClashes({ base, mine, theirs }: Versions<ProductLine>, pl: ProductLine, add: (text: string) => void): void {
  const metrics = new Map(pl.metrics.map((m) => [m.id, m]));
  const personas = new Set((pl.personas ?? []).map((p) => p.id));
  const metricIn = (line: ProductLine, id: string) => line.metrics.find((m) => m.id === id);
  const personaIn = (line: ProductLine, id: string) => line.personas?.find((p) => p.id === id);
  const people = (goneFromMine: boolean) => (goneFromMine ? ["You", "someone else"] : ["Someone else", "you"]);

  for (const entity of Object.values(pl.entities)) {
    const { parentId, metricId, title } = entity;
    if (parentId && !pl.entities[parentId] && base.entities[parentId]) {
      const [who, other] = people(!mine.entities[parentId]);
      const did = base.entities[entity.id] ? "moved" : "added";
      add(`${who} deleted "${base.entities[parentId].title}", and ${other} ${did} "${title}" under it.`);
    }
    const metric = metricId && !metrics.has(metricId) ? metricIn(base, metricId) : undefined;
    if (metric) {
      const [who, other] = people(!metricIn(mine, metric.id));
      add(`${who} deleted the metric "${metric.name}", and ${other} attached "${title}" to it.`);
    }
    for (const id of [entity.personaId, ...(entity.secondaryPersonaIds ?? [])]) {
      const persona = id && !personas.has(id) ? personaIn(base, id) : undefined;
      if (!persona) continue;
      const [who, other] = people(!personaIn(mine, persona.id));
      add(`${who} deleted the persona "${persona.name}", and ${other} linked "${title}" to it.`);
    }
  }

  const inLoop = new Set<string>();
  for (const metric of pl.metrics) {
    const { parentMetricId } = metric;
    const gone = parentMetricId && !metrics.has(parentMetricId) ? metricIn(base, parentMetricId) : undefined;
    if (gone) {
      const [who, other] = people(!metricIn(mine, gone.id));
      const did = metricIn(base, metric.id) ? "moved" : "added";
      add(`${who} deleted the metric "${gone.name}", and ${other} ${did} "${metric.name}" under it.`);
    }
    const loop = inLoop.has(metric.id) ? null : loopOf(metrics, metric.id);
    if (loop && !loopOf(new Map(theirs.metrics.map((m) => [m.id, m])), metric.id)) {
      loop.forEach((id) => inLoop.add(id));
      const names = loop.map((id) => `"${metrics.get(id)!.name}"`);
      add(`You and someone else moved metrics in a way that puts them under each other: ${names.join(" and ")}.`);
    }

    const active = activeOutcomes(pl, metric.id);
    const already = Math.max(1, activeOutcomes(mine, metric.id).length, activeOutcomes(theirs, metric.id).length);
    if (active.length > already) {
      add(`You and someone else each put an outcome on the metric "${metric.name}": ${active.map((e) => `"${e.title}"`).join(" and ")}.`);
    }
  }
}

/**
 * Puts each outcome under the outcome its metric now belongs to. When a version
 * already has the same outcome above it, its place there is kept: an outcome
 * can also sit under a Business Outcome without a metric, which metrics don't show.
 */
function lineUpOutcomes({ base, mine, theirs }: Versions<ProductLine>, pl: ProductLine, add: (text: string) => void): void {
  for (const entity of Object.values(pl.entities)) {
    if (!entity.metricId) continue;
    const above = nearestOutcomeAncestor(pl, entity.metricId)?.id;
    const placeIn = (line: ProductLine) => line.entities[entity.id]?.parentId ?? undefined;
    const isSettledIn = (line: ProductLine) => {
      const metricId = line.entities[entity.id]?.metricId;
      if (!metricId) return false;
      const before = nearestOutcomeAncestor(line, metricId);
      if (before?.id === above) return true;
      // Taking the metric off an outcome leaves what is under it in place
      return !!before && !!pl.entities[before.id] && !pl.entities[before.id].metricId
        && nearestOutcomeAncestor(pl, before.metricId!)?.id === above;
    };
    const settled = [mine, theirs].filter(isSettledIn);
    if (settled.length === 2) {
      // Both places fit the metrics, so the item's own place was already combined
      pick({ base: placeIn(base), mine: placeIn(mine), theirs: placeIn(theirs) }, () => {
        if (above) placeOutcome(pl, entity, above);
        else add(`You and someone else moved "${entity.title}" to different places.`);
      });
    } else {
      placeOutcome(pl, entity, settled.length === 1 ? placeIn(settled[0]) : above);
    }
  }
}

/** A Business Outcome can't sit under another outcome. */
function findLevelClashes({ mine, theirs }: Versions<ProductLine>, pl: ProductLine, add: (text: string) => void): void {
  const isUnder = (line: ProductLine, entity: Entity) => {
    const above = line.entities[entity.id]?.metricId ? nearestOutcomeAncestor(line, entity.metricId!) : undefined;
    return above?.level === "product_outcome";
  };
  for (const entity of Object.values(pl.entities)) {
    if (entity.level !== "business_outcome" || !entity.metricId) continue;
    if (!isUnder(pl, entity) || isUnder(mine, entity) || isUnder(theirs, entity)) continue;
    add(`Your changes and someone else's would put the ${LEVEL_META[entity.level].label} "${entity.title}" under a ${LEVEL_META.product_outcome.label}.`);
  }
}
