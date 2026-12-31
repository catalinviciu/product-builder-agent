import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { nearestOutcomeAncestor } from '../app/lib/metrics';
import type { EntityLevel, ProductLine } from '../app/lib/schemas';
import { add, item, sample } from './product-line';
import { openSandbox, type Sandbox } from './sandbox';

/** A coding agent moves items to other parents. */

let box: Sandbox;
let page: typeof import('../app/lib/store');
let moveRoute: typeof import('../app/api/store/entity/[id]/move/route');
const realFetch = globalThis.fetch;

before(async () => {
  box = await openSandbox();
  const route = await import('../app/api/store/route');
  moveRoute = await import('../app/api/store/entity/[id]/move/route');
  globalThis.fetch = (async (_url: string, init?: RequestInit) =>
    init?.method === 'POST' ? route.POST(new Request('http://localhost/api/store', init)) : route.GET()) as typeof fetch;
  page = await import('../app/lib/store');
});
after(() => { globalThis.fetch = realFetch; return box?.close(); });

/** The sample with one more business outcome, and one item of every level in a second branch. */
function start(edit: (pl: ProductLine) => void = () => {}) {
  const pl = sample();
  pl.metrics.push({ ...pl.metrics[0], id: 'm-bo2', name: 'Costs' });
  add(pl, { ...item('bo2', 'business_outcome', 'Lower costs'), metricId: 'm-bo2' });
  add(pl, item('opp3', 'opportunity', 'Baskets are hard to share', 'po2'));
  add(pl, item('sol3', 'solution', 'Shared basket', 'opp3'));
  add(pl, item('asm3', 'assumption', 'People share', 'sol3'));
  add(pl, item('test1', 'test', 'Ask five people', 'asm1'));
  edit(pl);
  box.writeStore(pl);
  return pl;
}
beforeEach(() => { box.writeLinks({}); start(); });

const onDisk = () => (JSON.parse(box.storeText()) as Record<string, ProductLine>).shop;
const move = async (id: string, parentId: unknown) => {
  const reply = await moveRoute.POST(
    new Request('http://localhost', { method: 'POST', body: JSON.stringify({ parentId }) }),
    { params: Promise.resolve({ id }) },
  );
  return { status: reply.status, ...(await reply.json()) };
};
const moves = async (id: string, parentId: string | null) => {
  const reply = await move(id, parentId);
  assert.equal(reply.status, 200, reply.error);
  assertSound(onDisk());
  return reply.data;
};
const refuses = async (id: string, parentId: unknown, status: number, reason: RegExp) => {
  const before = box.storeText();
  const reply = await move(id, parentId);
  assert.equal(reply.status, status);
  assert.match(reply.error, reason);
  assert.equal(box.storeText(), before, 'a refused move changes nothing');
};

/** Every item is listed once, under the parent it names, and the two trees agree. */
function assertSound(pl: ProductLine) {
  const listed = [pl.tree.rootChildren.map((id) => [id, undefined]), ...Object.values(pl.entities).map((e) => e.children.map((id) => [id, e.id]))].flat();
  assert.deepEqual(listed.map(([id]) => id).sort(), Object.keys(pl.entities).sort());
  for (const [id, parentId] of listed) assert.equal(pl.entities[id!].parentId, parentId, id);
  for (const e of Object.values(pl.entities)) {
    const above = e.metricId && nearestOutcomeAncestor(pl, e.metricId)?.id;
    if (above) assert.equal(e.parentId, above, e.id);
  }
}

for (const [id, from, to] of [['opp1', 'po1', 'po2'], ['sol1', 'opp1', 'opp3'], ['asm1', 'sol1', 'sol3'], ['test1', 'asm1', 'asm3']]) {
  test(`${id} moves to another parent and takes everything along`, async () => {
    const before = onDisk();
    assert.deepEqual(await moves(id, to), { id, title: before.entities[id].title, level: before.entities[id].level, parentId: to, alsoMoved: [] });
    const now = onDisk();
    assert.equal(now.entities[to].children.at(-1), id);
    assert(!now.entities[from].children.includes(id));
    // Nothing else is different
    before.entities[id].parentId = to;
    before.entities[from].children = before.entities[from].children.filter((c) => c !== id);
    before.entities[to].children.push(id);
    assert.deepEqual(now, before);
  });
}

