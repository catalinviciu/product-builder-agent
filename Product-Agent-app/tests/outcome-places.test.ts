import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachBlockedBecause, canParentMetric, levelForMetric, nearestOutcomeAncestor, placeOutcome, syncOutcomeParentage } from '../app/lib/metrics';
import type { Entity, EntityLevel, Metric, ProductLine } from '../app/lib/schemas';

const metric = (id: string, parentMetricId?: string) => ({ id, name: id, parentMetricId, status: 'active', dataSeries: [] }) as unknown as Metric;
const outcome = (id: string, level: EntityLevel, metricId?: string, parentId?: string, children: string[] = []) =>
  ({ id, level, title: id, status: 'explore', metricId, parentId, children, blocks: [] }) as unknown as Entity;
const line = (metrics: Metric[], entities: Entity[]) => ({
  metrics,
  entities: Object.fromEntries(entities.map((e) => [e.id, e])),
  tree: { rootChildren: entities.filter((e) => !e.parentId).map((e) => e.id) },
}) as unknown as ProductLine;

test('a metric with a business outcome somewhere below it can not go under a product outcome', () => {
  const pl = line([metric('top'), metric('plain'), metric('below', 'plain')], [outcome('po', 'product_outcome', 'top'), outcome('bo', 'business_outcome', 'below')]);
  assert.equal(canParentMetric(pl, 'plain', 'top'), false);
  assert.equal(canParentMetric(pl, 'top', 'plain'), true);
});

test('an outcome only goes on a metric where its level fits', () => {
  const pl = line([metric('a'), metric('b', 'a'), metric('c', 'b')], [outcome('po', 'product_outcome', 'a'), outcome('bo', 'business_outcome')]);
  assert.match(attachBlockedBecause(pl, 'c', pl.entities.bo) ?? '', /Business Outcome can't go here/);
  const other = line([metric('a'), metric('b', 'a')], [outcome('bo', 'business_outcome', 'b'), outcome('po', 'product_outcome')]);
  assert.match(attachBlockedBecause(other, 'a', other.entities.po) ?? '', /Product Outcome can't go here/);
  assert.equal(attachBlockedBecause(other, 'a', outcome('bo2', 'business_outcome')), undefined);
});

test('a new outcome between two business outcomes is a business outcome', () => {
  const pl = line([metric('a'), metric('b', 'a'), metric('c', 'b')], [outcome('top', 'business_outcome', 'a', undefined, ['low']), outcome('low', 'business_outcome', 'c', 'top')]);
  assert.equal(levelForMetric(pl, 'b'), 'business_outcome');
});

test('an outcome that moves under one of its own children stays in the tree', () => {
  // "upper" had let go of its metric, and "lower" was still under it
  const pl = line([metric('a'), metric('b', 'a')], [
    outcome('bo', 'business_outcome', undefined, undefined, ['upper']),
    outcome('upper', 'product_outcome', 'b', 'bo', ['lower']),
    outcome('lower', 'product_outcome', 'a', 'upper'),
  ]);
  placeOutcome(pl, pl.entities.upper, nearestOutcomeAncestor(pl, 'b')?.id);
  syncOutcomeParentage(pl, 'b');
  assert.deepEqual(pl.entities.bo.children, ['lower']);
  assert.deepEqual(pl.entities.lower.children, ['upper']);
  assert.deepEqual(pl.entities.upper.children, []);
  assert.equal(pl.entities.lower.parentId, 'bo');
});
