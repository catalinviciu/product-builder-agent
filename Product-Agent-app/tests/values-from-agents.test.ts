import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { ProductLine } from '../app/lib/schemas';
import { sample } from './product-line';
import { openSandbox, type Sandbox } from './sandbox';

/** Values from a coding agent that the page can't show are turned down, and nothing is saved. */

let box: Sandbox;
let entity: typeof import('../app/api/store/entity/[id]/route');
let entities: typeof import('../app/api/store/entity/route');
let story: typeof import('../app/api/store/entity/[id]/story/[storyId]/route');
let metrics: typeof import('../app/api/store/product-line/[id]/metric/route');
let metric: typeof import('../app/api/store/product-line/[id]/metric/[metricId]/route');
let value: typeof import('../app/api/store/product-line/[id]/metric/[metricId]/value/route');
before(async () => {
  box = await openSandbox();
  entity = await import('../app/api/store/entity/[id]/route');
  entities = await import('../app/api/store/entity/route');
  story = await import('../app/api/store/entity/[id]/story/[storyId]/route');
  metrics = await import('../app/api/store/product-line/[id]/metric/route');
  metric = await import('../app/api/store/product-line/[id]/metric/[metricId]/route');
  value = await import('../app/api/store/product-line/[id]/metric/[metricId]/value/route');
});
beforeEach(() => box.writeStore(sample()));
after(() => box?.close());

const send = (method: string, body: object) => new Request('http://localhost', { method, body: JSON.stringify(body) });
const ctx = <T extends object>(params: T) => ({ params: Promise.resolve(params) });
const saved = () => (JSON.parse(box.storeText()) as Record<string, ProductLine>).shop;

async function turnedDown(reply: Promise<Response>) {
  const text = box.storeText();
  assert.equal((await reply).status, 400);
  assert.equal(box.storeText(), text);
}

test('a day that does not exist is never saved on a metric', async () => {
  const id = saved().metrics[0].id;
  for (const day of ['2026-13-45', '2026-02-30', '31 Dec 2026', '2026-12-31T00:00:00Z']) {
    await turnedDown(value.POST(send('POST', { date: day, value: 3 }), ctx({ id: 'shop', metricId: id })));
    await turnedDown(metric.PATCH(send('PATCH', { endDate: day }), ctx({ id: 'shop', metricId: id })));
    await turnedDown(metrics.POST(send('POST', { name: 'New', startDate: day }), ctx({ id: 'shop' })));
  }
  const reply = await metric.PATCH(send('PATCH', { endDate: '2028-02-29' }), ctx({ id: 'shop', metricId: id }));
  assert.equal(reply.status, 200);
  assert.equal(saved().metrics[0].endDate, '2028-02-29');
});

test('an unknown status, an empty title and a score outside 1 to 10 are turned down', async () => {
  for (const patch of [{ status: 'in_progress' }, { status: 'toString' }, { title: ' ' }, { iceScore: { i: 12, c: 5, e: 5 } }, { iceScore: { i: 5 } }]) {
    await turnedDown(entity.PATCH(send('PATCH', patch), ctx({ id: 'sol2' })));
  }
  const parentId = saved().entities.sol2.parentId;
  await turnedDown(entities.POST(send('POST', { productLineId: 'shop', level: 'solution', parentId, title: 'New', status: 'todo' })));
  assert.equal((await entity.PATCH(send('PATCH', { status: 'explore', iceScore: { i: 1, c: 10, e: 5 } }), ctx({ id: 'sol2' }))).status, 200);
});

test('the main persona leaves the secondary ones', async () => {
  await entity.PATCH(send('PATCH', { personaId: 'p1', secondaryPersonaIds: ['p1', 'p2'] }), ctx({ id: 'sol2' }));
  assert.deepEqual(saved().entities.sol2.secondaryPersonaIds, ['p2']);
});

test('a story that is done keeps the day it was finished when it is marked done again', async () => {
  const pl = sample();
  const [id, solution] = Object.entries(pl.entities).find(([, e]) => e.stories?.length)!;
  const day = '2026-01-05T10:00:00.000Z';
  Object.assign(solution.stories![0], { done: true, doneAt: day });
  box.writeStore(pl);
  const mark = async (done: boolean) => {
    await story.PATCH(send('PATCH', { done }), ctx({ id, storyId: solution.stories![0].id }));
    return saved().entities[id].stories![0].doneAt;
  };
  assert.equal(await mark(true), day);
  assert.equal(await mark(false), undefined);
  assert.notEqual(await mark(true), undefined);
});

test('a persona that does not exist is never linked to an item', async () => {
  for (const patch of [{ personaId: 'nobody' }, { secondaryPersonaIds: ['p2', 'nobody'] }]) {
    await turnedDown(entity.PATCH(send('PATCH', patch), ctx({ id: 'opp1' })));
    await turnedDown(entities.POST(send('POST', { productLineId: 'shop', level: 'opportunity', title: 'New', parentId: 'po1', ...patch })));
  }
  assert.equal((await entity.PATCH(send('PATCH', { personaId: 'p2' }), ctx({ id: 'opp1' }))).status, 200);
  assert.equal(saved().entities.opp1.personaId, 'p2');
});

test('an item that already has an unknown persona can still be edited', async () => {
  const pl = saved();
  pl.entities.opp1.personaId = 'nobody';
  box.writeStore(pl);
  assert.equal((await entity.PATCH(send('PATCH', { title: 'Edited', personaId: 'nobody' }), ctx({ id: 'opp1' }))).status, 200);
});

test('an item that needs a parent is turned down without one', async () => {
  await turnedDown(entities.POST(send('POST', { productLineId: 'shop', level: 'opportunity', title: 'New' })));
});
