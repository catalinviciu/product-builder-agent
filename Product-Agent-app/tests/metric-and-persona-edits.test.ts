import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { valuesKept } from '../app/lib/metrics';
import type { Metric, ProductLine } from '../app/lib/schemas';
import { sample } from './product-line';
import { openSandbox, type Sandbox } from './sandbox';

let box: Sandbox;
let page: typeof import('../app/lib/store');
let route: typeof import('../app/api/store/product-line/[id]/metric/[metricId]/route');
const realFetch = globalThis.fetch;
before(async () => {
  box = await openSandbox();
  globalThis.fetch = async () => Response.json({ ok: true, mtime: 1 });
  page = await import('../app/lib/store');
  route = await import('../app/api/store/product-line/[id]/metric/[metricId]/route');
});
after(() => { globalThis.fetch = realFetch; return box?.close(); });

/** Values written before the app lined dates up with the period: two in one week. */
const VALUES = [{ date: '2026-03-03', value: 4 }, { date: '2026-03-05', value: 6 }, { date: '2026-04-06', value: 9 }];
const metric = (over: Partial<Metric> = {}): Metric =>
  ({ id: 'm-test', name: 'Orders', metricType: 'product', status: 'active', frequency: 'weekly', valueFormat: 'number', dataSeries: structuredClone(VALUES), ...over }) as Metric;

let pl: ProductLine;
beforeEach(() => {
  pl = sample();
  pl.metrics.push(metric());
  show();
});
const show = () => page.useAppStore.setState({ productLines: { shop: structuredClone(pl) }, currentProductLineId: 'shop', isHydrated: false });
const now = () => page.useAppStore.getState().productLines.shop;
const shown = () => now().metrics.find((m) => m.id === 'm-test')!;

test('renaming a metric leaves its values alone', () => {
  // The form always sends every field
  page.useAppStore.getState().updateMetric('m-test', { name: 'Orders placed', frequency: 'weekly' });
  assert.equal(shown().name, 'Orders placed');
  assert.deepEqual(shown().dataSeries, VALUES);
});

test('renaming a metric through the API leaves its values alone', async () => {
  box.writeStore(pl);
  const reply = await route.PATCH(
    new Request('http://localhost', { method: 'PATCH', body: JSON.stringify({ name: 'Orders placed', frequency: 'weekly' }) }),
    { params: Promise.resolve({ id: 'shop', metricId: 'm-test' }) },
  );
  assert.equal(reply.status, 200);
  const saved = (JSON.parse(box.storeText()) as Record<string, ProductLine>).shop.metrics.find((m) => m.id === 'm-test')!;
  assert.deepEqual([saved.name, saved.dataSeries], ['Orders placed', VALUES]);
});

test('a longer frequency keeps the last value of each period', () => {
  assert.deepEqual([valuesKept(metric(), 'monthly'), valuesKept(metric(), 'weekly')], [2, 3]);
  page.useAppStore.getState().updateMetric('m-test', { frequency: 'monthly' });
  assert.deepEqual(shown().dataSeries, [{ date: '2026-03-01', value: 6 }, { date: '2026-04-01', value: 9 }]);
});

test('the main persona is not a secondary one as well', () => {
  const { assignPersona, assignSecondaryPersonas } = page.useAppStore.getState();
  assignPersona('opp2', 'p-a');
  assignSecondaryPersonas('opp2', ['p-b', 'p-c']);
  assignPersona('opp2', 'p-b');
  assert.deepEqual([now().entities.opp2.personaId, now().entities.opp2.secondaryPersonaIds], ['p-b', ['p-c']]);
});

test('a renamed persona keeps its stories and story map steps', () => {
  const [id, solution] = Object.entries(pl.entities).find(([, e]) => (e.stories?.length ?? 0) > 1)!;
  solution.backbone = [{ id: 'activity-9', name: 'Pay', steps: [{ id: 'step-9', name: 'Pay by card', status: 'manual', persona: 'Shopper' }] }];
  solution.stories![0].persona = 'Courier';
  show();
  page.useAppStore.getState().updatePersona('p1', { name: 'Buyer' });
  const after = now().entities[id];
  assert.equal(after.stories![0].persona, 'Courier');
  assert.ok(after.stories!.slice(1).every((s) => s.persona === 'Buyer'));
  assert.equal(after.backbone![0].steps[0].persona, 'Buyer');
});
