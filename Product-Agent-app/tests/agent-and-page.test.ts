import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { ProductLine, Story } from '../app/lib/schemas';
import { sample } from './product-line';
import { openSandbox, type Sandbox } from './sandbox';

/** A coding agent writes to the store file while someone edits the same product line on the page. */

const toasts: string[] = [];
require.cache[require.resolve('../components/ui/toast')] = {
  exports: { showToast: ({ message }: { message: string }) => toasts.push(message) },
} as NodeJS.Module;

let box: Sandbox;
let page: typeof import('../app/lib/store');
let entityRoute: typeof import('../app/api/store/entity/[id]/route');
let isDown = false;
/** Runs once, right after the server answered a GET and before the page has the answer. */
let beforeReply: (() => Promise<void>) | null = null;
const realFetch = globalThis.fetch;

before(async () => {
  box = await openSandbox();
  const route = await import('../app/api/store/route');
  entityRoute = await import('../app/api/store/entity/[id]/route');
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    if (isDown) throw new Error('No connection');
    if (init?.method === 'POST') return route.POST(new Request('http://localhost/api/store', init));
    const reply = await route.GET();
    const late = beforeReply;
    beforeReply = null;
    await late?.();
    return reply;
  }) as typeof fetch;
  page = await import('../app/lib/store');
});
after(() => { globalThis.fetch = realFetch; return box?.close(); });

async function start(pl: ProductLine) {
  box.writeStore(pl);
  await state().hydrate();
  assert.equal(await page.flushSave(), true);
  toasts.length = 0;
}
beforeEach(async () => {
  box.writeLinks({});
  await start(sample());
});

const state = () => page.useAppStore.getState();
const onPage = () => state().productLines.shop;
const onDisk = () => (JSON.parse(box.storeText()) as Record<string, ProductLine>).shop;
const agentWrites = async (id: string, patch: object) => {
  const reply = await entityRoute.PATCH(
    new Request('http://localhost', { method: 'PATCH', body: JSON.stringify(patch) }),
    { params: Promise.resolve({ id }) },
  );
  assert.equal(reply.status, 200);
};
const story = (id: string, title: string): Story => ({ id, title } as Story);

test('an edit on the page keeps what the agent wrote to another item', async () => {
  await agentWrites('sol2', { title: 'Written by the agent' });
  state().updateEntity('opp2', { title: 'Edited on the page' });
  assert.equal(await page.flushSave(), true);
  for (const pl of [onDisk(), onPage()]) {
    assert.equal(pl.entities.opp2.title, 'Edited on the page');
    assert.equal(pl.entities.sol2.title, 'Written by the agent');
  }
  assert.deepEqual(toasts, []);
});

test('both changed the same item, in different fields', async () => {
  await agentWrites('sol2', { description: 'From the agent' });
  state().updateEntity('sol2', { title: 'From the page' });
  await page.flushSave();
  assert.deepEqual([onDisk().entities.sol2.title, onDisk().entities.sol2.description], ['From the page', 'From the agent']);
  assert.deepEqual(toasts, []);
});

test('both changed the same field: the page keeps its own, says so, and keeps the rest of the agent', async () => {
  await agentWrites('sol2', { title: 'From the agent' });
  await agentWrites('opp2', { description: 'Also from the agent' });
  state().updateEntity('sol2', { title: 'From the page' });
  await page.flushSave();
  assert.equal(onDisk().entities.sol2.title, 'From the page');
  assert.equal(onDisk().entities.opp2.description, 'Also from the agent');
  assert.equal(toasts.length, 1);
});

test('both added a story to the same solution', async () => {
  const before = onDisk().entities.sol2.stories ?? [];
  await agentWrites('sol2', { stories: [...before, story('story-90', 'By the agent')] });
  state().updateEntity('sol2', { stories: [...before, story('story-90', 'By the page')] });
  await page.flushSave();
  const stories = onDisk().entities.sol2.stories!.slice(before.length);
  assert.deepEqual(stories.map((s) => s.title).sort(), ['By the agent', 'By the page']);
  assert.equal(new Set(stories.map((s) => s.id)).size, 2);
});

