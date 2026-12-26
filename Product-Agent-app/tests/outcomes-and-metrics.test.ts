/** Outcomes and the metrics they work on, through the page's store and the routes a coding agent uses. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { openSandbox, type Sandbox } from './sandbox';
import type { ProductLine } from '../app/lib/schemas';
import { add, item, sample } from './product-line';

const warnings: string[] = [];
require.cache[require.resolve('../components/ui/toast')] = {
  exports: { showToast: ({ message }: { message: string }) => warnings.push(message) },
} as NodeJS.Module;

let box: Sandbox;
let page: typeof import('../app/lib/store');
let access: typeof import('../app/lib/storeAccess');

before(async () => {
  box = await openSandbox();
  page = await import('../app/lib/store');
  access = await import('../app/lib/storeAccess');
});
after(() => box.close());
beforeEach(() => { warnings.length = 0; });

const app = () => page.useAppStore.getState();
const shop = () => app().productLines.shop;
const metric = (pl: ProductLine, id: string) => pl.metrics.find((m) => m.id === id)!;

/** po1 is finished, and po3 is now being worked on for the same metric, with a target. */
function withFinishedOutcome() {
  const pl = sample();
  pl.entities.po1.status = 'done';
  add(pl, { ...item('po3', 'product_outcome', 'Even more repeat orders', 'bo'), metricId: 'm-po1' });
  Object.assign(metric(pl, 'm-po1'), { numericTarget: 40, endDate: '2026-12-31' });
  return pl;
}
function show(pl: ProductLine) {
  page.useAppStore.setState({ productLines: { shop: pl }, currentProductLineId: 'shop', isHydrated: false });
}

test('deleting a finished outcome keeps the target of the one being worked on', () => {
  show(withFinishedOutcome());
  app().deleteEntity('po1');
  assert.equal(metric(shop(), 'm-po1').numericTarget, 40);
  app().deleteEntity('po3');
  assert.equal(metric(shop(), 'm-po1').numericTarget, undefined);
});

test('detaching a finished outcome keeps the target of the one being worked on', () => {
  show(withFinishedOutcome());
  app().detachOutcome('po1');
  assert.equal(metric(shop(), 'm-po1').numericTarget, 40);
  app().detachOutcome('po3');
  assert.equal(metric(shop(), 'm-po1').numericTarget, undefined);
});

test('a coding agent deleting a finished outcome keeps that target too', () => {
  const pl = withFinishedOutcome();
  Object.assign(pl.entities.po1, { blocks: [], children: [] });
  access.deleteEntity({ shop: pl }, 'po1');
  assert.equal(metric(pl, 'm-po1').numericTarget, 40);
});

test('a finished outcome cannot be reopened while its metric has another one', () => {
  show(withFinishedOutcome());
  app().setEntityStatus('po1', 'explore');
  assert.equal(shop().entities.po1.status, 'done');
  assert.equal(warnings.length, 1);
  app().setEntityStatus('po3', 'dropped');
  app().setEntityStatus('po1', 'explore');
  assert.equal(shop().entities.po1.status, 'explore');
});

test('deleting the metric of a business outcome keeps its product outcomes under it', () => {
  show(sample());
  app().removeMetric('m-bo');
  assert.deepEqual(shop().tree.rootChildren, ['bo']);
  assert.deepEqual(shop().entities.bo.children, ['po1', 'po2']);
  // Nor does deleting an unrelated metric move them later
  app().removeMetric('m-side');
  assert.deepEqual(shop().tree.rootChildren, ['bo']);
});

test('a status changed by a coding agent is added to the history', () => {
  const entity = sample().entities.sol1;
  access.patchEntity(entity, { status: 'done' });
  assert.deepEqual(entity.statusHistory!.map((h) => h.status), ['explore', 'done']);
  access.patchEntity(entity, { status: 'done', title: 'Same status' });
  assert.equal(entity.statusHistory!.length, 2);
});

test('a paused metric stays in the metric tree while something active sits under it', async () => {
  const { focusFamilyIds, getMetric, metricIdsInTree } = await import('../app/lib/metrics');
  const pl = sample();
  const pause = (id: string) => { getMetric(pl, id)!.status = 'paused'; };
  pause('m-bo');
  assert.deepEqual([...metricIdsInTree(pl)].sort(), ['m-bo', 'm-free', 'm-po1', 'm-po2', 'm-side']);
  assert.deepEqual([...focusFamilyIds(pl, 'm-po1')].sort(), ['m-bo', 'm-po1']);
  ['m-free', 'm-po1', 'm-po2'].forEach(pause);
  assert.deepEqual([...metricIdsInTree(pl)], ['m-side']);
});
