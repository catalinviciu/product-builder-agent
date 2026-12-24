/**
 * Checks the rules Pull uses to combine two versions of a product line.
 *
 *   npm run check:combine                      made-up product line
 *   npm run check:combine -- path/to/store.json  also every product line in that file (read only)
 *
 * No test framework is set up in this repo, so this is a plain script. It exits
 * with 1 when a check fails.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  activeOutcomeForMetric, createMetric, getChildMetrics, getMetric, nearestOutcomeAncestor, placeOutcome,
  canParentMetric, syncOutcomeParentage, outcomesForMetric, upsertDataPoint,
} from '../app/lib/metrics';
import { DEFAULT_PRODUCT_LINE_SETTINGS, type Block, type Entity, type EntityLevel, type ProductLine, type Story } from '../app/lib/schemas';
import { parseSharedFile } from '../app/lib/sharing/shared-file';
import { brokenLinks, combine } from '../app/lib/sharing/combine';
import { addStep, resolveBackbone, updateActivity, updateStep } from '../app/lib/story-backbone';

type Edit = (pl: ProductLine) => void;

// ── A small product line ──────────────────────────────────────────────────

const text = (id: string, label: string, content: string): Block => ({ id, type: 'accordion', label, content });

function item(id: string, level: EntityLevel, title: string, parentId?: string): Entity {
  return {
    id, level, title, icon: 'Target', description: `About ${title}`, status: 'explore', parentId, children: [],
    statusHistory: [{ status: 'explore', date: '2026-01-05' }],
    blocks: ['one', 'two', 'three'].map((n) => text(`${id}-${n}`, n, `${title} ${n}`)),
  };
}

function story(id: string, title: string, task = 'Pay'): Story {
  return { id, title, persona: 'Shopper', activity: 'Buy', task, iteration: { kind: 'ws', label: 'First' }, context: `Why ${title}`, taskType: 'user' };
}

function add(pl: ProductLine, entity: Entity) {
  pl.entities[entity.id] = entity;
  (entity.parentId ? pl.entities[entity.parentId].children : pl.tree.rootChildren).push(entity.id);
}

function sample(): ProductLine {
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

function deleteItem(pl: ProductLine, id: string) {
  const entity = pl.entities[id];
  for (const child of [...entity.children]) deleteItem(pl, child);
  const metric = entity.metricId && getMetric(pl, entity.metricId);
  if (metric) delete metric.numericTarget;
  delete pl.entities[id];
  if (entity.parentId) pl.entities[entity.parentId].children = pl.entities[entity.parentId].children.filter((c) => c !== id);
  else pl.tree.rootChildren = pl.tree.rootChildren.filter((c) => c !== id);
}

function moveMetric(pl: ProductLine, id: string, parent: string | undefined) {
  assert(canParentMetric(pl, id, parent), 'the check itself makes a move the app refuses');
  getMetric(pl, id)!.parentMetricId = parent;
  syncOutcomeParentage(pl, id);
}

function deleteMetric(pl: ProductLine, id: string) {
  const metric = getMetric(pl, id)!;
  for (const child of getChildMetrics(pl, id)) child.parentMetricId = metric.parentMetricId;
  for (const outcome of outcomesForMetric(pl, id)) outcome.metricId = undefined;
  pl.metrics = pl.metrics.filter((m) => m.id !== id);
  for (const root of pl.metrics.filter((m) => !m.parentMetricId)) syncOutcomeParentage(pl, root.id);
}

function attach(pl: ProductLine, metricId: string, id: string, title: string) {
  assert(!activeOutcomeForMetric(pl, metricId));
  const above = nearestOutcomeAncestor(pl, metricId);
  const entity = { ...item(id, above ? 'product_outcome' : 'business_outcome', title), metricId };
  pl.entities[id] = entity;
  placeOutcome(pl, entity, above?.id);
  pl.tree.rootChildren = pl.tree.rootChildren.filter((r) => r !== id || !above);
  if (!above && !pl.tree.rootChildren.includes(id)) pl.tree.rootChildren.push(id);
  syncOutcomeParentage(pl, metricId);
}

function deletePersona(pl: ProductLine, id: string) {
  for (const e of Object.values(pl.entities)) if (e.personaId === id) e.personaId = undefined;
  pl.personas = pl.personas!.filter((p) => p.id !== id);
}

// ── Running ───────────────────────────────────────────────────────────────

let passed = 0;
const failures: string[] = [];

function check(name: string, run: () => void) {
  try {
    run();
    passed++;
  } catch (err) {
    failures.push(`${name}\n    ${err instanceof Error ? err.message.split('\n').slice(0, 6).join('\n    ') : err}`);
  }
}

function edited(start: ProductLine, edit: Edit): ProductLine {
  const copy = structuredClone(start);
  edit(copy);
  assert.deepEqual(brokenLinks(copy), [], 'the edit itself broke the tree');
  return copy;
}

function run(mine: Edit, theirs: Edit, start = sample()) {
  const versions = [structuredClone(start), edited(start, mine), edited(start, theirs)] as const;
  const before = JSON.stringify(versions);
  const result = combine(...versions);
  assert.equal(JSON.stringify(versions), before, 'combining changed one of its inputs');
  return result;
}

function combined(mine: Edit, theirs: Edit, start?: ProductLine): ProductLine {
  const result = run(mine, theirs, start);
  assert(result.ok, `unexpected clash: ${!result.ok && result.clashes.join(' | ')}`);
  assert.deepEqual(brokenLinks(result.productLine), []);
  return result.productLine;
}

function clashes(mine: Edit, theirs: Edit): string[] {
  const result = run(mine, theirs);
  assert(!result.ok, 'expected a clash');
  return result.clashes;
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

// ── The acceptance scenarios ──────────────────────────────────────────────

check('1. changes to different items', () => {
  const pl = combined((p) => { p.entities.opp1.title = 'Mine'; }, (p) => { p.entities.opp2.title = 'Theirs'; });
  assert.deepEqual([pl.entities.opp1.title, pl.entities.opp2.title], ['Mine', 'Theirs']);
});

check('2. different parts of one item', () => {
  const pl = combined(
    (p) => { p.entities.opp1.title = 'Mine'; },
    (p) => { p.entities.opp1.blocks[1] = text('opp1-two', 'two', 'Theirs'); },
  );
  assert.equal(pl.entities.opp1.title, 'Mine');
  assert.deepEqual(pl.entities.opp1.blocks.map((b) => 'content' in b && b.content), ['I forget what I bought one', 'Theirs', 'I forget what I bought three']);
});

check('3. two solutions under one opportunity', () => {
  const pl = combined((p) => add(p, item('s-mine', 'solution', 'M', 'opp1')), (p) => add(p, item('s-theirs', 'solution', 'T', 'opp1')));
  assert.deepEqual(pl.entities.opp1.children, ['sol1', 'sol2', 's-theirs', 's-mine']);
});

check('4. two stories with one number', () => {
  const result = run((p) => p.entities.sol1.stories!.push(story('story-3', 'Mine')), (p) => p.entities.sol1.stories!.push(story('story-3', 'Theirs')));
  assert(result.ok);
  const all = result.productLine.entities.sol1.stories!.map((s) => `${s.id} ${s.title}`);
  assert.deepEqual(all, ['story-1 Reorder', 'story-2 See past orders', 'story-3 Theirs', 'story-4 Mine']);
  assert.deepEqual(result.renumbered, [{ solutionId: 'sol1', from: 'story-3', to: 'story-4' }]);
});

check('4. the same new story on both sides stays one story', () => {
  const pl = combined((p) => p.entities.sol1.stories!.push(story('story-3', 'Same')), (p) => p.entities.sol1.stories!.push(story('story-3', 'Same')));
  assert.equal(pl.entities.sol1.stories!.length, 3);
});

check('5. two story map steps with one number, each with its own stories', () => {
  const addWith = (name: string): Edit => (p) => {
    addStep(p.entities.sol1, { activity: 'Buy', name, status: 'in_product' });
    p.entities.sol1.stories!.push(story('story-3', `${name} story`, name));
  };
  const pl = combined(addWith('Mine'), addWith('Theirs'));
  const steps = resolveBackbone(pl.entities.sol1).flatMap((a) => a.steps);
  assert.deepEqual(steps.map((s) => s.name).filter((n) => n === 'Mine' || n === 'Theirs').sort(), ['Mine', 'Theirs']);
  assert.equal(new Set(steps.map((s) => s.id)).size, steps.length);
  assert.deepEqual(pl.entities.sol1.stories!.slice(2).map((s) => [s.title, s.task]), [['Theirs story', 'Theirs'], ['Mine story', 'Mine']]);
});

check('5. a step is renamed while someone else adds a story to it', () => {
  const rename: Edit = (p) => {
    const step = resolveBackbone(p.entities.sol1)[0].steps.find((s) => s.name === 'Pay')!;
    updateStep(p.entities.sol1, step.id, { name: 'Check out' });
  };
  const addStory: Edit = (p) => p.entities.sol1.stories!.push(story('story-3', 'New'));
  for (const pl of [combined(rename, addStory), combined(addStory, rename)]) {
    const steps = resolveBackbone(pl.entities.sol1).flatMap((a) => a.steps.map((s) => s.name));
    assert.deepEqual([...steps].sort(), ['Ask a friend', 'Check out', 'Look back']);
    assert.equal(pl.entities.sol1.stories!.find((s) => s.title === 'New')!.task, 'Check out');
  }
});

check('6. personas and metric values', () => {
  const pl = combined((p) => p.personas!.push({ id: 'p3', name: 'Cook', description: '' }), (p) => upsertDataPoint(getMetric(p, 'm-po1')!, '2026-03-02', 7));
  assert.equal(pl.personas!.at(-1)!.name, 'Cook');
  assert.deepEqual(getMetric(pl, 'm-po1')!.dataSeries, [{ date: '2026-03-02', value: 7 }]);
});

check('7. the same edit twice', () => {
  const edit: Edit = (p) => { p.entities.opp1.title = 'Same'; };
  assert.equal(combined(edit, edit).entities.opp1.title, 'Same');
});

check('8. hard case 5: both reorder the same blocks', () => {
  const pl = combined(
    (p) => { const b = p.entities.opp1.blocks; p.entities.opp1.blocks = [b[2], b[0], b[1]]; },
    (p) => { p.entities.opp1.blocks.reverse(); },
  );
  assert.deepEqual(pl.entities.opp1.blocks.map((b) => b.id), ['opp1-three', 'opp1-two', 'opp1-one']);
});

check('8. a reorder by one person is kept, with what the other added', () => {
  const pl = combined((p) => { p.entities.opp1.blocks.reverse(); }, (p) => { p.entities.opp1.blocks.push(text('new', 'new', 'x')); });
  const ids = pl.entities.opp1.blocks.map((b) => b.id);
  assert.deepEqual(ids.filter((id) => id !== 'new'), ['opp1-three', 'opp1-two', 'opp1-one']);
  assert(ids.includes('new'));
});

const moveMetricEdit: Edit = (p) => moveMetric(p, 'm-po2', 'm-po1');
const editOutcome: Edit = (p) => { p.entities.po2.title = 'Edited'; p.entities.po2.status = 'commit'; };
for (const [name, a, b] of [['you move', moveMetricEdit, editOutcome], ['they move', editOutcome, moveMetricEdit]] as const) {
  check(`9. hard case 4: metric moved, outcome edited (${name})`, () => {
    const pl = combined(a, b);
    assert.equal(getMetric(pl, 'm-po2')!.parentMetricId, 'm-po1');
    assert.deepEqual([pl.entities.po2.title, pl.entities.po2.metricId, pl.entities.po2.parentId], ['Edited', 'm-po2', 'po1']);
  });
}

check('10. hard case 7: the approved file was saved in the old format', () => {
  // Before version 2 a metric was a block on the outcome, and stories had no task type
  const old = plain(sample());
  delete old.metrics;
  delete old.schemaVersion;
  for (const e of Object.values<Record<string, unknown>>(old.entities)) {
    delete e.statusHistory;
    if (!e.metricId) continue;
    delete e.metricId;
    (e.blocks as unknown[]).push({ id: `${e.id}-m`, type: 'metric', metric: `${e.title} metric`, currentValue: '1', targetValue: '2', frequency: 'weekly', numericTarget: 2, dataSeries: [] });
  }
  for (const s of old.entities.sol1.stories) delete s.taskType;
  const start = parseSharedFile(JSON.stringify(old), 'shop')!;
  old.entities.opp2.title = 'Theirs';
  const theirs = parseSharedFile(JSON.stringify(old), 'shop')!;
  const mine = edited(start, (p) => { p.entities.opp1.title = 'Mine'; upsertDataPoint(p.metrics[0], '2026-03-02', 5); });
  const result = combine(start, mine, theirs);
  assert(result.ok);
  const expected = edited(mine, (p) => { p.entities.opp2.title = 'Theirs'; });
  assert.deepEqual(plain(result.productLine), plain(expected));
});

check('11. the same text rewritten', () => {
  assert.deepEqual(
    clashes((p) => { p.entities.opp1.description = 'Mine'; }, (p) => { p.entities.opp1.description = 'Theirs'; }),
    ['You and someone else changed the description of "I forget what I bought".'],
  );
});

check('12. hard case 1: deleted by one, edited by the other', () => {
  const del: Edit = (p) => deleteItem(p, 'sol2');
  const change: Edit = (p) => { p.entities.sol2.title = 'Changed'; };
  assert.deepEqual(clashes(del, change), ['You deleted "Changed", and someone else changed it.']);
  assert.deepEqual(clashes(change, del), ['Someone else deleted "Changed", and you changed it.']);
});

check('13. hard case 2: deleted by one, added under by the other', () => {
  const del: Edit = (p) => deleteItem(p, 'opp2');
  const under: Edit = (p) => add(p, item('new', 'solution', 'New idea', 'opp2'));
  assert.deepEqual(clashes(del, under), ['You deleted "I miss offers", and someone else added "New idea" under it.']);
  assert.deepEqual(clashes(under, del), ['Someone else deleted "I miss offers", and you added "New idea" under it.']);
});

check('14. hard case 3: one metric moved to two places', () => {
  assert.deepEqual(
    clashes((p) => moveMetric(p, 'm-po2', 'm-po1'), (p) => moveMetric(p, 'm-po2', 'm-free')),
    ['You and someone else moved the metric "Basket size" to different places.'],
  );
});

check('15. two metrics moved under each other', () => {
  const found = clashes((p) => moveMetric(p, 'm-po1', 'm-po2'), (p) => moveMetric(p, 'm-po2', 'm-po1'));
  assert.equal(found.length, 1);
  assert.match(found[0], /under each other: "Repeat orders" and "Basket size"/);
});

check('16. hard case 6: two outcomes on one metric', () => {
  const found = clashes((p) => attach(p, 'm-free', 'o-mine', 'Mine'), (p) => attach(p, 'm-free', 'o-theirs', 'Theirs'));
  assert.equal(found.length, 1);
  for (const name of ['App opens', 'Mine', 'Theirs']) assert(found[0].includes(`"${name}"`));
});

check('17. only the clash is listed', () => {
  const found = clashes(
    (p) => { p.entities.opp1.title = 'Mine'; p.entities.sol2.title = 'Fine'; },
    (p) => { p.entities.opp1.title = 'Theirs'; p.entities.opp2.title = 'Fine too'; },
  );
  assert.deepEqual(found, ['You and someone else changed the title of "Mine".']);
});

check('18. adds, moves and deletes of different items', () => {
  const pl = combined(
    (p) => { deleteItem(p, 'sol2'); add(p, item('n1', 'solution', 'N1', 'opp2')); },
    (p) => { moveMetric(p, 'm-po2', 'm-po1'); add(p, item('n2', 'opportunity', 'N2', 'po2')); deleteItem(p, 'asm1'); },
  );
  assert(!pl.entities.sol2 && !pl.entities.asm1);
  assert.deepEqual([pl.entities.opp2.children, pl.entities.po2.children, pl.entities.po2.parentId], [['n1'], ['n2'], 'po1']);
});

check('a new story that reuses a deleted number is a new story', () => {
  const pl = combined(
    (p) => { p.entities.sol1.stories!.pop(); p.entities.sol1.stories!.push({ ...story('story-2', 'Brand new'), context: undefined }); },
    (p) => { p.entities.sol1.stories![0].title = 'Theirs'; },
  );
  assert.deepEqual(pl.entities.sol1.stories!.map((s) => s.title), ['Theirs', 'Brand new']);
});

check('a deleted story clashes with moving it, not with renaming its step', () => {
  const del: Edit = (p) => { p.entities.sol1.stories!.shift(); };
  const move: Edit = (p) => { p.entities.sol1.stories![0].task = 'Look back'; };
  assert.deepEqual(clashes(del, move), ['You deleted the story "Reorder", and someone else changed it.']);
  combined(del, (p) => { updateActivity(p.entities.sol1, resolveBackbone(p.entities.sol1)[0].id, { name: 'Order' }); });
});

check('deleting a persona does not clash with deleting an item that had it', () => {
  combined((p) => deletePersona(p, 'p1'), (p) => deleteItem(p, 'opp1'));
});

// ── Every pair of edits ───────────────────────────────────────────────────

/** `holds` tells whether the edit is still there. */
interface Named { name: string; edit: Edit; holds: (pl: ProductLine) => boolean }

