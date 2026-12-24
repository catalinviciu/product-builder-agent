/**
 * Finishes a pull with clashes the way the app does, and checks the result with
 * rules of its own: nothing is lost without a reason, and the tree is complete.
 */
import assert from 'node:assert/strict';
import { outcomesForMetric } from '../app/lib/metrics';
import { CLOSED_OUTCOME_STATUSES, type Block, type Entity, type Metric, type ProductLine, type Story } from '../app/lib/schemas';
import { resolveBackbone } from '../app/lib/story-backbone';
import type { Clash, Returned, Shown } from '../app/lib/sharing/clashes';
import { brokenLinks, combine } from '../app/lib/sharing/combine';

const text = (value: unknown) => JSON.stringify(value, (_, v) =>
  (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)) ?? 'nothing';
const same = (a: unknown, b: unknown) => text(a) === text(b);

export interface Finished { productLine: ProductLine; settled: Clash[]; returned: Returned[] }

/** What the app remembers of the clashes it listed. */
export const asShown = (clashes: Clash[], theirs: ProductLine): Shown =>
  ({ listed: new Map(clashes.map((c) => [c.key, { mineHash: c.mine === undefined ? undefined : text(c.mine) }])), theirs });

/**
 * Null when the clashes can't be settled by keeping one side. `settle` changes
 * my version after the clashes were listed, the way a coding agent does.
 */
export function finishAndCheck(
  base: ProductLine, listedMine: ProductLine, theirs: ProductLine, settle?: (mine: ProductLine, clashes: Clash[]) => void,
): Finished | null {
  const first = combine(base, listedMine, theirs);
  const mine = structuredClone(listedMine);
  if (!first.ok) settle?.(mine, first.clashes);
  assert.deepEqual(brokenLinks(mine), [], 'settling broke the tree');
  const result = combine(base, mine, theirs, asShown(first.ok ? [] : first.clashes, theirs));
  if (!result.ok && settle && !result.clashes.some((c) => c.needsChange)) {
    // Settling made a clash that wasn't listed, so there is a new list
    assert(result.clashes.some((c) => !first.ok && !first.clashes.some((x) => x.key === c.key)), 'finishing was refused without a reason');
    const isSameThing = (a: Clash, b: Clash) => a.place.kind === b.place.kind && a.place.id === b.place.id && a.place.part === b.place.part;
    const again = result.clashes.filter((c) => c.place.field === 'deleted' && c.mine === undefined && !first.ok && first.clashes.some((x) => x.mine !== undefined && isSameThing(x, c)));
    assert.deepEqual(again.map((c) => c.key), [], 'deleting something to settle a clash is a clash again');
    return finishAndCheck(base, mine, theirs);
  }
  if (!result.ok) {
    if (!settle) assert.deepEqual(result.clashes, !first.ok && first.clashes, 'finishing found other clashes than the pull');
    assert(result.clashes.some((c) => c.needsChange), 'finishing was refused without a reason');
    return null;
  }
  const { productLine, returned, settled } = result;
  assert.deepEqual(brokenLinks(productLine), []);
  assertFits(mine, theirs, productLine);
  assertNothingLost(base, mine, theirs, result, listedMine);
  assertWholeBack(base, mine, theirs, result);
  if (first.ok) assert.deepEqual([settled, returned], [[], []]);
  // Pulling again must change nothing
  const again = combine(theirs, productLine, theirs);
  assert(again.ok, 'pulling again clashed');
  assert(same(again.productLine, productLine), 'pulling again changed something');
  return result;
}

/** What the app never allows, unless one of the versions already had it. */
function assertFits(mine: ProductLine, theirs: ProductLine, result: ProductLine) {
  const misfits = (pl: ProductLine) => [
    ...pl.metrics.flatMap((m) => {
      const active = outcomesForMetric(pl, m.id).filter((e) => !CLOSED_OUTCOME_STATUSES.has(e.status));
      return active.length > 1 ? [`${active.length} active outcomes on ${m.id}`] : [];
    }),
    ...Object.values(pl.entities).filter((e) => e.level === 'business_outcome' && e.parentId && pl.entities[e.parentId].level !== 'business_outcome')
      .map((e) => `${e.id} is under a ${pl.entities[e.parentId!].level}`),
  ];
  const known = [...misfits(mine), ...misfits(theirs)];
  assert.deepEqual(misfits(result).filter((x) => !known.includes(x)), []);
}

