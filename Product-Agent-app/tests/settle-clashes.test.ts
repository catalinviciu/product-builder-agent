/**
 * Clashes that were settled before the pull is finished. These run the rules of a pull without Git, so they
 * are quick. pull-clashes.test.ts does real pulls.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getMetric, upsertDataPoint } from '../app/lib/metrics';
import type { EntityStatus, ProductLine } from '../app/lib/schemas';
import { newList, settle } from '../app/lib/sharing/settle';
import { parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import type { ClashList } from '../app/lib/sharing/types';
import { add, deleteItem, deleteMetric, item, sample, type Edit } from './product-line';

// ── A pull without Git ────────────────────────────────────────────────────

const asShared = (pl: ProductLine) => parseSharedFile(serializeSharedFile(pl), 'shop')!;
/** The approved versions, the oldest first. A version's place in the list is its blob id. */
let approved: ProductLine[] = [];
let mine: ProductLine;
/** The saved copies by path. */
const copies = new Map<string, ProductLine>();

/** Both people start from the same approved version. Theirs is approved, mine is only on this computer. */
function start(myEdit: Edit, theirs: Edit, before: Edit = () => {}) {
  const base = asShared(sample());
  before(base);
  approved = [asShared(base)];
  approveMore(theirs);
  mine = structuredClone(approved[0]);
  myEdit(mine);
  copies.clear();
}
function approveMore(edit: Edit) {
  const pl = structuredClone(approved.at(-1)!);
  edit(pl);
  approved.push(asShared(pl));
}
const store = () => mine;
const change = (edit: Edit) => edit(mine);
const savedIn = (path: string) => copies.get(path)!;

async function pull(list?: ClashList, finish?: { confirmed: boolean }) {
  const blob = String(approved.length - 1);
  const versions = { start: approved[0], mine, incoming: approved.at(-1)!, blob, incomingThen: approved[Number(list?.blob ?? blob)] };
  const settled = settle(structuredClone(versions), list, finish);
  if (settled.outcome === 'clashes') {
    const copyFor = async (earlier: string | undefined) => {
      if (earlier && copies.has(earlier)) return earlier;
      const path = `copy-${copies.size + 1}`;
      copies.set(path, structuredClone(mine));
      return path;
    };
    return { outcome: 'clashes' as const, ...(await newList(settled.clashes, list, copyFor)), blob };
  }
  if (settled.outcome === 'confirm-finish') return settled;
  mine = settled.result.productLine;
  return { outcome: 'pulled' as const, returned: settled.result.returned };
}
type Reply = Awaited<ReturnType<typeof pull>>;

const title = (id: string, to: string): Edit => (pl) => { pl.entities[id].title = to; };
const remove = (id: string): Edit => (pl) => deleteItem(pl, id);
const all = (...edits: Edit[]): Edit => (pl) => edits.forEach((edit) => edit(pl));
const status = (to: EntityStatus): Edit => (pl) => { pl.entities.sol1.status = to; };
const describe = (id: string, to: string): Edit => (pl) => { pl.entities[id].description = to; };
const firstText = (to: string): Edit => (pl) => { (pl.entities.opp1.blocks[0] as { content: string }).content = to; };
const value = (to: number | null): Edit => (pl) => {
  if (to === null) getMetric(pl, 'm-po1')!.dataSeries = [];
  else upsertDataPoint(getMetric(pl, 'm-po1')!, '2026-03-02', to);
};
const START = sample().entities;

function listOf(reply: Reply): ClashList {
  assert(reply.outcome === 'clashes', `expected clashes, got ${reply.outcome}`);
  return reply;
}
const pullList = async (shown?: ClashList) => listOf(await pull(shown));
const finish = (list: ClashList, confirmed = false) => pull(list, { confirmed });
async function assertAsks(list: ClashList, unsettled: number) {
  const reply = await finish(list);
  assert(reply.outcome === 'confirm-finish', `expected a question, got ${reply.outcome}`);
  assert.equal(reply.unsettled, unsettled);
}
async function finishNow(list: ClashList) {
  const reply = await finish(list);
  assert(reply.outcome === 'pulled', `expected a finished pull, got ${reply.outcome}`);
  return reply;
}
// ── What is in my tree when I finish stays ────────────────────────────────

test('a clash settled by going back to the starting text keeps that', async () => {
  start(
    all(status('dropped'), title('opp1', 'Mine'), firstText('Mine')),
    all(status('commit'), title('opp1', 'Theirs'), firstText('Theirs'), title('opp2', 'Only theirs')),
  );
  const list = await pullList();
  change(all(status('explore'), title('opp1', START.opp1.title), firstText('I forget what I bought one')));
  await finishNow(list);
  const { sol1, opp1, opp2 } = store().entities;
  assert.deepEqual(
    [sol1.status, opp1.title, (opp1.blocks[0] as { content: string }).content, opp2.title],
    ['explore', START.opp1.title, 'I forget what I bought one', 'Only theirs'],
  );
});

