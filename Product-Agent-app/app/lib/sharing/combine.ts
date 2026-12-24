/**
 * Combines two versions of a product line that started from the same approved
 * one, item by item. A change by one person is kept. When both changed the same
 * thing differently, it is a clash. Nothing is combined then, unless every clash
 * was listed for the person before: what is left of those keeps their version.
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
import { clashKey, type AddClash, type Clash, type Returned } from "./clashes";
import { combineStories, type RenumberedStory } from "./combine-stories";
import { combineOrder, combineSet, pick, pickFields, same } from "./three-way";

export type Combined =
  | {
      ok: true;
      productLine: ProductLine;
      renumbered: RenumberedStory[];
      /** Listed clashes that kept your version. */
      settled: Clash[];
      /** What one person deleted and is still there, because the other changed it or needs it. */
      returned: Returned[];
    }
  | { ok: false; clashes: Clash[] };

/** The combined tree had a link to something that isn't there, so it must not be used. */
export class BrokenTreeError extends Error {}

type Side = "mine" | "theirs";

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
  onDeletedAndChanged: (item: T, before: T, deletedBy: Side) => void,
): T[] {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((item) => [item.id, item])));
  const kept = new Map<string, T>();
  for (const id of new Set([...t.keys(), ...m.keys()])) {
    const [before, yours, other] = [b.get(id), m.get(id), t.get(id)];
    const left = (yours ?? other)!;
    if (yours && other) kept.set(id, each(before, yours, other));
    else if (!before) kept.set(id, left);
    else if (!same(left, before)) {
      kept.set(id, left);
      onDeletedAndChanged(left, before, yours ? "theirs" : "mine");
    }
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
  clash: (date: string, values: { before?: number; mine?: number; theirs?: number }) => void,
): MetricDataPoint[] {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((p) => [p.date, p.value])));
  const out: MetricDataPoint[] = [];
  for (const date of new Set([...t.keys(), ...m.keys()])) {
    const values = { before: b.get(date), mine: m.get(date), theirs: t.get(date) };
    let clashed = false;
    const picked = pick({ base: values.before, mine: values.mine, theirs: values.theirs }, () => { clashed = true; });
    if (clashed) clash(date, values);
    // A value you deleted and they changed stays, like anything else
    const value = clashed ? values.mine ?? values.theirs : picked;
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

const itemWhere = (e: Entity) => `${LEVEL_META[e.level].label} "${e.title}" (id: ${e.id})`;
const metricWhere = (m: Metric) => `metric "${m.name}" (id: ${m.id})`;
/** What to say when one person deleted something the other changed or needs. */
const people = (deletedBy: Side) => (deletedBy === "mine" ? ["You", "someone else"] : ["Someone else", "you"]);

/** Things one person deleted that have to stay. */
type Gone = Record<"entities" | "metrics" | "personas", Set<string>>;

/**
 * `listed` holds the keys of the clashes the person was shown, once they choose
 * to finish. A clash that isn't in it is new to them, so nothing is combined.
 */
export function combine(
  base: ProductLine, mine: ProductLine, theirs: ProductLine, listed: ReadonlySet<string> = new Set(),
): Combined {
  /** Clashes about deleted things. Once the thing is put back, they can't be found any more. */
  const aboutDeleted = new Map<string, Clash>();
  const returned = new Map<string, Returned>();
  const versions = { base, mine, theirs };
  const wasPutBack = (kind: keyof Gone, id: string) => returned.has(`${kind}:${id}`);

  for (;;) {
    const gone: Gone = { entities: new Set(), metrics: new Set(), personas: new Set() };
    const pass = combineOnce(versions, { base, mine, theirs }, aboutDeleted, listed, gone, wasPutBack);
    if (gone.entities.size + gone.metrics.size + gone.personas.size > 0) {
      // As if that person had not deleted it. Then it combines like everything else.
      noteReturned({ base, mine, theirs }, gone, returned);
      versions.mine = putBack(base, versions.mine, gone);
      versions.theirs = putBack(base, versions.theirs, gone);
      continue;
    }

    const clashes = [...aboutDeleted, ...pass.clashes].map(([, clash]) => clash);
    if (clashes.some((clash) => clash.needsChange || !listed.has(clash.key))) return { ok: false, clashes };

    const { productLine, renumbered } = pass;
    const known = new Set([...brokenLinks(mine), ...brokenLinks(theirs)]);
    const broken = brokenLinks(productLine).filter((problem) => !known.has(problem));
    if (broken.length > 0) throw new BrokenTreeError(broken.join("; "));
    return { ok: true, productLine, renumbered, settled: clashes, returned: [...returned.values(), ...pass.returned] };
  }
}

function noteReturned({ base, mine, theirs }: Versions<ProductLine>, gone: Gone, into: Map<string, Returned>): void {
  const note = (kind: keyof Gone, id: string, name: string, isInMine: boolean) =>
    void into.set(`${kind}:${id}`, { name: `"${name}"`, deletedBy: isInMine ? "theirs" : "mine" });
  for (const id of gone.entities) note("entities", id, (mine.entities[id] ?? theirs.entities[id] ?? base.entities[id]).title, !!mine.entities[id]);
  for (const id of gone.metrics) note("metrics", id, (metricIn(mine, id) ?? metricIn(theirs, id) ?? metricIn(base, id))!.name, !!metricIn(mine, id));
  for (const id of gone.personas) note("personas", id, (personaIn(mine, id) ?? personaIn(theirs, id) ?? personaIn(base, id))!.name, !!personaIn(mine, id));
}

/** `pl` as if these things had not been deleted from it, together with what deleting them changed elsewhere. */
function putBack(base: ProductLine, pl: ProductLine, gone: Gone): ProductLine {
  const out = structuredClone(pl);
  const listWith = <T extends { id: string }>(before: T[], now: T[], ids: Set<string>): T[] => {
    const missing = before.filter((x) => ids.has(x.id) && !now.some((y) => y.id === x.id));
    if (missing.length === 0) return now;
    const all = new Map([...now, ...structuredClone(missing)].map((x) => [x.id, x]));
    const start = before.map((x) => x.id);
    return combineOrder(start, now.map((x) => x.id), start, new Set(all.keys())).map((id) => all.get(id)!);
  };

  const metricsGone = [...gone.metrics].filter((id) => !metricIn(pl, id));
  out.metrics = listWith(base.metrics ?? [], out.metrics ?? [], gone.metrics);
  for (const id of metricsGone) {
    // Its child metrics had moved up, and its outcomes had lost it
    for (const child of out.metrics) {
      if (metricIn(base, child.id)?.parentMetricId !== id) continue;
      if ((child.parentMetricId ?? undefined) === survivorAbove(base, pl, id)) child.parentMetricId = id;
    }
    for (const entity of Object.values(out.entities)) {
      if (!entity.metricId && base.entities[entity.id]?.metricId === id) entity.metricId = id;
    }
  }

  const personasGone = [...gone.personas].filter((id) => !personaIn(pl, id));
  out.personas = listWith(base.personas ?? [], out.personas ?? [], gone.personas);
  for (const id of personasGone) {
    for (const entity of Object.values(out.entities)) {
      const before = base.entities[entity.id];
      if (!entity.personaId && before?.personaId === id) entity.personaId = id;
      if (before?.secondaryPersonaIds?.includes(id)) {
        entity.secondaryPersonaIds = combineSet([], before.secondaryPersonaIds.filter((p) => p === id), entity.secondaryPersonaIds ?? []);
      }
    }
  }

  for (const id of gone.entities) {
    if (out.entities[id]) continue;
    const entity = (out.entities[id] = structuredClone(base.entities[id]));
    const metric = entity.metricId && metricIn(out, entity.metricId);
    const before = entity.metricId && metricIn(base, entity.metricId);
    if (!metric || !before) continue;
    // Deleting an outcome clears the target it had set
    metric.numericTarget ??= before.numericTarget;
    metric.endDate ??= before.endDate;
    metric.legacyTargetValue ??= before.legacyTargetValue;
    metric.legacyTimeframe ??= before.legacyTimeframe;
  }

  // Outcomes that had moved along with a metric go back too
  for (const entity of Object.values(out.entities)) {
    const parentId = base.entities[entity.id]?.parentId;
    if (!entity.metricId || !parentId || entity.parentId === parentId || !out.entities[parentId]) continue;
    if (nearestOutcomeAncestor(out, entity.metricId)?.id === parentId) entity.parentId = parentId;
  }
  return out;
}

/** The metric that took over the children of a deleted one. */
function survivorAbove(base: ProductLine, pl: ProductLine, id: string): string | undefined {
  const seen = new Set([id]);
  let up = metricIn(base, id)?.parentMetricId;
  while (up && !metricIn(pl, up)) {
    if (seen.has(up)) return undefined; // a shared file can have metrics under each other
    seen.add(up);
    up = metricIn(base, up)?.parentMetricId;
  }
  return up ?? undefined;
}

const metricIn = (pl: ProductLine, id: string) => pl.metrics?.find((m) => m.id === id);
const personaIn = (pl: ProductLine, id: string) => pl.personas?.find((p) => p.id === id);

interface Pass {
  productLine: ProductLine;
  renumbered: RenumberedStory[];
  clashes: Map<string, Clash>;
  /** Blocks, stories, steps and values that stay. They are kept directly. */
  returned: Returned[];
}

/**
 * Combines once. Adds to `gone` what was deleted but has to stay. The result
 * can only be used when that is empty.
 */
function combineOnce(
  versions: Versions<ProductLine>,
  original: Versions<ProductLine>,
  aboutDeleted: Map<string, Clash>,
  listed: ReadonlySet<string>,
  gone: Gone,
  wasPutBack: (kind: keyof Gone, id: string) => boolean,
): Pass {
  const { base, mine, theirs } = versions;
  const clashes = new Map<string, Clash>();
  const returned: Returned[] = [];
  const addTo = (map: Map<string, Clash>): AddClash => (clash) => {
    const key = clashKey(clash.place);
    if (!map.has(key)) map.set(key, { key, ...clash });
  };
  const add = addTo(clashes);
  const addDeleted = addTo(aboutDeleted);
  const bothChanged = (what: string) => `You and someone else changed ${what}.`;
  const from = <T>(read: (pl: ProductLine) => T): Versions<T> => ({ base: read(base), mine: read(mine), theirs: read(theirs) });
  /** The three versions of one thing, with the deleted one left out. */
  const deletedValues = (before: unknown, left: unknown, by: Side) =>
    by === "mine" ? { before, theirs: left } : { before, mine: left };

  const blocks = (lists: Versions<Block[]>, inText: string, owner?: Entity) => {
    const about = (block: Block, field: string) => ({
      place: { kind: owner ? "item" as const : "product-line" as const, ...(owner ? { id: owner.id } : {}), part: block.id, field },
      where: `${owner ? itemWhere(owner) : "product line"}, ${blockName(block)} (${block.type} block, id: ${block.id})`,
      ...(block.type === "quote" || owner?.level === "test" ? { exactWords: true as const } : {}),
    });
    return combineList<Block>(
      lists,
      (b, m, t) => pickFields<Block>({ base: b, mine: m, theirs: t }, [], () =>
        add({ ...about(m, "block"), text: bothChanged(`${blockName(m)} ${inText}`), before: b, mine: m, theirs: t })
      ),
      (block, before, by) => {
        const [who, other] = people(by);
        add({
          ...about(block, "deleted"),
          text: `${who} deleted ${blockName(block)} ${inText}, and ${other} changed it.`,
          ...deletedValues(before, block, by),
        });
        returned.push({ name: `${blockName(block)} ${inText}`, deletedBy: by });
      },
    );
  };

  // ── Product line ──
  const plFields = ["id", "personas", "blocks", "tree", "entities", "metrics", "settings", "codePath", "schemaVersion"];
  const lineClash = (field: string, values: Versions<unknown>) => {
    const name = FIELD_NAMES[field] ?? field;
    add({
      place: { kind: "product-line", field: name },
      text: bothChanged(`the ${name} of the product line`),
      where: `product line, ${name}`,
      before: values.base, mine: values.mine, theirs: values.theirs,
    });
  };
  const line = pickFields(versions, plFields, (field) => lineClash(field, from((pl) => pl[field as keyof ProductLine])));
  // The tree repeats the name and description
  const tree = pickFields(from((pl) => pl.tree), ["rootChildren"], (field) =>
    lineClash(field === "title" ? "name" : field, from((pl) => pl.tree[field as keyof ProductLine["tree"]]))
  );
  const personaPlace = (persona: Persona, field: string) => ({
    place: { kind: "persona" as const, id: persona.id, field }, where: `persona "${persona.name}" (id: ${persona.id})`,
  });
  const personas = combineList<Persona>(
    from((pl) => pl.personas ?? []),
    (b, m, t) => pickFields({ base: b, mine: m, theirs: t }, [], () =>
      add({ ...personaPlace(m, "changed"), text: bothChanged(`the persona "${m.name}"`), before: b, mine: m, theirs: t })
    ),
    (persona, before, by) => {
      const [who, other] = people(by);
      gone.personas.add(persona.id);
      addDeleted({
        ...personaPlace(persona, "deleted"),
        text: `${who} deleted the persona "${persona.name}", and ${other} changed it.`,
        ...deletedValues(before, persona, by),
      });
    },
  );

  // ── Metrics ──
  const metrics = combineList<Metric>(
    from((pl) => pl.metrics ?? []),
    (b, m, t) => {
      const fields = pickFields({ base: b, mine: m, theirs: t }, ["dataSeries"], (field) => {
        const key = field as keyof Metric;
        const name = METRIC_FIELD_NAMES[field] ?? "details";
        const isMove = field === "parentMetricId";
        const value = (metric: Metric | undefined, pl: ProductLine) =>
          isMove && metric ? placeOfMetric(pl, metric) : metric?.[key];
        add({
          place: { kind: "metric", id: m.id, field },
          text: isMove ? `You and someone else moved the metric "${m.name}" to different places.` : bothChanged(`the ${name} of the metric "${m.name}"`),
          where: `${metricWhere(m)}, ${isMove ? "its parent metric" : field}`,
          before: value(b, base), mine: value(m, mine), theirs: value(t, theirs),
        });
      });
      const series = { base: b?.dataSeries ?? [], mine: m.dataSeries, theirs: t.dataSeries };
      return {
        ...fields,
        dataSeries: combineSeries(series, (date, values) => {
          add({
            place: { kind: "metric", id: m.id, part: date, field: "value" },
            text: `You and someone else recorded different values for the metric "${m.name}" on ${date}.`,
            where: `${metricWhere(m)}, value on ${date}`,
            ...values,
          });
          const deletedBy = values.mine === undefined ? "mine" : values.theirs === undefined ? "theirs" : null;
          if (deletedBy) returned.push({ name: `the value of "${m.name}" on ${date}`, deletedBy });
        }),
      };
    },
    (metric, before, by) => {
      const [who, other] = people(by);
      gone.metrics.add(metric.id);
      addDeleted({
        place: { kind: "metric", id: metric.id, field: "deleted" },
        text: `${who} deleted the metric "${metric.name}", and ${other} changed it.`,
        where: metricWhere(metric),
        ...deletedValues(before, metric, by),
      });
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
        const by = m ? "theirs" : "mine";
        const [who, other] = people(by);
        const did = (left.parentId ?? null) !== (b.parentId ?? null) ? "moved" : "changed";
        gone.entities.add(id);
        addDeleted({
          place: { kind: "item", id, field: "deleted" },
          text: `${who} deleted "${left.title}", and ${other} ${did} it.`,
          where: itemWhere(left),
          ...(left.level === "test" ? { exactWords: true } : {}),
          ...deletedValues(content(b), content(left), by),
        });
      }
      continue;
    }
    const name = `"${m.title}"`;
    const special = ["children", "blocks", "statusHistory", "stories", "backbone", "secondaryPersonaIds"];
    let statusClashed = false;
    const entity = structuredClone(pickFields({ base: b, mine: m, theirs: t }, special, (field) => {
      const key = field as keyof Entity;
      const about = {
        place: { kind: "item" as const, id, field },
        where: `${itemWhere(m)}, ${field}`,
        before: b?.[key], mine: m[key], theirs: t[key],
        ...(m.level === "test" && (field === "title" || field === "description") ? { exactWords: true as const } : {}),
      };
      if (field === "status") statusClashed = true;
      if (field === "metricId") {
        const value = (e: Entity | undefined, pl: ProductLine) => e?.metricId && metricWhere(metricIn(pl, e.metricId)!);
        add({
          ...about, text: `You and someone else attached ${name} to different metrics.`,
          before: value(b, base), mine: value(m, mine), theirs: value(t, theirs),
        });
      } else if (field !== "parentId") {
        add({ ...about, text: bothChanged(`the ${FIELD_NAMES[field] ?? "details"} of ${name}`) });
      } else if (!m.metricId && !t.metricId) {
        // Outcomes follow their metrics, where a clashing move is already reported
        add({ ...about, ...placesOf(versions, id), text: `You and someone else moved ${name} to different places.` });
      }
    }));
    entity.children = [];
    entity.blocks = structuredClone(blocks({ base: b?.blocks ?? [], mine: m.blocks, theirs: t.blocks }, `in ${name}`, m));
    if (m.statusHistory || t.statusHistory) {
      entity.statusHistory = structuredClone(combineHistory({
        base: b?.statusHistory ?? [], mine: m.statusHistory ?? [], theirs: t.statusHistory ?? [],
      }));
      const last = entity.statusHistory.at(-1);
      // Theirs can be the later one, but yours is kept
      if (statusClashed && last && last.status !== entity.status) entity.statusHistory.push({ status: entity.status, date: last.date });
    }
    if (m.secondaryPersonaIds || t.secondaryPersonaIds) {
      entity.secondaryPersonaIds = combineSet(b?.secondaryPersonaIds ?? [], m.secondaryPersonaIds ?? [], t.secondaryPersonaIds ?? []);
    }
    const before = b ?? { ...t, stories: [], backbone: [] };
    const combinedStories = combineStories({ base: before, mine: m, theirs: t }, entity, add, listed);
    renumbered.push(...combinedStories.renumbered);
    returned.push(...combinedStories.returned);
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

  findMissing(original, productLine, gone, addDeleted, wasPutBack);
  const pass = { productLine, renumbered, clashes, returned };
  if (gone.entities.size + gone.metrics.size + gone.personas.size > 0) return pass;

  rebuildLists(versions, productLine);
  findMisfits(original, productLine, add);
  if ([...clashes.values()].some((clash) => clash.needsChange)) return pass;

  // One person's own moves already line up. Two people's may not.
  const start = shape(base);
  if (!same(shape(mine), start) && !same(shape(theirs), start)) {
    lineUpOutcomes(versions, productLine, add);
    findLevelClashes(original, productLine, add);
  }
  return pass;
}

function placeOfMetric(pl: ProductLine, metric: Metric): string {
  const parent = metric.parentMetricId && metricIn(pl, metric.parentMetricId);
  return parent ? `under the ${metricWhere(parent)}` : "at the top";
}

/** Where an item sits in each version, by name. */
function placesOf({ base, mine, theirs }: Versions<ProductLine>, id: string) {
  const place = (pl: ProductLine) => {
    const parentId = pl.entities[id]?.parentId;
    const parent = parentId ? pl.entities[parentId] : undefined;
    return pl.entities[id] && (parent ? `under the ${itemWhere(parent)}` : "at the top");
  };
  return { before: place(base), mine: place(mine), theirs: place(theirs) };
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

/** Finds what one person deleted while the other put something under it or linked something to it. */
function findMissing(
  { base, mine, theirs }: Versions<ProductLine>,
  pl: ProductLine,
  gone: Gone,
  add: AddClash,
  wasPutBack: (kind: keyof Gone, id: string) => boolean,
): void {
  /** `link` is where the combined version points, and `before` where it pointed at the start. */
  const report = (
    kind: keyof Gone, id: string, item: { id: string; what: string; title: string; where: string; place: "item" | "metric" },
    field: string, did: string, before: string | undefined,
  ) => {
    const isIn = (line: ProductLine) =>
      !!(kind === "entities" ? line.entities[id] : kind === "metrics" ? metricIn(line, id) : personaIn(line, id));
    if (isIn(pl) || !isIn(base)) return;
    gone[kind].add(id);
    // It only came back itself, so its own parent, metric or persona comes along
    const itemKind = item.place === "item" ? "entities" : "metrics";
    if (before === id && (gone[itemKind].has(item.id) || wasPutBack(itemKind, item.id))) return;
    const deletedBy = isIn(mine) ? "theirs" : "mine";
    const [who, other] = people(deletedBy);
    const left = deletedBy === "mine" ? theirs : mine;
    const now = item.place === "item"
      ? { title: left.entities[item.id]?.title, link: item.what }
      : { name: metricIn(left, item.id)?.name, link: item.what };
    add({
      place: { kind: item.place, id: item.id, part: id, field },
      text: `${who} deleted ${item.what}, and ${other} ${did}.`,
      where: `${item.where}, which needs ${item.what} (id: ${id})`,
      before: item.what,
      ...(deletedBy === "mine" ? { theirs: now } : { mine: now }),
    });
  };

  for (const entity of Object.values(pl.entities)) {
    const { id, parentId, metricId, title } = entity;
    const before = base.entities[id];
    const about = (what: string) => ({ id, what, title, where: itemWhere(entity), place: "item" as const });
    if (parentId) {
      const what = `"${base.entities[parentId]?.title}"`;
      report("entities", parentId, about(what), "parent-deleted", `${before ? "moved" : "added"} "${title}" under it`, before?.parentId);
    }
    if (metricId) {
      report("metrics", metricId, about(`the metric "${metricIn(base, metricId)?.name}"`), "metric-deleted", `attached "${title}" to it`, before?.metricId);
    }
    for (const persona of [entity.personaId, ...(entity.secondaryPersonaIds ?? [])]) {
      if (!persona) continue;
      const linkedBefore = [before?.personaId, ...(before?.secondaryPersonaIds ?? [])].find((p) => p === persona);
      report("personas", persona, about(`the persona "${personaIn(base, persona)?.name}"`), "persona-deleted", `linked "${title}" to it`, linkedBefore);
    }
  }
  for (const metric of pl.metrics) {
    const { id, name, parentMetricId } = metric;
    if (!parentMetricId) continue;
    const before = metricIn(base, id);
    const what = `the metric "${metricIn(base, parentMetricId)?.name}"`;
    const about = { id, what, title: name, where: metricWhere(metric), place: "metric" as const };
    report("metrics", parentMetricId, about, "parent-deleted", `${before ? "moved" : "added"} "${name}" under it`, before?.parentMetricId);
  }
}

/** Changes that are fine one by one, but don't fit together. Keeping one side can't settle these. */
function findMisfits({ base, mine, theirs }: Versions<ProductLine>, pl: ProductLine, add: AddClash): void {
  const metrics = new Map(pl.metrics.map((m) => [m.id, m]));
  const inLoop = new Set<string>();
  for (const metric of pl.metrics) {
    const loop = inLoop.has(metric.id) ? null : loopOf(metrics, metric.id);
    if (loop && !loopOf(new Map(theirs.metrics.map((m) => [m.id, m])), metric.id)) {
      loop.forEach((id) => inLoop.add(id));
      const members = loop.map((id) => metrics.get(id)!);
      const places = (line: ProductLine) =>
        members.map(({ id }) => metricIn(line, id)).flatMap((m) => (m ? `"${m.name}" ${placeOfMetric(line, m)}` : []));
      add({
        place: { kind: "metric", id: [...loop].sort().join("+"), field: "loop" },
        text: `You and someone else moved metrics in a way that puts them under each other: ${members.map((m) => `"${m.name}"`).join(" and ")}.`,
        where: members.map(metricWhere).join(" and "),
        before: places(base), mine: places(mine), theirs: places(theirs),
        needsChange: true,
      });
    }

    const active = activeOutcomes(pl, metric.id);
    const already = Math.max(1, activeOutcomes(mine, metric.id).length, activeOutcomes(theirs, metric.id).length);
    if (active.length > already) {
      const outcomes = (line: ProductLine) => activeOutcomes(line, metric.id).map(itemWhere);
      add({
        place: { kind: "metric", id: metric.id, field: "outcomes" },
        text: `You and someone else each put an outcome on the metric "${metric.name}": ${active.map((e) => `"${e.title}"`).join(" and ")}.`,
        where: `${metricWhere(metric)}, its active outcome`,
        before: outcomes(base), mine: outcomes(mine), theirs: outcomes(theirs),
        needsChange: true,
      });
    }
  }
}

/**
 * Puts each outcome under the outcome its metric now belongs to. When a version
 * already has the same outcome above it, its place there is kept: an outcome
 * can also sit under a Business Outcome without a metric, which metrics don't show.
 */
function lineUpOutcomes(versions: Versions<ProductLine>, pl: ProductLine, add: AddClash): void {
  const { base, mine, theirs } = versions;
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
        if (above) return placeOutcome(pl, entity, above);
        add({
          place: { kind: "item", id: entity.id, field: "parentId" },
          text: `You and someone else moved "${entity.title}" to different places.`,
          where: `${itemWhere(entity)}, its place in the tree`,
          ...placesOf(versions, entity.id),
        });
      });
    } else {
      placeOutcome(pl, entity, settled.length === 1 ? placeIn(settled[0]) : above);
    }
  }
}

/** A Business Outcome can't sit under another outcome. */
function findLevelClashes(versions: Versions<ProductLine>, pl: ProductLine, add: AddClash): void {
  const isUnder = (line: ProductLine, entity: Entity) => {
    const above = line.entities[entity.id]?.metricId ? nearestOutcomeAncestor(line, entity.metricId!) : undefined;
    return above?.level === "product_outcome";
  };
  for (const entity of Object.values(pl.entities)) {
    if (entity.level !== "business_outcome" || !entity.metricId) continue;
    if (!isUnder(pl, entity) || isUnder(versions.mine, entity) || isUnder(versions.theirs, entity)) continue;
    const place = (line: ProductLine) => {
      const metric = metricIn(line, entity.metricId!);
      return metric && `${metricWhere(metric)} is ${placeOfMetric(line, metric)}`;
    };
    add({
      place: { kind: "item", id: entity.id, field: "level" },
      text: `Your changes and someone else's would put the ${LEVEL_META[entity.level].label} "${entity.title}" under a ${LEVEL_META.product_outcome.label}.`,
      where: `${itemWhere(entity)}, through the parents of its metric`,
      before: place(versions.base), mine: place(versions.mine), theirs: place(versions.theirs),
      needsChange: true,
    });
  }
}
