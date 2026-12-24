/** Finishes many made-up pulls: two people each make a few edits, picked at random but the same on every run. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canParentMetric, getMetric, upsertDataPoint, activeOutcomeForMetric } from '../app/lib/metrics';
import type { EntityStatus, ProductLine } from '../app/lib/schemas';
import { brokenLinks } from '../app/lib/sharing/combine';
import { addStep, deleteStep, resolveBackbone, updateActivity, updateStep } from '../app/lib/story-backbone';
import { finishAndCheck } from './finish-checks';
import { add, attach, deleteItem, deleteMetric, deletePersona, item, moveMetric, sample, story, text } from './product-line';

const PAIRS = 1000;

/** Numbers from 0 up to 1, always the same ones for a seed. */
function numbers(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One edit the app allows, somewhere in the tree. Both people pick from the same small set, so they often meet. */
function editAtRandom(pl: ProductLine, next: () => number, who: string) {
  const one = <T>(list: T[]): T => list[Math.floor(next() * list.length)];
  const word = () => `${who}${Math.floor(next() * 1000)}`;
  const entity = one(Object.values(pl.entities));
  const solution = pl.entities.sol1;
  const metric = one(pl.metrics);
  const steps = solution ? resolveBackbone(solution).flatMap((a) => a.steps) : [];
  const edits: (() => void)[] = [
    () => { entity.title = word(); },
    () => { entity.description = word(); },
    () => {
      entity.status = one<EntityStatus>(['commit', 'done', 'dropped']);
      entity.statusHistory!.push({ status: entity.status, date: `2026-02-0${1 + Math.floor(next() * 9)}` });
    },
    () => deleteItem(pl, entity.id),
    () => add(pl, item(word(), 'solution', word(), one(['opp1', 'opp2']))),
    () => add(pl, item(word(), 'assumption', word(), one(['sol1', 'sol2']))),
    () => {
      const [from, to] = [one(['sol1', 'sol2']), one(['opp1', 'opp2'])];
      const parent = pl.entities[pl.entities[from].parentId!];
      if (!pl.entities[to]) return;
      parent.children = parent.children.filter((c) => c !== from);
      pl.entities[from].parentId = to;
      pl.entities[to].children.push(from);
    },
    () => { (one(entity.blocks) as { content: string }).content = word(); },
    () => { entity.blocks.shift(); },
    () => { entity.blocks.reverse(); },
    () => { entity.blocks.push(text(word(), 'new', word())); },
    () => { entity.personaId = one(pl.personas!).id; },
    () => deletePersona(pl, one(pl.personas!).id),
    () => { one(pl.personas!).name = word(); },
    () => { metric.name = word(); },
    () => { metric.numericTarget = Math.floor(next() * 100); },
    () => upsertDataPoint(metric, '2026-03-02', Math.floor(next() * 100)),
    () => { metric.dataSeries = []; },
    () => deleteMetric(pl, metric.id),
    () => { const to = one([...pl.metrics.map((m) => m.id), undefined]); if (canParentMetric(pl, metric.id, to)) moveMetric(pl, metric.id, to); },
    () => { if (!activeOutcomeForMetric(pl, metric.id)) attach(pl, metric.id, word(), word()); },
    () => { entity.metricId = undefined; },
    () => { const s = one(solution.stories!); s.title = word(); },
    () => { const s = one(solution.stories!); s.context = word(); },
    () => { Object.assign(one(solution.stories!), { done: true, doneAt: '2026-02-02' }); },
    () => { solution.stories!.splice(Math.floor(next() * solution.stories!.length), 1); },
    () => { solution.stories!.push(story(`story-${1 + Math.max(0, ...solution.stories!.map((s) => Number(s.id.slice(6))))}`, word(), one(steps).name)); },
    () => { one(solution.stories!).task = one(steps).name; },
    () => { addStep(solution, { activity: 'Buy', name: one(['Scan', word()]), status: 'in_product' }); },
    () => { updateStep(solution, one(steps).id, { name: one(['Check out', word()]) }); },
    () => { deleteStep(solution, one(steps).id); },
    () => { updateActivity(solution, resolveBackbone(solution)[0].id, { name: one(['Order', word()]) }); },
    () => { pl.name = word(); },
    () => { (pl.blocks![0] as { content: string }).content = word(); },
  ];
  one(edits)();
}

function person(start: ProductLine, next: () => number, who: string): ProductLine {
  let pl = structuredClone(start);
  for (let left = 1 + Math.floor(next() * 5); left > 0; left--) {
    const tried = structuredClone(pl);
    try {
      editAtRandom(tried, next, who);
      if (brokenLinks(tried).length === 0) pl = tried;
    } catch {
      // What it wanted to edit is already gone
    }
  }
  return pl;
}

test(`${PAIRS} made-up pulls can be finished without losing anything`, () => {
  const start = sample();
  getMetric(start, 'm-po1')!.numericTarget = 5;
  upsertDataPoint(getMetric(start, 'm-po2')!, '2026-03-02', 1);
  let withClashes = 0;
  let refused = 0;
  const failures: string[] = [];
  for (let seed = 1; seed <= PAIRS; seed++) {
    const next = numbers(seed);
    const [mine, theirs] = [person(start, next, 'M'), person(start, next, 'T')];
    try {
      const finished = finishAndCheck(start, mine, theirs);
      if (!finished) refused++;
      else if (finished.settled.length > 0) withClashes++;
    } catch (err) {
      failures.push(`seed ${seed}: ${err instanceof Error ? err.message : err}`);
    }
  }
  assert.deepEqual(failures.slice(0, 40), [], `${failures.length} of ${PAIRS} failed`);
  assert(withClashes > PAIRS / 8, `only ${withClashes} had clashes`);
  assert(refused < PAIRS / 10, `${refused} could not be finished`);
});