test('a story the agent added under the old name of a persona follows the new name', async () => {
  const persona = state().productLines[state().currentProductLineId].personas![0];
  const before = onDisk().entities.sol2.stories ?? [];
  await agentWrites('sol2', { stories: [...before, { ...story('story-91', 'By the agent'), persona: persona.name }] });
  state().updatePersona(persona.id, { name: 'Renamed' });
  await page.flushSave();
  assert.equal(onDisk().entities.sol2.stories!.at(-1)!.persona, 'Renamed');
});

test('the agent writes again while the page is catching up', async () => {
  await agentWrites('sol2', { title: 'First' });
  beforeReply = () => agentWrites('sol2', { title: 'Second' });
  state().updateEntity('opp2', { title: 'Edited on the page' });
  assert.equal(await page.flushSave(), true);
  assert.deepEqual([onDisk().entities.opp2.title, onDisk().entities.sol2.title], ['Edited on the page', 'Second']);
});

test('an edit made while the page is reloading stays', async () => {
  await agentWrites('sol2', { title: 'Written by the agent' });
  beforeReply = async () => state().updateEntity('opp2', { title: 'Edited during the reload' });
  await state().hydrate();
  await page.flushSave();
  for (const pl of [onDisk(), onPage()]) {
    assert.deepEqual([pl.entities.opp2.title, pl.entities.sol2.title], ['Edited during the reload', 'Written by the agent']);
  }
});

test('settings of this computer are combined too', async () => {
  const disk = JSON.parse(box.storeText()) as Record<string, ProductLine>;
  disk.shop.settings = { ...disk.shop.settings, codebasePath: 'C:/by-agent' };
  disk.shop.entities.sol2.title = 'Written outside';
  box.writeStore(disk.shop);
  state().updateEntity('opp2', { title: 'Edited on the page' });
  await page.flushSave();
  assert.equal(onDisk().settings.codebasePath, 'C:/by-agent');
  assert.equal(onDisk().entities.sol2.title, 'Written outside');
});

test('a product line made after a failed load leaves the others alone', async () => {
  // A page that has just been opened
  delete require.cache[require.resolve('../app/lib/store')];
  const fresh = module.require('../app/lib/store') as typeof page;
  assert.notEqual(fresh.useAppStore, page.useAppStore);
  isDown = true;
  await fresh.useAppStore.getState().hydrate();
  isDown = false;
  fresh.useAppStore.getState().addProductLine({ ...sample(), id: 'new', name: 'New' });
  assert.equal(await fresh.flushSave(), true);
  assert.deepEqual(Object.keys(JSON.parse(box.storeText())).sort(), ['new', 'shop']);
});

const agentAttaches = async (metricId: string, title: string) => {
  const route = await import('../app/api/store/product-line/[id]/metric/[metricId]/outcome/route');
  const reply = await route.POST(
    new Request('http://localhost', { method: 'POST', body: JSON.stringify({ title }) }),
    { params: Promise.resolve({ id: 'shop', metricId }) },
  );
  assert.equal(reply.status, 200);
};

test('an outcome from both sides on one metric costs neither side its other changes', async () => {
  await agentAttaches('m-free', 'Outcome of the agent');
  await agentWrites('sol2', { title: 'Written by the agent' });
  state().createOutcomeForMetric('m-free', 'Outcome of the page');
  assert.equal(await page.flushSave(), true);
  for (const pl of [onDisk(), onPage()]) {
    const all = Object.values(pl.entities);
    assert.equal(pl.entities.sol2.title, 'Written by the agent');
    assert.equal(all.find((e) => e.title === 'Outcome of the page')?.metricId, 'm-free');
    // Still in the tree, for the person to give another metric
    const other = all.find((e) => e.title === 'Outcome of the agent');
    assert.ok(other && !other.metricId);
    assert.ok(pl.entities[other.parentId!].children.includes(other.id));
  }
  assert.equal(toasts.length, 1);
});

const agentMoves = async (metricId: string, parentMetricId: string) => {
  const route = await import('../app/api/store/product-line/[id]/metric/[metricId]/reparent/route');
  const reply = await route.POST(
    new Request('http://localhost', { method: 'POST', body: JSON.stringify({ parentMetricId }) }),
    { params: Promise.resolve({ id: 'shop', metricId }) },
  );
  assert.equal(reply.status, 200);
};

/** Every outcome sits under the outcome of the nearest metric above its own. */
async function bothTreesAgree(pl: ProductLine) {
  const { nearestOutcomeAncestor } = await import('../app/lib/metrics');
  for (const e of Object.values(pl.entities)) {
    if (e.metricId) assert.equal(e.parentId, nearestOutcomeAncestor(pl, e.metricId)?.id, e.id);
  }
}