test('a clashing text or item I delete while settling stays deleted', async () => {
  const both = (who: string) => all(firstText(who), title('sol2', who));
  start(both('Mine'), all(both('Theirs'), describe('sol2', 'Also theirs')));
  const list = await pullList();
  change(all((pl) => { pl.entities.opp1.blocks.shift(); }, remove('sol2')));
  const { returned } = await finishNow(list);
  assert.deepEqual([store().entities.sol2, store().entities.opp1.children, store().entities.opp1.blocks.length], [undefined, ['sol1'], 2]);
  assert.deepEqual(returned, []);
});

test('an item someone else deleted stays when I set my edit of it back', async () => {
  start(title('sol2', 'Mine'), remove('sol2'));
  const list = await pullList();
  change(title('sol2', START.sol2.title));
  await finishNow(list);
  assert.equal(store().entities.sol2.title, START.sol2.title);
});

test('a deleted item stays deleted after an unrelated newer version, but not when they changed it again', async () => {
  for (const [newer, isBack] of [[title('opp2', 'Newer'), false], [describe('sol2', 'Newer'), true]] as const) {
    start(title('sol2', 'Mine'), title('sol2', 'Theirs'));
    const list = await pullList();
    change(remove('sol2'));
    approveMore(newer);
    const reply = await finish(list, true);
    if (reply.outcome === 'clashes') await finish(reply, true);
    assert.equal(!!store().entities.sol2, isBack);
  }
});

// ── Everything that was deleted with it ───────────────────────────────────

test('an item that comes back or stays has everything that was deleted with it', async () => {
  const del = remove('opp1');
  for (const [mine, theirs] of [[del, title('opp1', 'Changed')], [title('opp1', 'Changed'), del]]) {
    start(mine, theirs);
    const reply = await finish(await pullList(), true);
    assert(reply.outcome === 'pulled');
    const { opp1, sol1, sol2, asm1 } = store().entities;
    assert.deepEqual([opp1.title, opp1.children, sol1.children, sol1.stories!.length, !!sol2, !!asm1], ['Changed', ['sol1', 'sol2'], ['asm1'], 2, true, true]);
  }
});

test('an item below it that the other person deleted for themselves stays deleted', async () => {
  start(remove('opp1'), all(title('opp1', 'Changed'), remove('sol2')));
  await finish(await pullList(), true);
  assert.deepEqual(store().entities.opp1.children, ['sol1']);
});

test('an item is listed under its parent again when only the starting version had it there', async () => {
  start((pl) => { getMetric(pl, 'm-bo')!.name = 'Mine'; remove('po2')(pl); }, (pl) => deleteMetric(pl, 'm-bo'));
  assert.equal((await finish(await pullList(), true)).outcome, 'pulled');
});

// ── What the confirmation counts ──────────────────────────────────────────

test('with only deleted things among the clashes, the pull finishes without a question', async () => {
  const mine = all(remove('sol2'), title('opp2', 'Mine'), value(null));
  const theirs = all(describe('sol2', 'Theirs'), remove('opp2'), value(2));
  start(mine, theirs, value(1));
  const list = await pullList();
  assert.equal(list.clashes.length, 3);
  const { returned } = await finishNow(list);
  assert.equal(returned.length, 3);
  assert.equal(getMetric(store(), 'm-po1')!.dataSeries[0].value, 2);
});

test('deleted things are not counted among the clashes that keep my version', async () => {
  start(all(remove('sol2'), title('opp1', 'Mine')), all(describe('sol2', 'Theirs'), title('opp1', 'Theirs')));
  await assertAsks(await pullList(), 1);
});

test('a value I deleted to settle a clash is a clash again when they change it, and stays deleted when they do not', async () => {
  for (const before of [undefined, value(5)]) {
    start(value(1), value(2), before);
    const first = await pullList();
    change(value(null));
    approveMore(title('opp2', 'Unrelated'));
    approveMore(value(3));
    for (const again of [await pull(first), await finish(first, true)]) {
      assert.deepEqual(listOf(again).clashes.map((c) => [c.key, c.mine, c.theirs]), [['metric:m-po1:2026-03-02:value-deleted', undefined, 3]]);
    }
    // Also when I pull again before finishing
    const { returned } = await finishNow(await pullList(await pullList(first)));
    assert.equal(getMetric(store(), 'm-po1')!.dataSeries[0].value, 3);
    assert.deepEqual(returned, [{ name: 'the value of "Repeat orders" on 2026-03-02', deletedBy: 'mine' }]);

    start(value(1), value(2), before);
    const list = await pullList();
    change(value(null));
    approveMore(title('opp2', 'Unrelated'));
    await finishNow(list);
    assert.deepEqual(getMetric(store(), 'm-po1')!.dataSeries, []);
  }
});

// ── Pulling again before finishing ────────────────────────────────────────

const two = (who: string) => all(title('opp1', who), title('sol1', who));

