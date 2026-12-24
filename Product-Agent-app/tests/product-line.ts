/** A small made-up product line, and the edits the app can make to it. Used by the tests. */
import assert from 'node:assert/strict';
import {
  activeOutcomeForMetric, createMetric, getChildMetrics, getMetric, nearestOutcomeAncestor, placeOutcome,
  canParentMetric, syncOutcomeParentage, outcomesForMetric,
} from '../app/lib/metrics';
import { DEFAULT_PRODUCT_LINE_SETTINGS, type Block, type Entity, type EntityLevel, type ProductLine, type Story } from '../app/lib/schemas';
import { addStep } from '../app/lib/story-backbone';

export type Edit = (pl: ProductLine) => void;

// ── A small product line ──────────────────────────────────────────────────

export const text = (id: string, label: string, content: string): Block => ({ id, type: 'accordion', label, content });

export function item(id: string, level: EntityLevel, title: string, parentId?: string): Entity {
  return {
    id, level, title, icon: 'Target', description: `About ${title}`, status: 'explore', parentId, children: [],
    statusHistory: [{ status: 'explore', date: '2026-01-05' }],
    blocks: ['one', 'two', 'three'].map((n) => text(`${id}-${n}`, n, `${title} ${n}`)),
  };
}

export function story(id: string, title: string, task = 'Pay'): Story {
  return { id, title, persona: 'Shopper', activity: 'Buy', task, iteration: { kind: 'ws', label: 'First' }, context: `Why ${title}`, taskType: 'user' };
}

export function add(pl: ProductLine, entity: Entity) {
  pl.entities[entity.id] = entity;
  (entity.parentId ? pl.entities[entity.parentId].children : pl.tree.rootChildren).push(entity.id);
}

export function sample(): ProductLine {
  const pl: ProductLine = {
    id: 'shop', name: 'Shop', description: 'A shop', status: 'active', schemaVersion: 2, codePath: '',
    settings: structuredClone(DEFAULT_PRODUCT_LINE_SETTINGS),
    personas: [{ id: 'p1', name: 'Shopper', description: 'Buys' }, { id: 'p2', name: 'Courier', description: 'Delivers' }],
    blocks: [text('pl-1', 'Job', 'Shop faster')],
    tree: { title: 'Shop', description: 'A shop', rootChildren: [] },
    entities: {},
    metrics: [],
  };
  const metric = (id: string, name: string, parentMetricId?: string) =>
    pl.metrics.push({ ...createMetric(id, { name, metricType: 'product', parentMetricId }), createdAt: '2026-01-05' });
  metric('m-bo', 'Revenue');
  metric('m-po1', 'Repeat orders', 'm-bo');
  metric('m-po2', 'Basket size', 'm-bo');
  metric('m-free', 'App opens', 'm-bo');
  metric('m-side', 'Support calls');
  add(pl, { ...item('bo', 'business_outcome', 'Grow revenue'), metricId: 'm-bo' });
  add(pl, { ...item('po1', 'product_outcome', 'More repeat orders', 'bo'), metricId: 'm-po1' });
  add(pl, { ...item('po2', 'product_outcome', 'Bigger baskets', 'bo'), metricId: 'm-po2' });
  add(pl, { ...item('opp1', 'opportunity', 'I forget what I bought', 'po1'), personaId: 'p1' });
  add(pl, item('opp2', 'opportunity', 'I miss offers', 'po1'));
  add(pl, item('sol1', 'solution', 'Reorder in one tap', 'opp1'));
  add(pl, item('sol2', 'solution', 'Weekly list', 'opp1'));
  add(pl, item('asm1', 'assumption', 'People reorder', 'sol1'));
  pl.entities.sol1.stories = [story('story-1', 'Reorder'), story('story-2', 'See past orders', 'Look back')];
  addStep(pl.entities.sol1, { activity: 'Buy', name: 'Ask a friend', status: 'manual', description: 'By phone' });
  return pl;
}

// ── Edits, done the way the app does them ─────────────────────────────────

export function deleteItem(pl: ProductLine, id: string) {
  const entity = pl.entities[id];
  for (const child of [...entity.children]) deleteItem(pl, child);
  const metric = entity.metricId && getMetric(pl, entity.metricId);
  if (metric) delete metric.numericTarget;
  delete pl.entities[id];
  if (entity.parentId) pl.entities[entity.parentId].children = pl.entities[entity.parentId].children.filter((c) => c !== id);
  else pl.tree.rootChildren = pl.tree.rootChildren.filter((c) => c !== id);
}

export function moveMetric(pl: ProductLine, id: string, parent: string | undefined) {
  assert(canParentMetric(pl, id, parent), 'the check itself makes a move the app refuses');
  getMetric(pl, id)!.parentMetricId = parent;
  syncOutcomeParentage(pl, id);
}

export function deleteMetric(pl: ProductLine, id: string) {
  const metric = getMetric(pl, id)!;
  for (const child of getChildMetrics(pl, id)) child.parentMetricId = metric.parentMetricId;
  for (const outcome of outcomesForMetric(pl, id)) outcome.metricId = undefined;
  pl.metrics = pl.metrics.filter((m) => m.id !== id);
  for (const root of pl.metrics.filter((m) => !m.parentMetricId)) syncOutcomeParentage(pl, root.id);
}

export function attach(pl: ProductLine, metricId: string, id: string, title: string) {
  assert(!activeOutcomeForMetric(pl, metricId));
  const above = nearestOutcomeAncestor(pl, metricId);
  const entity = { ...item(id, above ? 'product_outcome' : 'business_outcome', title), metricId };
  pl.entities[id] = entity;
  placeOutcome(pl, entity, above?.id);
  pl.tree.rootChildren = pl.tree.rootChildren.filter((r) => r !== id || !above);
  if (!above && !pl.tree.rootChildren.includes(id)) pl.tree.rootChildren.push(id);
  syncOutcomeParentage(pl, metricId);
}

export function deletePersona(pl: ProductLine, id: string) {
  for (const e of Object.values(pl.entities)) if (e.personaId === id) e.personaId = undefined;
  pl.personas = pl.personas!.filter((p) => p.id !== id);
}