test('an outcome takes its metric, and what is under both, along', async () => {
  await moves('po1', 'bo2');
  const pl = onDisk();
  assert.equal(pl.metrics.find((m) => m.id === 'm-po1')?.parentMetricId, 'm-bo2');
  assert.deepEqual([pl.entities.bo2.children, pl.entities.po1.children], [['po1'], ['opp1', 'opp2']]);

  await moves('po2', 'po1');
  assert.equal(onDisk().metrics.find((m) => m.id === 'm-po2')?.parentMetricId, 'm-po1');
  await moves('po1', 'bo');
  assert.deepEqual([onDisk().entities.po2.parentId, onDisk().entities.bo2.children], ['po1', []]);
});

test('a finished outcome on the same metric moves too, and the reply says so', async () => {
  start((pl) => add(pl, { ...item('old', 'product_outcome', 'Finished one', 'bo'), metricId: 'm-po1', status: 'done' }));
  assert.deepEqual((await moves('po1', 'bo2')).alsoMoved, [{ id: 'old', title: 'Finished one' }]);
  assert.equal(onDisk().entities.old.parentId, 'bo2');
  // The metric tree has no way to show anything under the finished one
  await refuses('po2', 'old', 400, /Move it under "More repeat orders" instead/);
});

test('outcomes without a metric move too', async () => {
  start((pl) => { pl.entities.bo2.metricId = undefined; });
  await moves('po1', 'bo2');
  assert.deepEqual([onDisk().entities.po1.parentId, onDisk().metrics.find((m) => m.id === 'm-po1')?.parentMetricId], ['bo2', undefined]);

  start((pl) => { pl.entities.po1.metricId = undefined; });
  await moves('po1', 'bo2');
  assert.deepEqual([onDisk().entities.po1.parentId, onDisk().entities.po1.children], ['bo2', ['opp1', 'opp2']]);
});

test('moving to the parent it already has changes nothing, also with a plain metric in between', async () => {
  start((pl) => { pl.metrics.find((m) => m.id === 'm-po1')!.parentMetricId = 'm-free'; });
  const before = onDisk();
  await moves('po1', 'bo');
  await moves('bo', null);
  assert.deepEqual(onDisk(), before);
});

test('only a parent one level up is allowed', async () => {
  const example: Record<EntityLevel, string> = { business_outcome: 'bo2', product_outcome: 'po2', opportunity: 'opp3', solution: 'sol3', assumption: 'asm3', test: 'test1' };
  const allowed = ['product_outcome>business_outcome', 'product_outcome>product_outcome', 'opportunity>product_outcome', 'solution>opportunity', 'assumption>solution', 'test>assumption'];
  const movers: Record<EntityLevel, string> = { business_outcome: 'bo', product_outcome: 'po1', opportunity: 'opp1', solution: 'sol1', assumption: 'asm1', test: 'test1' };
  for (const [level, id] of Object.entries(movers)) {
    for (const [parentLevel, parentId] of Object.entries(example)) {
      if (!allowed.includes(`${level}>${parentLevel}`)) await refuses(id, parentId, 400, /cannot have/);
    }
    if (level !== 'business_outcome') await refuses(id, null, 400, /Top-level entities must be business_outcome/);
  }
});

test('an outcome never goes under itself or something below it', async () => {
  await moves('po2', 'po1');
  await refuses('po1', 'po2', 400, /sits under it/);
  await refuses('po1', 'po1', 400, /itself/);
});

test('an unknown item, an unknown parent, another product line and a missing parentId are refused', async () => {
  await refuses('nope', 'po1', 404, /Entity not found/);
  await refuses('opp1', 'nope', 404, /Parent entity not found/);
  for (const parentId of [undefined, '', 5]) await refuses('opp1', parentId, 400, /parentId must be/);
  const other = { ...sample(), id: 'other' };
  other.entities = { 'other-po': { ...item('other-po', 'product_outcome', 'Elsewhere') } };
  const store = { ...JSON.parse(box.storeText()), other };
  const { writeStore } = await import('../app/lib/storeAccess');
  await writeStore(store);
  await refuses('opp1', 'other-po', 400, /another product line/);
});

test('an edit on an open page keeps the move, and the move keeps the edit', async () => {
  const state = () => page.useAppStore.getState();
  await state().hydrate();
  assert.equal(await page.flushSave(), true);
  await moves('opp1', 'po2');
  await moves('po1', 'bo2');
  state().updateEntity('opp1', { title: 'Edited on the page' });
  state().updateEntity('opp2', { title: 'Edited too' });
  assert.equal(await page.flushSave(), true);
  for (const pl of [onDisk(), state().productLines.shop]) {
    assertSound(pl);
    assert.deepEqual([pl.entities.opp1.title, pl.entities.opp1.parentId], ['Edited on the page', 'po2']);
    assert.deepEqual([pl.entities.opp2.title, pl.entities.po1.parentId], ['Edited too', 'bo2']);
  }
});