// Without outcomes on them, with one on each, and with one on just one of the two
for (const [a, b] of [['m-side', 'm-free'], ['m-po1', 'm-po2'], ['m-side', 'm-po2'], ['m-po2', 'm-side']]) {
  test(`${a} and ${b} moved under each other keep the place the page gave them`, async () => {
    const parent = (pl: ProductLine, id: string) => pl.metrics.find((m) => m.id === id)?.parentMetricId;
    const before = parent(onDisk(), b);
    await agentMoves(b, a);
    await agentWrites('sol2', { title: 'Written by the agent' });
    state().reparentMetric(a, b);
    assert.equal(await page.flushSave(), true);
    assert.deepEqual([parent(onDisk(), a), parent(onDisk(), b)], [b, before]);
    assert.equal(onDisk().entities.sol2.title, 'Written by the agent');
    await bothTreesAgree(onDisk());
  });
}

test('a metric put back never closes another circle', async () => {
  await agentMoves('m-bo', 'm-side');
  await agentMoves('m-free', 'm-side');
  state().reparentMetric('m-side', 'm-free');
  assert.equal(await page.flushSave(), true);
  const { metrics } = onDisk();
  const above = (id: string) => metrics.find((m) => m.id === id)?.parentMetricId;
  assert.deepEqual(['m-side', 'm-free', 'm-bo'].map(above), ['m-free', 'm-bo', undefined]);
});

test('a Business Outcome of the page never ends up under a Product Outcome, and the agent keeps the rest', async () => {
  const disk = onDisk();
  disk.metrics.push({ ...disk.metrics.find((m) => m.id === 'm-free')!, id: 'm-top', name: 'On its own', parentMetricId: undefined });
  await start(disk);
  await agentMoves('m-top', 'm-po1');
  await agentWrites('sol2', { title: 'Written by the agent' });
  state().createOutcomeForMetric('m-top', 'Outcome of the page');
  assert.equal(await page.flushSave(), true);
  const outcome = Object.values(onDisk().entities).find((e) => e.title === 'Outcome of the page')!;
  assert.deepEqual([outcome.level, outcome.metricId, outcome.parentId], ['business_outcome', 'm-top', undefined]);
  assert.equal(onDisk().metrics.find((m) => m.id === 'm-top')?.parentMetricId, undefined);
  assert.equal(onDisk().entities.sol2.title, 'Written by the agent');
  await bothTreesAgree(onDisk());
});

test('a Product Outcome of the agent over a new Business Outcome of the page costs only its metric', async () => {
  const disk = onDisk();
  const free = disk.metrics.find((m) => m.id === 'm-free')!;
  disk.metrics.push({ ...free, id: 'm-top', parentMetricId: undefined }, { ...free, id: 'm-low', parentMetricId: 'm-top' });
  await start(disk);
  await agentMoves('m-top', 'm-bo');
  await agentAttaches('m-top', 'Outcome of the agent');
  await agentWrites('sol2', { title: 'Written by the agent' });
  state().createOutcomeForMetric('m-low', 'Outcome of the page');
  assert.equal(await page.flushSave(), true);
  const find = (title: string) => Object.values(onDisk().entities).find((e) => e.title === title)!;
  assert.deepEqual([find('Outcome of the page').metricId, find('Outcome of the agent').metricId], ['m-low', undefined]);
  assert.equal(onDisk().entities.sol2.title, 'Written by the agent');
  await bothTreesAgree(onDisk());
});

test('a story under a persona name that was not kept follows the persona', async () => {
  const disk = onDisk();
  disk.personas![0].name = 'Named by the agent';
  for (const e of Object.values(disk.entities)) for (const s of e.stories ?? []) s.persona = 'Named by the agent';
  disk.entities.sol2.stories = [{ ...story('story-1', 'New'), persona: 'Named by the agent' }];
  box.writeStore(disk);
  state().updatePersona('p1', { name: 'Named on the page' });
  assert.equal(await page.flushSave(), true);
  const names = Object.values(onDisk().entities).flatMap((e) => e.stories ?? []).map((s) => s.persona);
  assert.deepEqual([...new Set(names)], ['Named on the page']);
});
