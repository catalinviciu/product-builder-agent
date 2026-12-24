/** What a clash tells about itself, and what is left of each kind once the pull is finished. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { getMetric, upsertDataPoint } from '../app/lib/metrics';
import type { ProductLine } from '../app/lib/schemas';
import { combine } from '../app/lib/sharing/combine';
import { addStep, deleteStep, resolveBackbone, updateStep } from '../app/lib/story-backbone';
import { asShown, finishAndCheck } from './finish-checks';
import { add, attach, deleteItem, deleteMetric, deletePersona, item, moveMetric, sample, story, type Edit } from './product-line';

const edited = (start: ProductLine, edit: Edit) => { const pl = structuredClone(start); edit(pl); return pl; };

function clashes(mine: Edit, theirs: Edit, start = sample()) {
  const result = combine(start, edited(start, mine), edited(start, theirs));
  assert(!result.ok, 'expected a clash');
  return result.clashes;
}

function finish(mine: Edit, theirs: Edit, start = sample()) {
  const result = finishAndCheck(start, edited(start, mine), edited(start, theirs));
  assert(result, 'could not be finished');
  assert(result.settled.length > 0, 'expected a clash');
  return { pl: result.productLine, back: result.returned.map((r) => `${r.name} ${r.deletedBy}`) };
}

const describe = (id: string, to: string): Edit => (pl) => { pl.entities[id].description = to; };
const inStory = (patch: object): Edit => (pl) => { Object.assign(pl.entities.sol1.stories![0], patch); };
const step = (pl: ProductLine, name: string) => resolveBackbone(pl.entities.sol1)[0].steps.find((s) => s.name === name)!;

// ── What a clash holds ────────────────────────────────────────────────────

test('a clash has the three versions, its place and a key that stays the same', () => {
  const [clash, ...rest] = clashes(describe('opp1', 'Mine'), describe('opp1', 'Theirs'));
  assert.deepEqual(rest, []);
  assert.deepEqual(clash, {
    key: 'item:opp1:description',
    place: { kind: 'item', id: 'opp1', field: 'description' },
    text: 'You and someone else changed the description of "I forget what I bought".',
    where: 'Opportunity "I forget what I bought" (id: opp1), description',
    before: 'About I forget what I bought', mine: 'Mine', theirs: 'Theirs',
  });
  assert.equal(clashes(describe('opp1', 'Mine again'), describe('opp1', 'Theirs'))[0].key, clash.key);
});

test('a deleted thing has no version on the side that deleted it', () => {
  const [mine] = clashes((pl) => deleteItem(pl, 'sol2'), describe('sol2', 'Theirs'));
  assert.deepEqual([mine.key, mine.mine, (mine.theirs as { description: string }).description], ['item:sol2:deleted', undefined, 'Theirs']);
  const [theirs] = clashes(describe('sol2', 'Mine'), (pl) => deleteItem(pl, 'sol2'));
  assert.deepEqual([(theirs.mine as { description: string }).description, theirs.theirs], ['Mine', undefined]);
});

test('customer quotes and texts in tests are marked', () => {
  const start = sample();
  start.entities.opp1.blocks.push({ id: 'q', type: 'quote', content: 'I forget' });
  add(start, item('t1', 'test', 'Ask five people', 'asm1'));
  const edit = (to: string): Edit => (pl) => {
    for (const block of [pl.entities.opp1.blocks[0], pl.entities.opp1.blocks[3], pl.entities.t1.blocks[0]]) (block as { content: string }).content = to;
    pl.entities.t1.description = to;
  };
  const found = clashes(edit('Mine'), edit('Theirs'), start);
  assert.deepEqual(found.map((c) => [c.key, !!c.exactWords]).sort(), [
    ['item:opp1:opp1-one:content', false], ['item:opp1:q:content', true], ['item:t1:description', true], ['item:t1:t1-one:content', true],
  ]);
});

test('a clash the person has not seen stops the finish', () => {
  const start = sample();
  const [mine, theirs] = [describe('opp1', 'Mine'), describe('opp1', 'Theirs')].map((edit) => edited(start, edit));
  const first = combine(start, mine, theirs);
  assert(!first.ok);
  const listed = asShown(first.clashes, theirs);
  assert(combine(start, mine, theirs, listed).ok);
  for (const [pl, title] of [[mine, 'M'], [theirs, 'T']] as const) pl.entities.opp2.title = title;
  const result = combine(start, mine, theirs, listed);
  assert(!result.ok);
  assert.deepEqual(result.clashes.map((c) => c.key), ['item:opp1:description', 'item:opp2:title']);
});

// ── Both changed the same: yours stays, and the rest of theirs arrives ────

test('a field, a block, a story field, a value and a step keep your version', () => {
  const edit = (to: string, value: number): Edit => (pl) => {
    pl.name = to;
    pl.personas![0].name = to;
    pl.entities.opp1.title = to;
    (pl.entities.opp1.blocks[0] as { content: string }).content = to;
    inStory({ context: to })(pl);
    getMetric(pl, 'm-po1')!.name = to;
    upsertDataPoint(getMetric(pl, 'm-po1')!, '2026-03-02', value);
    updateStep(pl.entities.sol1, step(pl, 'Pay').id, { name: to });
  };
  const { pl, back } = finish(edit('Mine', 1), (p) => { edit('Theirs', 2)(p); p.entities.opp1.description = 'Also theirs'; });
  assert.deepEqual([pl.name, pl.personas![0].name, pl.entities.opp1.title, pl.entities.opp1.description], ['Mine', 'Mine', 'Mine', 'Also theirs']);
  assert.equal((pl.entities.opp1.blocks[0] as { content: string }).content, 'Mine');
  assert.deepEqual([pl.entities.sol1.stories![0].context, pl.entities.sol1.stories![0].task], ['Mine', 'Mine']);
  assert.deepEqual([getMetric(pl, 'm-po1')!.name, getMetric(pl, 'm-po1')!.dataSeries[0].value], ['Mine', 1]);
  assert.deepEqual(back, []);
});

test('the status history ends with the status that stays', () => {
  const to = (status: 'commit' | 'dropped', date: string): Edit => (pl) => {
    pl.entities.sol1.status = status;
    pl.entities.sol1.statusHistory!.push({ status, date });
  };
  const { pl } = finish(to('dropped', '2026-02-01'), to('commit', '2026-02-05'));
  assert.deepEqual([pl.entities.sol1.status, pl.entities.sol1.statusHistory!.at(-1)!.status], ['dropped', 'dropped']);
});

test('a metric moved to two places stays where you put it, with its outcome', () => {
  const { pl } = finish((p) => moveMetric(p, 'm-po2', 'm-po1'), (p) => moveMetric(p, 'm-po2', 'm-side'));
  assert.deepEqual([getMetric(pl, 'm-po2')!.parentMetricId, pl.entities.po2.parentId], ['m-po1', 'po1']);
});

// ── Deleted by one, changed by the other: it stays, with the change ───────

test('an item, a block, a story and a persona stay with the change, whoever deleted them', () => {
  const del: Edit = (pl) => {
    deleteItem(pl, 'sol2');
    pl.entities.opp2.blocks.shift();
    pl.entities.sol1.stories!.pop();
    deletePersona(pl, 'p1');
  };
  const change: Edit = (pl) => {
    pl.entities.sol2.title = 'Changed';
    (pl.entities.opp2.blocks[0] as { content: string }).content = 'Changed';
    pl.entities.sol1.stories![1].context = 'Changed';
    pl.personas![0].description = 'Changed';
  };
  for (const [mine, theirs, by] of [[del, change, 'mine'], [change, del, 'theirs']] as const) {
    const { pl, back } = finish(mine, theirs);
    assert.deepEqual(
      [pl.entities.sol2.title, pl.entities.sol1.stories![1].context, pl.personas![0].description, pl.entities.opp1.children],
      ['Changed', 'Changed', 'Changed', ['sol1', 'sol2']],
    );
    assert.equal((pl.entities.opp2.blocks[0] as { content: string }).content, 'Changed');
    assert.equal(pl.entities.opp1.personaId, 'p1', 'items still have the persona');
    assert.deepEqual(back.sort(), [
      `"Changed" ${by}`, `"Shopper" ${by}`, `the "one" text in "I miss offers" ${by}`, `the story "See past orders" ${by}`,
    ].sort());
  }
});

test('an item that stays brings back its parents, and everything else that was deleted with them', () => {
  const { pl, back } = finish((p) => deleteItem(p, 'po1'), describe('sol2', 'Theirs'));
  assert.deepEqual(Object.keys(pl.entities).sort(), Object.keys(sample().entities).sort());
  assert.equal(pl.entities.sol1.stories!.length, 2);
  assert.deepEqual(back.sort(), ['"I forget what I bought" mine', '"I miss offers" mine', '"More repeat orders" mine', '"People reorder" mine', '"Reorder in one tap" mine', '"Weekly list" mine']);
});

test('a change of two fields of one text is two clashes, so both stay', () => {
  const both = (to: string): Edit => (pl) => { Object.assign(pl.entities.opp1.blocks[0], { label: to, content: to }); };
  const { pl } = finish(both('Mine'), both('Theirs'));
  assert.deepEqual(pl.entities.opp1.blocks[0], { id: 'opp1-one', type: 'accordion', label: 'Mine', content: 'Mine' });
});

test('a metric that stays brings back its parent metric, without a clash of its own', () => {
  const start = edited(sample(), (p) => moveMetric(p, 'm-free', 'm-side'));
  const del: Edit = (p) => { deleteMetric(p, 'm-free'); deleteMetric(p, 'm-side'); };
  const change: Edit = (p) => { getMetric(p, 'm-free')!.name = 'Changed'; };
  assert.deepEqual(clashes(del, change, start).map((c) => c.key), ['metric:m-free:deleted']);
  assert.equal(getMetric(finish(del, change, start).pl, 'm-free')!.parentMetricId, 'm-side');
});

test('an outcome that stays has its target again', () => {
  const start = edited(sample(), (p) => { getMetric(p, 'm-po1')!.numericTarget = 9; });
  const { pl } = finish((p) => deleteItem(p, 'po1'), describe('po1', 'Theirs'), start);
  assert.equal(getMetric(pl, 'm-po1')!.numericTarget, 9);
});

test('a metric that stays has its outcome, its child metrics and their outcomes again', () => {
  const start = edited(sample(), (p) => moveMetric(p, 'm-po2', 'm-po1'));
  for (const [mine, theirs] of [[0, 1], [1, 0]]) {
    const edits: Edit[] = [(p) => deleteMetric(p, 'm-po1'), (p) => { getMetric(p, 'm-po1')!.name = 'Changed'; }];
    const { pl } = finish(edits[mine], edits[theirs], start);
    assert.equal(getMetric(pl, 'm-po1')!.name, 'Changed');
    assert.equal(getMetric(pl, 'm-po2')!.parentMetricId, 'm-po1');
    assert.deepEqual([pl.entities.po1.metricId, pl.entities.po2.parentId], ['m-po1', 'po1']);
  }
});

test('a deleted metric value that was changed stays', () => {
  const start = edited(sample(), (p) => upsertDataPoint(getMetric(p, 'm-po1')!, '2026-03-02', 1));
  const { pl } = finish((p) => { getMetric(p, 'm-po1')!.dataSeries = []; }, (p) => upsertDataPoint(getMetric(p, 'm-po1')!, '2026-03-02', 2), start);
  assert.deepEqual(getMetric(pl, 'm-po1')!.dataSeries, [{ date: '2026-03-02', value: 2 }]);
});

test('a deleted step stays when the other person put a story in it', () => {
  const { pl } = finish(
    (p) => deleteStep(p.entities.sol1, step(p, 'Ask a friend').id),
    (p) => p.entities.sol1.stories!.push(story('story-3', 'New', 'Ask a friend')),
  );
  assert.equal(step(pl, 'Ask a friend').status, 'manual');
});

for (const [what, del, need, holds] of [
  ['a parent', (p) => deleteItem(p, 'opp2'), (p) => add(p, item('new', 'solution', 'New', 'opp2')), (p) => p.entities.new.parentId === 'opp2'],
  ['a metric', (p) => deleteMetric(p, 'm-free'), (p) => attach(p, 'm-free', 'new', 'New'), (p) => p.entities.new.metricId === 'm-free'],
  ['a persona', (p) => deletePersona(p, 'p2'), (p) => { p.entities.opp2.personaId = 'p2'; }, (p) => p.entities.opp2.personaId === 'p2'],
  ['a parent metric', (p) => deleteMetric(p, 'm-side'), (p) => moveMetric(p, 'm-free', 'm-side'), (p) => getMetric(p, 'm-free')!.parentMetricId === 'm-side'],
] as [string, Edit, Edit, (pl: ProductLine) => boolean][]) {
  test(`${what} that the other person needs stays`, () => {
    assert(holds(finish(del, need).pl));
    assert(holds(finish(need, del).pl));
  });
}

test('metrics that were already under each other do not stop the pull', () => {
  const start = sample();
  getMetric(start, 'm-free')!.parentMetricId = 'm-side';
  getMetric(start, 'm-side')!.parentMetricId = 'm-free';
  const mine = edited(start, (p) => { p.metrics = p.metrics.filter((m) => m.id !== 'm-free' && m.id !== 'm-side'); });
  const theirs = edited(start, (p) => { getMetric(p, 'm-free')!.name = 'Changed'; });
  // A test's own time limit can't stop a loop that never ends. This one can.
  const run = () => {
    const first = combine(start, mine, theirs);
    return !first.ok && combine(start, mine, theirs, asShown(first.clashes, theirs));
  };
  const result = runInNewContext('run()', { run }, { timeout: 5000 });
  assert(result.ok);
  assert.equal(getMetric(result.productLine, 'm-free')!.name, 'Changed');
});

// ── Keeping one side is not enough ────────────────────────────────────────

const renameStep = (from: string, to: string): Edit => (p) => { updateStep(p.entities.sol1, step(p, from).id, { name: to }); };
const boElsewhere = () => edited(sample(), (p) => { attach(p, 'm-side', 'bo2', 'Second'); });
for (const [what, mine, theirs, start] of [
  ['metrics under each other', (p) => moveMetric(p, 'm-po1', 'm-po2'), (p) => moveMetric(p, 'm-po2', 'm-po1'), sample],
  ['two outcomes on one metric', (p) => attach(p, 'm-free', 'a', 'A'), (p) => attach(p, 'm-free', 'b', 'B'), sample],
  ['a Business Outcome under a Product Outcome', (p) => moveMetric(p, 'm-side', 'm-free'), (p) => attach(p, 'm-free', 'a', 'A'), boElsewhere],
  ['two steps with one name', renameStep('Pay', 'Same'), renameStep('Look back', 'Same'), sample],
  // Only comes up once the deleted outcome is back
  ['a new outcome in the place of one that stays', (p) => { deleteItem(p, 'po1'); attach(p, 'm-po1', 'a', 'A'); }, describe('sol1', 'Theirs'), sample],
] as [string, Edit, Edit, () => ProductLine][]) {
  test(`${what}: listed at once, and refused until the tree changes`, () => {
    assert(clashes(mine, theirs, start()).some((c) => c.needsChange));
    const versions = [start(), edited(start(), mine), edited(start(), theirs)] as const;
    assert.equal(finishAndCheck(...versions), null);
  });
}

// ── The agent also changes the title while it settles a story ─────────────

test('a settled story is still the same story after a new title', () => {
  const start = sample();
  const [mine, theirs] = ['mine', 'theirs'].map((context) => edited(start, inStory({ context })));
  const first = combine(start, mine, theirs);
  assert(!first.ok);
  Object.assign(mine.entities.sol1.stories![0], { title: 'Reorder faster', context: 'mine and theirs' });
  const result = combine(start, mine, theirs, asShown(first.clashes, theirs));
  assert(result.ok);
  assert.deepEqual(result.productLine.entities.sol1.stories!.map((s) => [s.title, s.context]), [['Reorder faster', 'mine and theirs'], ['See past orders', 'Why See past orders']]);
});

// ── What the person has at the end stays, also in a story map ─────────────

test('a story and a step that are set back to the start stay that way', () => {
  const both = (to: string): Edit => (pl) => {
    inStory({ context: to, acceptanceCriteria: to })(pl);
    updateStep(pl.entities.sol1, step(pl, 'Pay').id, { name: to });
  };
  const [start, theirs] = [sample(), edited(sample(), both('Theirs'))];
  const result = finishAndCheck(start, edited(start, both('Mine')), theirs, (pl) => { pl.entities.sol1 = structuredClone(start.entities.sol1); });
  assert(result);
  assert.deepEqual(result.productLine.entities.sol1.stories, start.entities.sol1.stories);
  assert.deepEqual(result.productLine.entities.sol1.backbone, start.entities.sol1.backbone);
});

test('a story, a step, a metric and a persona that are deleted to settle a clash stay deleted', () => {
  const both = (to: string): Edit => (pl) => {
    pl.entities.sol1.stories![1].context = to;
    updateStep(pl.entities.sol1, step(pl, 'Ask a friend').id, { description: to });
    getMetric(pl, 'm-free')!.name = to;
    pl.personas![1].name = to;
  };
  const start = sample();
  const result = finishAndCheck(start, edited(start, both('Mine')), edited(start, both('Theirs')), (pl) => {
    pl.entities.sol1.stories!.pop();
    deleteStep(pl.entities.sol1, step(pl, 'Ask a friend').id);
    deleteMetric(pl, 'm-free');
    deletePersona(pl, 'p2');
  });
  assert(result);
  const { productLine: pl, returned } = result;
  assert.deepEqual([pl.entities.sol1.stories!.length, step(pl, 'Ask a friend'), getMetric(pl, 'm-free'), pl.personas!.length], [1, undefined, undefined, 1]);
  assert.deepEqual(returned, []);
});

test('a step added after deleting a story stays when the other person deletes that story too', () => {
  const start = sample();
  const mine = edited(start, (pl) => { pl.entities.sol1.stories!.pop(); });
  // Without its story the step is gone. With the last step gone too, the new one gets its number.
  const theirs = edited(mine, (pl) => {
    deleteStep(pl.entities.sol1, step(pl, 'Ask a friend').id);
    assert.equal(addStep(pl.entities.sol1, { activity: 'Buy', name: 'Scan', status: 'in_product' }).id, 'step-2');
  });
  for (const [a, b] of [[mine, theirs], [theirs, mine]]) {
    const result = combine(start, a, b);
    assert(result.ok);
    assert.equal(step(result.productLine, 'Scan')?.status, 'in_product');
    assert.equal(result.productLine.entities.sol1.stories!.length, 1);
  }
});

// ── Cases the random test found ───────────────────────────────────────────

test('an outcome they added stays when I undo the move it clashed with', () => {
  const start = sample();
  const mine = edited(start, (pl) => moveMetric(pl, 'm-side', 'm-po1'));
  const theirs = edited(start, (pl) => attach(pl, 'm-side', 'new', 'New'));
  const result = finishAndCheck(start, mine, theirs, (pl) => moveMetric(pl, 'm-side', undefined));
  assert(result);
  assert(result.productLine.entities.new);
});

test('an outcome I delete to settle a clash stays deleted when its metric comes back', () => {
  const both = (to: string): Edit => (pl) => { pl.entities.po1.title = to; };
  const start = sample();
  const mine = edited(start, (pl) => { both('Mine')(pl); getMetric(pl, 'm-po1')!.name = 'Mine'; });
  const theirs = edited(start, (pl) => { both('Theirs')(pl); deleteMetric(pl, 'm-po1'); });
  const result = finishAndCheck(start, mine, theirs, (pl) => deleteItem(pl, 'po1'));
  assert(result);
  assert.equal(result.productLine.entities.po1, undefined);
  assert.equal(getMetric(result.productLine, 'm-po1')?.name, 'Mine');
});

test('a status history that only one side changed is kept as it is', () => {
  const start = sample();
  const history = [['done', '2026-02-07'], ['commit', '2026-02-04'], ['done', '2026-02-04']] as const;
  const mine = edited(start, (pl) => pl.entities.opp1.statusHistory!.push(...history.map(([status, date]) => ({ status, date }))));
  const result = combine(start, mine, start);
  assert(result.ok);
  assert.deepEqual(result.productLine.entities.opp1.statusHistory, mine.entities.opp1.statusHistory);
});
