/**
 * Finishes a pull with clashes the way the app does, and checks the result with
 * rules of its own: nothing is lost without a reason, and the tree is complete.
 */
import assert from 'node:assert/strict';
import { outcomesForMetric } from '../app/lib/metrics';
import { CLOSED_OUTCOME_STATUSES, type Block, type Entity, type Metric, type ProductLine, type Story } from '../app/lib/schemas';
import { resolveBackbone } from '../app/lib/story-backbone';
import type { Clash, Returned } from '../app/lib/sharing/clashes';
import { brokenLinks, combine } from '../app/lib/sharing/combine';

const text = (value: unknown) => JSON.stringify(value, (_, v) =>
  (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)) ?? 'nothing';
const same = (a: unknown, b: unknown) => text(a) === text(b);

export interface Finished { productLine: ProductLine; settled: Clash[]; returned: Returned[] }

/** Null when the clashes can't be settled by keeping one side. */
export function finishAndCheck(base: ProductLine, mine: ProductLine, theirs: ProductLine): Finished | null {
  const first = combine(base, mine, theirs);
  const listed = new Set(first.ok ? [] : first.clashes.map((c) => c.key));
  const result = combine(base, mine, theirs, listed);
  if (!result.ok) {
    assert.deepEqual(result.clashes, !first.ok && first.clashes, 'finishing found other clashes than the pull');
    assert(result.clashes.some((c) => c.needsChange), 'finishing was refused without a reason');
    return null;
  }
  const { productLine, returned, settled } = result;
  assert.deepEqual(brokenLinks(productLine), []);
  assertFits(mine, theirs, productLine);
  assertNothingLost(base, mine, theirs, result);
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

/** What should be there: the side that changed, and yours when both did. */
function expected<T>(base: T, mine: T, theirs: T): T {
  return same(mine, base) ? theirs : mine;
}

function assertNothingLost(base: ProductLine, mine: ProductLine, theirs: ProductLine, { productLine: result, returned, settled }: Finished) {
  const isReturned = (name: string) => returned.some((r) => r.name === `"${name}"` || r.name === name);
  const wasClash = (key: string) => settled.some((c) => c.key === key);

  /** Checks which things of a list are there, and calls `each` for the ones that are. A deleted one counts as unchanged. */
  function list<T extends { id: string }>(
    lists: [T[], T[], T[], T[]], what: string, nameOf: (x: T) => string,
    each: (b: T | undefined, m: T, t: T, r: T) => void, isChanged = (b: T, now: T) => !same(b, now),
  ) {
    const [b, m, t, r] = lists.map((l) => new Map(l.map((x) => [x.id, x])));
    for (const id of new Set([b, m, t, r].flatMap((l) => [...l.keys()]))) {
      const [before, yours, other, now] = [b.get(id), m.get(id), t.get(id), r.get(id)];
      const label = `${what} ${id}`;
      if (!before) assert(now, `${label} was added and is lost`);
      else if (yours && other) assert(now, `${label} is lost`);
      else {
        const left = yours ?? other;
        if (left && isChanged(before, left)) assert(now, `${label} was changed and is lost`);
        if (now) assert(isReturned(nameOf(before)) || (left && isReturned(nameOf(left))), `${label} is back, but isn't reported`);
      }
      if (now) each(before, (yours ?? before ?? other)!, (other ?? before ?? yours)!, now);
    }
  }
  const fields = <T extends object>(names: (keyof T)[], label: string, b: T | undefined, m: T, t: T, r: T) => {
    for (const name of names) {
      assert.equal(text(r[name]), text(expected(b?.[name], m[name], t[name])), `${label}: ${String(name)}`);
    }
  };
  const blocks = (lists: [Block[], Block[], Block[], Block[]], where: string, inText: string) =>
    list(lists, `block in ${where}`, (b) => `${b.type === 'accordion' ? `the "${b.label}" text` : b.type === 'quote' ? 'a quote' : 'the pills'} ${inText}`, (b, m, t, r) => {
      for (const name of new Set([m, t].flatMap(Object.keys))) fields<Block>([name as keyof Block], `block ${r.id}`, b, m, t, r);
    });

  fields<ProductLine>(['name', 'description', 'status'], 'product line', base, mine, theirs, result);
  blocks([base.blocks ?? [], mine.blocks ?? [], theirs.blocks ?? [], result.blocks ?? []], 'product line', 'of the product line');
  list([base.personas!, mine.personas!, theirs.personas!, result.personas!], 'persona', (p) => p.name, (b, m, t, r) =>
    fields(['name', 'description'], `persona ${r.id}`, b, m, t, r));

  // ── Metrics ──
  /** An outcome that came back brings its target, so deleting it is no change of the metric. */
  const outcomeIsBack = (metricId: string) => Object.values(base.entities).some((e) =>
    e.metricId === metricId && [mine, theirs].some((pl) => pl.entities[e.id] && isReturned(pl.entities[e.id].title)));
  list<Metric>([base.metrics, mine.metrics, theirs.metrics, result.metrics], 'metric', (m) => m.name, (b, m, t, r) => {
    fields(['name', 'metricType', 'status', 'frequency'], `metric ${r.id}`, b, m, t, r);
    if (outcomeIsBack(r.id)) assert(r.numericTarget !== undefined || b!.numericTarget === undefined, `metric ${r.id}: target`);
    else fields(['numericTarget', 'endDate'], `metric ${r.id}`, b, m, t, r);
    // Deleting a metric moves its children up. When it comes back, so do they.
    const parents = [b, m, t].map((x) => x?.parentMetricId);
    if (!(r.parentMetricId === parents[0] && [mine, theirs].some((pl) => isReturned(pl.metrics.find((x) => x.id === parents[0])?.name ?? '')))) {
      fields(['parentMetricId'], `metric ${r.id}`, b, m, t, r);
    }
    const value = (x: Metric | undefined, date: string) => x?.dataSeries.find((p) => p.date === date)?.value;
    for (const { date } of [b, m, t].flatMap((x) => x?.dataSeries ?? [])) {
      const [before, yours, other] = [value(b, date), value(m, date), value(t, date)];
      const want = yours === undefined && other !== undefined && other !== before ? other : expected(before, yours, other);
      assert.equal(value(r, date), want, `metric ${r.id} on ${date}`);
    }
  });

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
  const all = [base, mine, theirs, result].map((pl) => Object.values(pl.entities)) as [Entity[], Entity[], Entity[], Entity[]];
  const editedBy = (b: Entity, now: Entity) => isEdited(mine.entities[now.id] === now ? mine : theirs)(b, now);
  list<Entity>(all, 'item', (e) => e.title, (b, m, t, r) => {
    const label = `item ${r.id}`;
    fields(['title', 'description', 'status', 'iceScore', 'assumptionType', 'testType'], label, b, m, t, r);
    for (const key of ['personaId', 'metricId'] as const) {
      assert.equal(r[key], expected(b?.[key], link(key, b, m, mine), link(key, b, t, theirs)), `${label}: ${key}`);
    }
    // Outcomes follow their metrics
    if (![b, m, t, r].some((e) => e?.metricId)) fields(['parentId'], label, b, m, t, r);
    blocks([b?.blocks ?? [], m.blocks, t.blocks, r.blocks], r.id, `in "${m.title}"`);
    if (r.stories) stories(b, m, t, r);
  }, editedBy);

  // ── Stories and story map ──
  function stories(b: Entity | undefined, m: Entity, t: Entity, r: Entity) {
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
    list<Story>([b?.stories ?? [], old(m), old(t), known], `story in ${r.id}`, (s) => `the story "${s.title}"`, (sb, sm, st, sr) => {
      if (wasClash(`story:${r.id}:${sr.id}:renamed`)) return assert.equal(sr.title, sm.title);
      fields(['title', 'context', 'acceptanceCriteria', 'narrative', 'done', 'iteration'], `story ${sr.id}`, sb, sm, st, sr);
      if (!renamed) assert.equal(step(sr), expected(step(sb), step(sm), step(st)), `story ${sr.id}: step`);
    }, isStoryEdited);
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
      const edited = [inMine, inTheirs].some((s) => s && !same({ ...s, id: 0 }, { ...before, id: 0 }));
      const isThere = (r.backbone ?? []).some((a) => a.steps.some((s) => s.id === before.id));
      if ((inMine && inTheirs) || edited) assert(isThere, `step ${before.name} is lost`);
    }
  }
}