test('after a second pull, a settled clash is not asked about, and my original text is still there', async () => {
  start(two('Mine'), two('Theirs'));
  const first = await pullList();
  change(title('opp1', 'Both'));
  const again = await pullList(first);
  assert.deepEqual(again.clashes.map((c) => [c.key, !!c.isSettled]).sort(), [['item:opp1:title', true], ['item:sol1:title', false]]);
  for (const clash of again.clashes) assert.equal(savedIn(clash.copyPath).entities.opp1.title, 'Mine');
  await assertAsks(again, 1);
  change(title('sol1', 'Both'));
  await finishNow(again);
  assert.deepEqual([store().entities.opp1.title, store().entities.sol1.title], ['Both', 'Both']);
});

test('after a newer version, only what they changed again has to be settled again', async () => {
  start(two('Mine'), two('Theirs'));
  const first = await pullList();
  change(two('Both'));
  approveMore(title('opp1', 'Newest'));
  const newer = listOf(await finish(first, true));
  assert.deepEqual(newer.clashes.map((c) => [c.key, !!c.isSettled, c.theirs]).sort(), [['item:opp1:title', false, 'Newest'], ['item:sol1:title', true, 'Theirs']]);
  for (const clash of newer.clashes) assert.equal(savedIn(clash.copyPath).entities.opp1.title, 'Mine');
  await assertAsks(newer, 1);
  change(title('opp1', 'All three'));
  await finishNow(newer);
  assert.deepEqual([store().entities.opp1.title, store().entities.sol1.title], ['All three', 'Both']);
});

test('with every clash settled, an unrelated newer version is pulled straight away', async () => {
  start(two('Mine'), two('Theirs'));
  const first = await pullList();
  change(two('Both'));
  approveMore(title('opp2', 'Newest'));
  await finishNow(first);
  assert.deepEqual([store().entities.opp1.title, store().entities.opp2.title], ['Both', 'Newest']);
});

test('a text I took from them is a clash again when they change it, and my original is still in the copy', async () => {
  start(two('Mine'), two('Theirs'));
  const first = await pullList();
  change(title('opp1', 'Theirs'));
  const again = await pullList(first);
  approveMore(title('opp1', 'Newest'));
  const newer = await pullList(again);
  const clash = newer.clashes.find((c) => c.key === 'item:opp1:title')!;
  assert.deepEqual([!!clash.isSettled, clash.theirs, savedIn(clash.copyPath).entities.opp1.title], [false, 'Newest', 'Mine']);
});

test('a clash that comes up later has a copy with the text it is about', async () => {
  start(two('Mine'), two('Theirs'));
  const first = await pullList();
  change(all(title('opp1', 'Both'), title('opp2', 'Mine too')));
  approveMore(title('opp2', 'Newest'));
  const newer = await pullList(first);
  const copyOf = (key: string) => savedIn(newer.clashes.find((c) => c.key === key)!.copyPath).entities;
  assert.equal(copyOf('item:opp1:title').opp1.title, 'Mine');
  assert.equal(copyOf('item:opp2:title').opp2.title, 'Mine too');
});

test('a copy that is gone is made again', async () => {
  start(two('Mine'), two('Theirs'));
  const first = await pullList();
  copies.delete(first.clashes[0].copyPath);
  assert.equal(savedIn((await pullList(first)).clashes[0].copyPath).entities.opp1.title, 'Mine');
});

// ── Odd versions ──────────────────────────────────────────────────────────

test('an outcome on a metric that does not exist is a clash like any other', async () => {
  const to = (metricId: string): Edit => (pl) => { pl.entities.po2.metricId = metricId; };
  start(to('m-free'), to('m-nowhere'));
  const [clash] = (await pullList()).clashes;
  assert.equal(clash.theirs, 'a metric that does not exist (id: m-nowhere)');
});

test('a renamed story can get its old title back with both contexts', async () => {
  const inStory = (patch: object): Edit => (pl) => { Object.assign(pl.entities.sol1.stories![0], patch); };
  // Without long texts at the start, a new title can be another story
  const withoutTexts: Edit = (pl) => { delete pl.entities.sol1.stories![0].context; };
  start(all(withoutTexts, inStory({ title: 'Mine' })), all(withoutTexts, inStory({ context: 'Theirs' })), withoutTexts);
  const list = await pullList();
  assert.deepEqual(list.clashes.map((c) => c.key), ['story:sol1:story-1:renamed']);
  change(inStory({ title: 'Reorder', context: 'Theirs and mine' }));
  await finishNow(list);
  assert.deepEqual([store().entities.sol1.stories![0].title, store().entities.sol1.stories![0].context], ['Reorder', 'Theirs and mine']);
});

test('an item that was added on both sides and deleted while settling stays deleted', async () => {
  const added = (who: string): Edit => (pl) => add(pl, { ...item('new', 'solution', 'New', 'opp2'), title: who });
  start(added('Mine'), added('Theirs'));
  const list = await pullList();
  change(remove('new'));
  await finishNow(list);
  assert.equal(store().entities.new, undefined);
});
