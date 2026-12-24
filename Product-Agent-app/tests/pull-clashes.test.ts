/** Pulls that clash, and finishing them, against a throwaway Git repo. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { box, change, links, remove, start, store, title } from './pull-steps';
import { brokenLinks } from '../app/lib/sharing/combine';
import { localHash, serializeSharedFile } from '../app/lib/sharing/shared-file';
import type { ClashList, PullReply } from '../app/lib/sharing/types';
import { sample, story, type Edit } from './product-line';

const copies = () => (existsSync(box.file('saved-copies')) ? readdirSync(box.file('saved-copies')) : []);
const all = (...edits: Edit[]): Edit => (pl) => edits.forEach((edit) => edit(pl));
const describe = (id: string, to: string): Edit => (pl) => { pl.entities[id].description = to; };

/** Three clashes, and a change of each person that doesn't clash. */
const three = (who: string) => all(title('opp1', who), describe('opp1', who), title('sol1', who));
const startWithThree = () => start(all(three('Mine'), title('sol2', 'Only mine')), all(three('Theirs'), title('opp2', 'Only theirs')));

function listOf(reply: PullReply): ClashList {
  assert(reply.outcome === 'clashes', `expected clashes, got ${reply.outcome}`);
  return reply;
}
const pullList = async () => listOf(await box.pull('shop'));
const finish = (list: ClashList, confirmed = false) => box.finishPull('shop', list, confirmed);
const copyOf = (list: ClashList) => list.clashes[0].copyPath;

/** Someone else gets another version approved, on top of the last one. */
function approveMore(edit: Edit) {
  const pl = JSON.parse(box.repo.read('main', 'shop'));
  edit(pl);
  return box.repo.approve('shop', serializeSharedFile(pl));
}

async function assertUnchanged(run: () => Promise<unknown>) {
  const before = [box.storeText(), JSON.stringify(links())];
  await run();
  assert.deepEqual([box.storeText(), JSON.stringify(links())], before);
}

test('a pull with clashes lists them and saves a copy, and changes nothing else', async () => {
  startWithThree();
  const mine = store();
  await assertUnchanged(async () => {
    const list = await pullList();
    assert.deepEqual(list.clashes.map((c) => c.key).sort(), ['item:opp1:description', 'item:opp1:title', 'item:sol1:title']);
    assert(path.isAbsolute(copyOf(list)));
    assert.deepEqual(JSON.parse(readFileSync(copyOf(list), 'utf-8')), mine);
  });
});

test('pulling again reuses the copy until something changes', async () => {
  startWithThree();
  const first = await pullList();
  assert.equal(copyOf(await pullList()), copyOf(first));
  assert.equal(copies().length, 1);
  change(title('sol2', 'Changed'));
  assert.notEqual(copyOf(await pullList()), copyOf(first));
  assert.equal(copies().length, 2);
});

test('a second pull keeps the copy with my original text, makes it again when it is gone, and knows what they had approved', async () => {
  startWithThree();
  const first = await pullList();
  change(remove('sol2'));
  change(remove('sol1'));
  const again = listOf(await box.pull('shop', first));
  assert.equal(copyOf(again), copyOf(first));
  rmSync(copyOf(first));
  approveMore(title('opp2', 'Newest'));
  const newer = listOf(await box.pull('shop', again));
  assert.deepEqual(newer.clashes.map((c) => c.key).sort(), ['item:opp1:description', 'item:opp1:title'], 'sol1 was deleted to settle its clash');
  assert.equal(JSON.parse(readFileSync(copyOf(newer), 'utf-8')).entities.opp1.title, 'Mine');
});

test('finishing with nothing settled asks first, and then keeps my version of the three', async () => {
  startWithThree();
  const list = await pullList();
  await assertUnchanged(async () => {
    const reply = await finish(list);
    assert(reply.outcome === 'confirm-finish');
    assert.equal(reply.unsettled, 3);
  });

  const before = links().shop;
  const reply = await finish(list, true);
  assert(reply.outcome === 'pulled');
  const pl = store();
  assert.deepEqual([pl.entities.opp1.title, pl.entities.opp1.description, pl.entities.sol1.title], ['Mine', 'Mine', 'Mine']);
  assert.deepEqual([pl.entities.sol2.title, pl.entities.opp2.title], ['Only mine', 'Only theirs']);
  assert.equal(pl.settings.codebasePath, 'C:/my/code', 'my own settings stay');
  assert.deepEqual(brokenLinks(pl), []);
  const after = links().shop;
  assert.deepEqual([after.base.blob, after.revision], [list.blob, before.revision + 1]);
  assert.equal(after.base.hash, localHash(JSON.parse(box.repo.read('main', 'shop'))));
  assert.equal((await box.pull('shop')).outcome, 'up-to-date');
});