const EDITS: Named[] = [
  { name: 'title', edit: (p) => { p.entities.opp1.title = 'X'; }, holds: (p) => p.entities.opp1?.title === 'X' },
  { name: 'other title', edit: (p) => { p.entities.opp1.title = 'Y'; }, holds: (p) => p.entities.opp1?.title === 'Y' },
  { name: 'status', edit: (p) => { p.entities.sol1.status = 'commit'; p.entities.sol1.statusHistory!.push({ status: 'commit', date: '2026-02-01' }); }, holds: (p) => p.entities.sol1?.status === 'commit' && p.entities.sol1.statusHistory!.at(-1)!.status === 'commit' },
  { name: 'drop', edit: (p) => { p.entities.sol1.status = 'dropped'; }, holds: (p) => p.entities.sol1?.status === 'dropped' },
  { name: 'close outcome', edit: (p) => { p.entities.po1.status = 'done'; }, holds: (p) => p.entities.po1?.status === 'done' },
  { name: 'block text', edit: (p) => { (p.entities.opp1.blocks[0] as { content: string }).content = 'X'; }, holds: (p) => !!p.entities.opp1?.blocks.some((b) => 'content' in b && b.content === 'X') },
  { name: 'delete block', edit: (p) => { p.entities.opp1.blocks.shift(); }, holds: (p) => !p.entities.opp1?.blocks.some((b) => b.id === 'opp1-one') },
  { name: 'add block', edit: (p) => { p.entities.opp1.blocks.unshift(text('nb', 'n', 'n')); }, holds: (p) => !!p.entities.opp1?.blocks.some((b) => b.id === 'nb') },
  { name: 'delete opportunity', edit: (p) => deleteItem(p, 'opp1'), holds: (p) => !p.entities.opp1 && !p.entities.sol1 },
  { name: 'delete solution', edit: (p) => deleteItem(p, 'sol1'), holds: (p) => !p.entities.sol1 && !p.entities.asm1 },
  { name: 'delete outcome', edit: (p) => deleteItem(p, 'po1'), holds: (p) => !p.entities.po1 && !p.entities.opp1 },
  { name: 'add solution', edit: (p) => add(p, item('ns', 'solution', 'N', 'opp1')), holds: (p) => !!p.entities.opp1?.children.includes('ns') },
  { name: 'add assumption', edit: (p) => add(p, item('na', 'assumption', 'N', 'sol1')), holds: (p) => !!p.entities.sol1?.children.includes('na') },
  { name: 'move solution', edit: (p) => { p.entities.opp1.children = ['sol1']; p.entities.sol2.parentId = 'opp2'; p.entities.opp2.children.push('sol2'); }, holds: (p) => !!p.entities.opp2?.children.includes('sol2') },
  { name: 'metric under', edit: (p) => moveMetric(p, 'm-po2', 'm-po1'), holds: (p) => getMetric(p, 'm-po2')?.parentMetricId === 'm-po1' },
  { name: 'metric under, other way', edit: (p) => moveMetric(p, 'm-po1', 'm-po2'), holds: (p) => getMetric(p, 'm-po1')?.parentMetricId === 'm-po2' },
  { name: 'business metric under a free one', edit: (p) => moveMetric(p, 'm-bo', 'm-side'), holds: (p) => getMetric(p, 'm-bo')?.parentMetricId === 'm-side' },
  { name: 'free metric under a product one', edit: (p) => moveMetric(p, 'm-side', 'm-po2'), holds: (p) => getMetric(p, 'm-side')?.parentMetricId === 'm-po2' },
  { name: 'attach outcome', edit: (p) => attach(p, 'm-free', 'no', 'N'), holds: (p) => p.entities.no?.metricId === 'm-free' },
  { name: 'attach another outcome', edit: (p) => attach(p, 'm-free', 'no2', 'N2'), holds: (p) => p.entities.no2?.metricId === 'm-free' },
  { name: 'attach to side metric', edit: (p) => attach(p, 'm-side', 'nb2', 'N3'), holds: (p) => p.entities.nb2?.metricId === 'm-side' },
  { name: 'delete free metric', edit: (p) => deleteMetric(p, 'm-free'), holds: (p) => !getMetric(p, 'm-free') },
  { name: 'delete outcome metric', edit: (p) => deleteMetric(p, 'm-po1'), holds: (p) => !getMetric(p, 'm-po1') },
  { name: 'metric value', edit: (p) => upsertDataPoint(getMetric(p, 'm-free')!, '2026-03-02', 1), holds: (p) => getMetric(p, 'm-free')?.dataSeries[0]?.value === 1 },
  { name: 'other metric value', edit: (p) => upsertDataPoint(getMetric(p, 'm-free')!, '2026-03-02', 2), holds: (p) => getMetric(p, 'm-free')?.dataSeries[0]?.value === 2 },
  { name: 'metric target', edit: (p) => { getMetric(p, 'm-po1')!.numericTarget = 9; }, holds: (p) => getMetric(p, 'm-po1')?.numericTarget === 9 },
  { name: 'delete persona', edit: (p) => deletePersona(p, 'p2'), holds: (p) => !p.personas!.some((x) => x.id === 'p2') },
  { name: 'link persona', edit: (p) => { p.entities.opp2.personaId = 'p2'; }, holds: (p) => p.entities.opp2?.personaId === 'p2' },
  { name: 'rename persona', edit: (p) => { p.personas![1].name = 'Driver'; }, holds: (p) => p.personas![1]?.name === 'Driver' },
  { name: 'edit story', edit: (p) => { p.entities.sol1.stories![0].title = 'Z'; }, holds: (p) => !!p.entities.sol1?.stories?.some((s) => s.title === 'Z') },
  { name: 'delete story', edit: (p) => { p.entities.sol1.stories!.shift(); }, holds: (p) => !p.entities.sol1?.stories?.some((s) => s.id === 'story-1') },
  { name: 'story done', edit: (p) => { Object.assign(p.entities.sol1.stories![0], { done: true, doneAt: '2026-02-02' }); }, holds: (p) => !!p.entities.sol1?.stories?.some((s) => s.done && s.doneAt) },
  { name: 'add story', edit: (p) => { p.entities.sol1.stories!.push(story('story-3', 'N')); }, holds: (p) => !!p.entities.sol1?.stories?.some((s) => s.title === 'N') },
  { name: 'add story to a manual step', edit: (p) => { p.entities.sol1.stories!.push(story('story-3', 'O', 'Ask a friend')); }, holds: (p) => !!p.entities.sol1?.stories?.some((s) => s.title === 'O' && s.task === 'Ask a friend') },
  { name: 'rename activity', edit: (p) => { updateActivity(p.entities.sol1, resolveBackbone(p.entities.sol1)[0].id, { name: 'Order' }); }, holds: (p) => !!p.entities.sol1?.stories?.every((s) => s.activity === 'Order') },
  { name: 'delete step', edit: (p) => { const b = p.entities.sol1.backbone![0]; b.steps = b.steps.filter((s) => s.name !== 'Ask a friend'); }, holds: (p) => !resolveBackbone(p.entities.sol1 ?? {}).some((a) => a.steps.some((s) => s.name === 'Ask a friend')) },
  { name: 'product line name', edit: (p) => { p.name = 'Store'; }, holds: (p) => p.name === 'Store' },
];