/** What should be there: the side that changed, and what you have now when both had when the clashes were listed. */
function expected<T>(base: T, mine: T, theirs: T, listedMine: T): T {
  const clashed = !same(listedMine, base) && !same(theirs, base) && !same(listedMine, theirs);
  return !clashed && same(mine, base) ? theirs : mine;
}

/** An item that is back has everything that was deleted with it, unless the other person doesn't have that either. */
function assertWholeBack(base: ProductLine, mine: ProductLine, theirs: ProductLine, { productLine: result }: Finished) {
  for (const [deleter, other] of [[mine, theirs], [theirs, mine]]) {
    for (const { id, children } of Object.values(base.entities)) {
      if (deleter.entities[id] || !result.entities[id]) continue;
      for (const child of children) assert(result.entities[child] || !other.entities[child], `${id} is back without ${child}`);
    }
  }
}

function assertNothingLost(
  base: ProductLine, mine: ProductLine, theirs: ProductLine, { productLine: result, returned, settled }: Finished, listedMine: ProductLine,
) {
  const isReturned = (name: string) => returned.some((r) => r.name === `"${name}"` || r.name === name);
  const wasClash = (key: string) => settled.some((c) => c.key === key);

  /** Checks which things of a list are there, and calls `each` for the ones that are. A deleted one counts as unchanged. */
  function list<T extends { id: string }>(
    lists: [T[], T[], T[], T[], T[]], what: string, nameOf: (x: T) => string,
    each: (b: T | undefined, m: T, t: T, r: T, s: T | undefined) => void,
    { isChanged = (b: T, now: T) => !same(b, now), isNeeded = () => false }: { isChanged?: (b: T, now: T) => boolean; isNeeded?: (x: T) => boolean } = {},
  ) {
    const [b, m, t, r, s] = lists.map((l) => new Map(l.map((x) => [x.id, x])));
    for (const id of new Set([b, m, t, r].flatMap((l) => [...l.keys()]))) {
      const [before, yours, other, now] = [b.get(id), m.get(id), t.get(id), r.get(id)];
      const label = `${what} ${id}`;
      const then = s.get(id);
      if (!yours && then) assert(!now || isNeeded(now), `${label} was deleted to settle it, and is back`);
      else if (!before) assert(now, `${label} was added and is lost`);
      else if (yours && other) assert(now, `${label} is lost`);
      else {
        const left = yours ?? other;
        if (left && isChanged(before, left)) assert(now, `${label} was changed and is lost`);
        if (yours && then && isChanged(before, then)) assert(now, `${label} was kept and is lost`);
        if (now) assert(isReturned(nameOf(before)) || (left && isReturned(nameOf(left))), `${label} is back, but isn't reported`);
      }
      if (now) each(before, (yours ?? before ?? other)!, (other ?? before ?? yours)!, now, yours && then);
    }
  }
  const fields = <T extends object>(names: (keyof T)[], label: string, b: T | undefined, m: T, t: T, r: T, s: T | undefined) => {
    for (const name of names) {
      assert.equal(text(r[name]), text(expected(b?.[name], m[name], t[name], (s ?? m)[name])), `${label}: ${String(name)}`);
    }
  };
  const blocks = (lists: [Block[], Block[], Block[], Block[], Block[]], where: string, inText: string) =>
    list(lists, `block in ${where}`, (b) => `${b.type === 'accordion' ? `the "${b.label}" text` : b.type === 'quote' ? 'a quote' : 'the pills'} ${inText}`, (b, m, t, r, s) => {
      for (const name of new Set([m, t].flatMap(Object.keys))) fields<Block>([name as keyof Block], `block ${r.id}`, b, m, t, r, s);
    });

  fields<ProductLine>(['name', 'description', 'status'], 'product line', base, mine, theirs, result, listedMine);
  blocks([base.blocks ?? [], mine.blocks ?? [], theirs.blocks ?? [], result.blocks ?? [], listedMine.blocks ?? []], 'product line', 'of the product line');
  list([base.personas!, mine.personas!, theirs.personas!, result.personas!, listedMine.personas!], 'persona', (p) => p.name, (b, m, t, r, s) =>
    fields(['name', 'description'], `persona ${r.id}`, b, m, t, r, s), { isNeeded: (p) => Object.values(result.entities).some((e) => e.personaId === p.id) });

  // ── Metrics ──
  /** An outcome that came back brings its target, so deleting it is no change of the metric. */
  const outcomeIsBack = (metricId: string) => Object.values(base.entities).some((e) =>
    e.metricId === metricId && [mine, theirs].some((pl) => pl.entities[e.id] && isReturned(pl.entities[e.id].title)));
  list<Metric>([base.metrics, mine.metrics, theirs.metrics, result.metrics, listedMine.metrics], 'metric', (m) => m.name, (b, m, t, r, s) => {
    fields(['name', 'metricType', 'status', 'frequency'], `metric ${r.id}`, b, m, t, r, s);
    if (outcomeIsBack(r.id)) assert(r.numericTarget !== undefined || b!.numericTarget === undefined, `metric ${r.id}: target`);
    else fields(['numericTarget', 'endDate'], `metric ${r.id}`, b, m, t, r, s);
    // Deleting a metric moves its children up, which is no move of theirs when it comes back
    const parentIn = (x: Metric | undefined, pl: ProductLine) => {
      const has = (id: string) => pl.metrics.some((y) => y.id === id);
      const parent = b?.parentMetricId;
      if (!x || !parent || has(parent) || !result.metrics.some((y) => y.id === parent)) return x?.parentMetricId;
      let up: string | undefined = parent;
      while (up && !has(up)) up = base.metrics.find((y) => y.id === up)?.parentMetricId;
      return x.parentMetricId === up ? parent : x.parentMetricId;
    };
    const parents = [b?.parentMetricId, parentIn(m, mine), parentIn(t, theirs), parentIn(s ?? m, s ? listedMine : mine)] as const;
    assert.equal(r.parentMetricId, expected(...parents), `metric ${r.id}: parent`);
    const value = (x: Metric | undefined, date: string) => x?.dataSeries.find((p) => p.date === date)?.value;
    for (const { date } of [b, m, t].flatMap((x) => x?.dataSeries ?? [])) {
      const [before, yours, other] = [value(b, date), value(m, date), value(t, date)];
      const then = value(s ?? m, date);
      if (yours === undefined && then !== undefined && other !== before) {
        assert.equal(value(r, date), undefined, `metric ${r.id} on ${date} was deleted to settle it`);
        continue;
      }
      const want = yours === undefined && other !== undefined && other !== before ? other : expected(before, yours, other, then);
      assert.equal(value(r, date), want, `metric ${r.id} on ${date}`);
    }
  }, { isNeeded: (x) => result.metrics.some((y) => y.parentMetricId === x.id) || Object.values(result.entities).some((e) => e.metricId === x.id) });

  // ── Items ──
  /** The link as if the persona or metric that came back had not been deleted on this side. */
  const link = (key: 'personaId' | 'metricId', b: Entity | undefined, side: Entity, pl: ProductLine) => {
    const id = b?.[key];
    if (side[key] || !id) return side[key];
    const isIn = (line: ProductLine) => (key === 'personaId' ? line.personas! : line.metrics).some((x) => x.id === id);
    return !isIn(pl) && isIn(result) ? id : undefined;
  };
  const isEdited = (pl: ProductLine) => (b: Entity, now: Entity) => {
    const rest = (e: Entity) => ({ ...e, children: 0, statusHistory: 0, personaId: 0, secondaryPersonaIds: 0 });
    return !same(rest(b), rest(now)) || (!!now.personaId && now.personaId !== b.personaId) || (!!b.personaId && !now.personaId && pl.personas!.some((p) => p.id === b.personaId));
  };
  const all = [base, mine, theirs, result, listedMine].map((pl) => Object.values(pl.entities)) as [Entity[], Entity[], Entity[], Entity[], Entity[]];
  const editedBy = (b: Entity, now: Entity) => isEdited([mine, listedMine].find((pl) => pl.entities[now.id] === now) ?? theirs)(b, now);
  list<Entity>(all, 'item', (e) => e.title, (b, m, t, r, s) => {
    const label = `item ${r.id}`;
    fields(['title', 'description', 'status', 'iceScore', 'assumptionType', 'testType'], label, b, m, t, r, s);
    for (const key of ['personaId', 'metricId'] as const) {
      assert.equal(r[key], expected(b?.[key], link(key, b, m, mine), link(key, b, t, theirs), link(key, b, s ?? m, s ? listedMine : mine)), `${label}: ${key}`);
    }
    // Outcomes follow their metrics
    if (![b, m, t, r].some((e) => e?.metricId)) fields(['parentId'], label, b, m, t, r, s);
    blocks([b?.blocks ?? [], m.blocks, t.blocks, r.blocks, (s ?? m).blocks], r.id, `in "${m.title}"`);
    if (r.stories) stories(b, m, t, r, s ?? m);
    // What is below it needs it, and so does a parent it was deleted with
  }, { isChanged: editedBy, isNeeded: (e) => e.children.length > 0 || (!!e.parentId && !mine.entities[e.parentId]) });

  // ── Stories and story map ──
  function stories(b: Entity | undefined, m: Entity, t: Entity, r: Entity, then: Entity) {
    const isNew = (s: Story) => {
      const before = b?.stories?.find((x) => x.id === s.id);
      return !before || (before.title !== s.title && !!before.context && before.context !== s.context && !wasClash(`story:${r.id}:${s.id}:context`));
    };
    const added = [...(m.stories ?? []), ...(t.stories ?? [])].filter(isNew);
    for (const s of added) {
      assert(r.stories!.some((x) => x.title === s.title), `new story ${s.title} is lost`);
    }
    const old = (e: Entity | undefined) => (e?.stories ?? []).filter((s) => !isNew(s));
    const mapNames = (e: Entity | undefined) => resolveBackbone(e ?? {}).flatMap((a) => a.steps.map((s) => `${a.name}/${s.name}`));
    const step = (s: Story | undefined) => s && `${s.activity}/${s.task}`;
    const bare = (s: Story) => ({ ...s, activity: 0, task: 0 });
    const renamed = [m, t].some((e) => {
      const names = new Set(resolveBackbone(e).flatMap((a) => a.steps.map((s) => `${s.id}/${a.name}/${s.name}`)));
      return resolveBackbone(b ?? {}).some((a) => a.steps.some((s) => !names.has(`${s.id}/${a.name}/${s.name}`)));
    });
    const isStoryEdited = (x: Story, y: Story) => !same(bare(x), bare(y)) || (!renamed && step(x) !== step(y));
    const known = (r.stories ?? []).filter((s) => !added.some((x) => x.title === s.title) && b?.stories?.some((x) => x.id === s.id) && [m, t].some((e) => old(e).some((x) => x.id === s.id)));
    list<Story>([b?.stories ?? [], old(m), old(t), known, old(then)], `story in ${r.id}`, (s) => `the story "${s.title}"`, (sb, sm, st, sr, ss) => {
      if (wasClash(`story:${r.id}:${sr.id}:renamed`)) return assert.equal(sr.title, sm.title);
      fields(['title', 'context', 'acceptanceCriteria', 'narrative', 'done', 'iteration'], `story ${sr.id}`, sb, sm, st, sr, ss);
      if (!renamed) assert.equal(step(sr), expected(step(sb), step(sm), step(st), step(ss ?? sm)), `story ${sr.id}: step`);
    }, { isChanged: isStoryEdited });
    const names = mapNames(r);
    assert.equal(new Set(names).size, names.length, 'two steps with one name');
    for (const s of r.stories!) assert(names.includes(step(s)!), `story ${s.title} has no step`);
    // A step with a status is there on its own. The ids of steps that were there before stay.
    const steps = (e: Entity | undefined) => (e?.backbone ?? []).flatMap((a) => a.steps.filter((s) => s.status));
    for (const s of [...steps(m), ...steps(t)]) {
      const before = steps(b).find((x) => x.id === s.id || x.name === s.name);
      if (before) continue;
      assert(names.some((n) => n.endsWith(`/${s.name}`)), `step ${s.name} is lost`);
    }
    for (const before of steps(b)) {
      const [inMine, inTheirs] = [m, t].map((e) => (e.backbone ?? []).flatMap((a) => a.steps).find((s) => s.id === before.id));
      // Deleted to settle a clash
      if (!inMine && steps(then).some((s) => s.id === before.id)) continue;
      const edited = [inMine, inTheirs].some((s) => s && !same({ ...s, id: 0 }, { ...before, id: 0 }));
      const isThere = (r.backbone ?? []).some((a) => a.steps.some((s) => s.id === before.id));
      if ((inMine && inTheirs) || edited) assert(isThere, `step ${before.name} is lost`);
    }
  }
}