test('only the clashes that are as they were listed need a confirmation', async () => {
  startWithThree();
  const list = await pullList();
  change(describe('opp1', 'Mine and theirs'));
  const reply = await finish(list);
  assert(reply.outcome === 'confirm-finish');
  assert.equal(reply.unsettled, 2);
});

test('with every clash settled, the pull finishes straight away', async () => {
  startWithThree();
  const list = await pullList();
  // Two are combined, and one takes their version
  change(all(title('opp1', 'Both'), describe('opp1', 'Both'), title('sol1', 'Theirs')));
  const settled = store();
  const reply = await finish(list);
  assert(reply.outcome === 'pulled');
  assert.deepEqual([store().entities.opp1.title, store().entities.sol1.title, store().entities.opp2.title], ['Both', 'Theirs', 'Only theirs']);
  assert(reply.copyPath);
  assert.deepEqual(JSON.parse(readFileSync(box.file(`../${reply.copyPath}`), 'utf-8')), settled, 'a copy from right before it');
});

test('a solution I deleted and someone else edited is back with the edit', async () => {
  start(remove('sol2'), describe('sol2', 'Theirs'));
  const reply = await finish(await pullList(), true);
  assert(reply.outcome === 'pulled');
  assert.equal(store().entities.sol2.description, 'Theirs');
  assert(store().entities.opp1.children.includes('sol2'));
  assert.deepEqual(reply.returned, [{ name: '"Weekly list"', deletedBy: 'mine' }]);
});

test('a version approved in the meantime gives a new list, also after I agreed', async () => {
  startWithThree();
  const list = await pullList();
  const blob = approveMore(title('sol2', 'Newest'));
  let newer!: ClashList;
  await assertUnchanged(async () => {
    assert.equal(listOf(await finish(list, true)).clashes.length, 4);
    newer = listOf(await finish(list));
  });
  assert.equal(newer.blob, blob);
  const reply = await finish(newer, true);
  assert.equal(reply.outcome, 'pulled');
  assert.deepEqual([store().entities.sol2.title, store().entities.opp2.title], ['Only mine', 'Only theirs']);
});

test('a newer version with the same clashes gives a new list too', async () => {
  startWithThree();
  const list = await pullList();
  approveMore(title('asm1', 'Newest'));
  await assertUnchanged(async () => assert.equal(listOf(await finish(list, true)).clashes.length, 3));
});

test('a clash that came up after the list was made gives a new list', async () => {
  startWithThree();
  const list = await pullList();
  change(title('opp2', 'Mine too'));
  await assertUnchanged(async () => assert.equal(listOf(await finish(list, true)).clashes.length, 4));
});

test('new stories with the same number still get their own when the pull is finished', async () => {
  const addStory = (name: string): Edit => (pl) => { pl.entities.sol1.stories!.push(story('story-3', name)); };
  start(all(title('opp1', 'Mine'), addStory('Mine')), all(title('opp1', 'Theirs'), addStory('Theirs')));
  const reply = await finish(await pullList(), true);
  assert(reply.outcome === 'pulled');
  assert.deepEqual(reply.renumbered, [{ solutionId: 'sol1', from: 'story-3', to: 'story-4' }]);
  assert.deepEqual(store().entities.sol1.stories!.slice(2).map((s) => [s.id, s.title]), [['story-3', 'Theirs'], ['story-4', 'Mine']]);
});

test('when the copy cannot be saved there is no list, and finishing changes nothing', async () => {
  startWithThree();
  const list = await pullList();
  rmSync(box.file('saved-copies'), { recursive: true });
  // A file where the folder should be
  writeFileSync(box.file('saved-copies'), '');
  await assertUnchanged(async () => {
    await assert.rejects(box.pull('shop'), /could not be saved, so nothing was changed/);
    await assert.rejects(finish(list, true), /could not be saved, so nothing was changed/);
  });
});

test('a pull finished somewhere else is not done twice', async () => {
  startWithThree();
  const list = await pullList();
  await finish(list, true);
  await assertUnchanged(async () => assert.equal((await finish(list, true)).outcome, 'up-to-date'));
});

test('a finish without a proper list is refused', async () => {
  startWithThree();
  await assertUnchanged(() => assert.rejects(box.finishPull('shop', { listed: [{ key: 'x' }] }, true), /Pull again/));
  assert.equal(store().entities.opp1.id, sample().entities.opp1.id);
});