let pairs = 0;
let kept = 0;
for (const a of EDITS) {
  for (const b of EDITS) {
    check(`pair: you "${a.name}", they "${b.name}"`, () => {
      pairs++;
      const result = run(a.edit, b.edit);
      if (!result.ok) {
        assert(a !== b, `the same edit twice clashed: ${result.clashes.join(' | ')}`);
        assert(result.clashes.every((c) => !/undefined|null/.test(c)), result.clashes.join(' | '));
        return;
      }
      kept++;
      const pl = result.productLine;
      assert.deepEqual(brokenLinks(pl), []);
      assert(a.holds(pl), 'your edit was lost without a clash');
      assert(b.holds(pl), 'their edit was lost without a clash');
      // Pulling again must change nothing
      const theirs = edited(sample(), b.edit);
      const again = combine(theirs, pl, theirs);
      assert(again.ok);
      assert.deepEqual(plain(again.productLine), plain(pl));
    });
  }
}

// ── A real store file ─────────────────────────────────────────────────────

const storePath = process.argv[2];
if (storePath) {
  const store = JSON.parse(readFileSync(storePath, 'utf-8')) as Record<string, ProductLine>;
  for (const [n, raw] of Object.values(store).entries()) {
    const start = parseSharedFile(JSON.stringify(raw), raw.id);
    check(`real product line ${n + 1}`, () => {
      assert(start, 'could not be read');
      assert.deepEqual(brokenLinks(start), [], 'has broken links before combining');
      const nothing = combine(start, start, start);
      assert(nothing.ok);
      assert.deepEqual(plain(nothing.productLine), plain(start), 'combining without edits changed something');
    });
    if (!start) continue;
    const all = Object.values(start.entities);
    const outcomes = all.filter((e) => e.metricId);
    // The seven hard cases, tried on every place in the tree where they fit
    for (const e of all) {
      const change: Edit = (p) => { p.entities[e.id].description += ' edited'; };
      const del: Edit = (p) => deleteItem(p, e.id);
      check(`real ${n + 1}: delete and edit`, () => {
        for (const r of [run(del, change, start), run(change, del, start)]) assert(!r.ok);
      });
      check(`real ${n + 1}: delete and add under`, () => {
        const under: Edit = (p) => add(p, item('added', 'test', 'Added', e.id));
        for (const r of [run(del, under, start), run(under, del, start)]) assert(!r.ok);
      });
      if (e.blocks.length > 2) {
        check(`real ${n + 1}: both reorder`, () => {
          const pl = combined((p) => { const b = p.entities[e.id].blocks; b.push(b.shift()!); }, (p) => { p.entities[e.id].blocks.reverse(); }, start);
          assert.deepEqual(pl.entities[e.id].blocks, [...e.blocks].reverse());
        });
      }
    }
    for (const m of start.metrics) {
      const spots = start.metrics.filter((t) => t.id !== m.parentMetricId && canParentMetric(start, m.id, t.id)).slice(0, 6);
      for (const spot of spots) {
        const move: Edit = (p) => moveMetric(p, m.id, spot.id);
        const outcome = outcomes.find((o) => o.metricId === m.id);
        if (outcome) {
          check(`real ${n + 1}: metric moved, outcome edited`, () => {
            const change: Edit = (p) => { p.entities[outcome.id].title += ' edited'; };
            const want = plain(edited(edited(start, move), change));
            for (const pl of [combined(move, change, start), combined(change, move, start)]) assert.deepEqual(plain(pl), want);
          });
        }
        const other = spots.find((s) => s !== spot);
        if (other) {
          check(`real ${n + 1}: metric moved to two places`, () => {
            assert(!run(move, (p) => moveMetric(p, m.id, other.id), start).ok);
          });
        }
      }
      if (!activeOutcomeForMetric(start, m.id)) {
        check(`real ${n + 1}: two outcomes on one metric`, () => {
          assert(!run((p) => attach(p, m.id, 'oa', 'A'), (p) => attach(p, m.id, 'ob', 'B'), start).ok);
        });
      }
    }
    console.log(`Product line ${n + 1}: ${all.length} items, ${start.metrics.length} metrics`);
  }
}

console.log(`${passed} checks passed, ${failures.length} failed. ${pairs} pairs of edits: ${kept} combined, ${pairs - kept} clashed or failed.`);
for (const failure of failures.slice(0, 25)) console.log(`FAILED ${failure}`);
process.exit(failures.length ? 1 : 0);
