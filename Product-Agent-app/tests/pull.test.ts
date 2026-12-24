/** Real pulls and pushes against a throwaway Git repo, in a temporary folder. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { openSandbox, type Sandbox } from './sandbox';
import type { ProductLine } from '../app/lib/schemas';
import { brokenLinks } from '../app/lib/sharing/combine';
import { localHash, parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import { add, deleteItem, item, sample, story, type Edit } from './product-line';

let box: Sandbox;
before(async () => { box = await openSandbox(); });
after(() => box?.close());
beforeEach(() => {
  rmSync(box.file('saved-copies'), { recursive: true, force: true });
  rmSync(box.file('sharing/repos'), { recursive: true, force: true, maxRetries: 5 });
});

const title = (id: string, to: string): Edit => (pl) => { pl.entities[id].title = to; };
const nothing: Edit = () => {};
const store = (): ProductLine => JSON.parse(box.storeText()).shop;
const copies = () => (existsSync(box.file('saved-copies')) ? readdirSync(box.file('saved-copies')) : []);

/** Both people start from the same approved version. Theirs is approved, mine is only on this computer. */
function start(mine: Edit, theirs: Edit | null, url = box.url) {
  box.repo.reset();
  const base = parseSharedFile(serializeSharedFile(sample()), 'shop')!;
  const blob = box.repo.approve('shop', serializeSharedFile(base));
  if (theirs) {
    const approved = structuredClone(base);
    theirs(approved);
    box.repo.approve('shop', serializeSharedFile(approved));
  }
  const local = structuredClone(base);
  mine(local);
  local.settings.codebasePath = 'C:/my/code';
  box.writeStore(local);
  box.writeLinks({
    shop: {
      repoUrl: url, repoName: 'acme/shop', webUrl: url, host: 'other', revision: 1, seq: 1,
      base: { blob, hash: localHash(base), seq: 1 }, sent: [],
    },
  });
}

/** The pull fails with this message and changes nothing. */
async function assertPullFails(message: RegExp) {
  const before = box.storeText();
  await assert.rejects(box.pull('shop'), message);
  assert.equal(box.storeText(), before);
}

test('changes from both people are kept', async () => {
  start(title('opp1', 'Mine'), title('opp2', 'Theirs'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert.equal(reply.keptChanges, true);
  const pl = store();
  assert.equal(pl.entities.opp1.title, 'Mine');
  assert.equal(pl.entities.opp2.title, 'Theirs');
  assert.equal(pl.settings.codebasePath, 'C:/my/code', 'my own settings stay');
  assert.deepEqual(brokenLinks(pl), []);
});

test('a copy of my version is saved before anything changes', async () => {
  start(title('opp1', 'Mine'), title('opp2', 'Theirs'));
  const mine = JSON.parse(box.storeText()).shop;
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert.equal(copies().length, 1);
  assert(reply.copyPath?.endsWith(copies()[0]));
  assert.deepEqual(JSON.parse(readFileSync(box.file(`saved-copies/${copies()[0]}`), 'utf-8')), mine);
});

test('two new stories with the same number both stay', async () => {
  start((pl) => pl.entities.sol1.stories!.push(story('story-3', 'Mine')), (pl) => pl.entities.sol1.stories!.push(story('story-3', 'Theirs')));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  const added = store().entities.sol1.stories!.slice(2).map((s) => [s.id, s.title]).sort();
  assert.deepEqual(added, [['story-3', 'Theirs'], ['story-4', 'Mine']]);
  assert.equal(reply.renumbered.length, 1);
});

test('without changes of my own, the approved version arrives and no copy is made', async () => {
  start(nothing, title('opp2', 'Theirs'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert.equal(reply.keptChanges, false);
  assert.equal(store().entities.opp2.title, 'Theirs');
  assert.deepEqual(copies(), []);
});

test('a clash is named and nothing changes', async () => {
  start(title('opp1', 'Mine'), (pl) => { title('opp1', 'Theirs')(pl); title('opp2', 'Also theirs')(pl); });
  const before = box.storeText();
  const reply = await box.pull('shop');
  assert(reply.outcome === 'clashes');
  assert.equal(reply.clashes.length, 1);
  assert.match(reply.clashes[0], /title/);
  assert.equal(box.storeText(), before);
  assert.deepEqual(copies(), []);
});

test('a damaged approved file changes nothing', async () => {
  start(title('opp1', 'Mine'), null);
  box.repo.approve('shop', '{broken');
  await assertPullFails(/damaged/);
});

test('a repo that cannot be reached changes nothing', async () => {
  // Port 1 is reserved, so nothing answers there
  start(title('opp1', 'Mine'), title('opp2', 'Theirs'), 'http://localhost:1/acme/shop.git');
  await assertPullFails(/The pull failed/);
});

test('when the copy cannot be saved, nothing changes', async () => {
  start(title('opp1', 'Mine'), title('opp2', 'Theirs'));
  // A file where the folder should be
  writeFileSync(box.file('saved-copies'), '');
  await assertPullFails(/could not be saved/);
});

test('pulling again adds nothing twice', async () => {
  start(title('opp1', 'Mine'), title('opp2', 'Theirs'));
  await box.pull('shop');
  const before = box.storeText();
  const reply = await box.pull('shop');
  assert(reply.outcome === 'up-to-date');
  assert.equal(reply.hasOwnChanges, true);
  assert.equal(box.storeText(), before);
});

test('kept changes can be pushed, without undoing theirs or sending my settings', async () => {
  start(title('opp1', 'Mine'), title('opp2', 'Theirs'));
  await box.pull('shop');
  const reply = await box.push('shop', false);
  assert.equal(reply.outcome, 'pushed');
  const branch = box.repo.branches().find((b) => b !== 'main');
  assert(branch);
  const sent = box.repo.read(branch, 'shop');
  assert.equal(JSON.parse(sent).entities.opp1.title, 'Mine');
  assert.equal(JSON.parse(sent).entities.opp2.title, 'Theirs');
  assert(!sent.includes('C:/my/code'));
  assert.equal(JSON.parse(box.repo.read('main', 'shop')).entities.opp1.title, sample().entities.opp1.title, 'main waits for approval');
});

test('pushing before a newer approved version is pulled is refused', async () => {
  start(title('opp1', 'Mine'), title('opp2', 'Theirs'));
  assert.equal((await box.push('shop', false)).outcome, 'pull-first');
  assert.deepEqual(box.repo.branches(), ['main']);
});

// ── Pushed more than once before the first approval ───────────────────────

const links = () => JSON.parse(readFileSync(box.file('sharing/links.json'), 'utf-8'));
const change = (edit: Edit) => { const pl = store(); edit(pl); box.writeStore(pl); };

/** Linked to a repo that is still empty, and never pushed. */
function linkToEmptyRepo() {
  start(nothing, null);
  box.repo.reset();
  const linked = links();
  Object.assign(linked.shop, { base: null, seq: 0 });
  box.writeLinks(linked);
}

/** The file as the last push sent it. */
const lastPushed = () => `${box.repo.read(links().shop.sent.at(-1).branch, 'shop')}\n`;

/** A product line that was never approved. Each push sends it with one more edit. Returns the file each push sent. */
async function pushBeforeApproval(edits: Edit[]): Promise<string[]> {
  linkToEmptyRepo();
  // The repo already holds something else, so a push needs approval
  box.repo.approve('other', '{}');
  const sent: string[] = [];
  for (const edit of edits) {
    change(edit);
    assert.equal((await box.push('shop', false)).outcome, 'pushed');
    sent.push(lastPushed());
  }
  return sent;
}

/** The approver changes something in the file that was sent, and approves that. */
function approveWithEdit(sent: string, edit: Edit) {
  const file = JSON.parse(sent);
  edit(file);
  box.repo.approve('shop', `${JSON.stringify(file, null, 2)}\n`);
}

const addSolution = (id: string): Edit => (pl) => add(pl, item(id, 'solution', `New ${id}`, 'opp1'));

test('pushed twice, and the first push was approved with an edit: what the second one added stays', async () => {
  const [first] = await pushBeforeApproval([nothing, addSolution('new1')]);
  approveWithEdit(first, title('opp2', 'Approver'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert(store().entities.new1, 'the item added before the second push is gone');
  assert.equal(store().entities.opp2.title, 'Approver');
  assert.equal(reply.keptChanges, true);
  assert.deepEqual(brokenLinks(store()), []);
});

test('pushed three times and edited since, and the first push was approved with an edit: everything stays', async () => {
  const [first] = await pushBeforeApproval([nothing, addSolution('new1'), addSolution('new2')]);
  change(addSolution('new3'));
  change(title('sol2', 'Not sent yet'));
  approveWithEdit(first, title('opp2', 'Approver'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert.equal(reply.keptChanges, true);
  const { entities } = store();
  for (const id of ['new1', 'new2', 'new3']) assert(entities[id], `${id} is gone`);
  assert.deepEqual([entities.sol2.title, entities.opp2.title], ['Not sent yet', 'Approver']);
});

test('pushed twice, and the second push was approved with an edit: nothing is lost', async () => {
  const [, second] = await pushBeforeApproval([nothing, addSolution('new1')]);
  change(title('sol2', 'Not sent yet'));
  approveWithEdit(second, title('opp2', 'Approver'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  const { entities } = store();
  assert(entities.new1);
  assert.deepEqual([entities.sol2.title, entities.opp2.title], ['Not sent yet', 'Approver']);
});

test('pushed twice, and the approver changed an item the second push added: the item has their change', async () => {
  const [, second] = await pushBeforeApproval([nothing, addSolution('new1')]);
  approveWithEdit(second, title('new1', 'Approver'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert.equal(store().entities.new1.title, 'Approver');
});

const remove = (id: string): Edit => (pl) => deleteItem(pl, id);
const pulledItems = async () => {
  const reply = await box.pull('shop');
  assert.deepEqual(reply.outcome === 'clashes' ? reply.clashes : [], []);
  assert.equal(reply.outcome, 'pulled');
  assert.equal(store().entities.opp2.title, 'Approver');
  assert.deepEqual(brokenLinks(store()), []);
  return store().entities;
};
const OLD_TITLE = sample().entities.opp1.title;

test('the second push was approved with an edit: an item it added and I deleted since stays deleted', async () => {
  const [, second] = await pushBeforeApproval([nothing, addSolution('new1')]);
  change(remove('new1'));
  approveWithEdit(second, title('opp2', 'Approver'));
  assert(!(await pulledItems()).new1, 'the deleted item is back');
});

test('the second push was approved with an edit: a title I set back since stays set back', async () => {
  const [, second] = await pushBeforeApproval([nothing, title('opp1', 'Second')]);
  change(title('opp1', OLD_TITLE));
  approveWithEdit(second, title('opp2', 'Approver'));
  assert.equal((await pulledItems()).opp1.title, OLD_TITLE);
});

test('the second push was approved with an edit: a title I changed again since is no clash', async () => {
  const [, second] = await pushBeforeApproval([nothing, title('opp1', 'Second')]);
  change(title('opp1', 'Third'));
  approveWithEdit(second, title('opp2', 'Approver'));
  assert.equal((await pulledItems()).opp1.title, 'Third');
});

test('the first push was approved with an edit: what I undid or changed again since the second push stays that way', async () => {
  const [first] = await pushBeforeApproval([nothing, (pl) => {
    for (const edit of [addSolution('new1'), addSolution('new2'), title('opp1', 'Second'), title('sol2', 'Second')]) edit(pl);
  }]);
  change(remove('new1'));
  change(title('opp1', OLD_TITLE));
  change(title('sol2', 'Third'));
  approveWithEdit(first, title('opp2', 'Approver'));
  const { new1, new2, opp1, sol2 } = await pulledItems();
  assert(!new1 && new2);
  assert.deepEqual([opp1.title, sol2.title], [OLD_TITLE, 'Third']);
});

test('pushed three times, and the middle push was approved with an edit: nothing is lost or back', async () => {
  const [, middle] = await pushBeforeApproval([nothing, addSolution('new1'), addSolution('new2')]);
  change(remove('new1'));
  approveWithEdit(middle, title('opp2', 'Approver'));
  const { new1, new2 } = await pulledItems();
  assert(!new1, 'the deleted item is back');
  assert(new2, 'what the third push added is gone');
});

test('the first push was approved with an edit of what the second one changed: the clash is named', async () => {
  const [first] = await pushBeforeApproval([nothing, title('opp1', 'Second')]);
  approveWithEdit(first, title('opp1', 'Approver'));
  const before = box.storeText();
  const reply = await box.pull('shop');
  assert(reply.outcome === 'clashes');
  assert.deepEqual(reply.clashes, ['You and someone else changed the title of "Second".']);
  assert.equal(box.storeText(), before);
});

test('the second push was approved with an edit of what it changed: the edit arrives', async () => {
  const [, second] = await pushBeforeApproval([nothing, title('opp1', 'Second')]);
  approveWithEdit(second, title('opp1', 'Approver'));
  assert.equal((await box.pull('shop')).outcome, 'pulled');
  assert.equal(store().entities.opp1.title, 'Approver');
});

test('the approver deleted an item the second push had shortened: the other changes of the second push stay', async () => {
  const [first] = await pushBeforeApproval([nothing, (pl) => { pl.entities.sol2.blocks = []; title('opp1', 'Second')(pl); }]);
  approveWithEdit(first, remove('sol2'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'clashes');
  assert.deepEqual(reply.clashes, ['Someone else deleted "Weekly list", and you changed it.']);
});

test('the approver made one of the changes of the second push themselves: the rest of that push stays', async () => {
  const commit: Edit = (pl) => {
    pl.entities.sol1.status = 'commit';
    pl.entities.sol1.statusHistory!.push({ status: 'commit', date: '2026-02-01' });
  };
  const [first] = await pushBeforeApproval([nothing, (pl) => { commit(pl); pl.entities.sol1.stories!.push(story('story-3', 'New')); }]);
  approveWithEdit(first, commit);
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert(store().entities.sol1.stories!.some((s) => s.title === 'New'), 'the added story is gone');
  assert.equal(reply.keptChanges, true);
});

/** The approver rewrites the item the second push added. */
const rewrite: Edit = (pl) => {
  const { new1 } = pl.entities;
  Object.assign(new1, { title: 'Approver', description: 'Approver' });
  new1.blocks = new1.blocks.map((b) => ({ ...b, content: 'Approver' }) as typeof b);
};
const addAndRetitle: Edit = (pl) => { addSolution('new1')(pl); title('opp1', 'Second')(pl); };

test('the approver rewrote an item of the second push that I deleted since: only that clashes', async () => {
  const [, second] = await pushBeforeApproval([nothing, addAndRetitle]);
  change(remove('new1'));
  change(title('opp1', OLD_TITLE));
  approveWithEdit(second, rewrite);
  const before = box.storeText();
  const reply = await box.pull('shop');
  assert.deepEqual(reply.outcome === 'clashes' && reply.clashes, ['You deleted "Approver", and someone else changed it.']);
  assert.equal(box.storeText(), before);
});

test('the approver rewrote an item of the second push, and I changed another title again: no clash', async () => {
  const [, second] = await pushBeforeApproval([nothing, addAndRetitle]);
  change(title('opp1', 'Third'));
  approveWithEdit(second, rewrite);
  const reply = await box.pull('shop');
  assert.deepEqual(reply.outcome === 'clashes' ? reply.clashes : [], []);
  assert.deepEqual([store().entities.opp1.title, store().entities.new1.title], ['Third', 'Approver']);
});

test('the approver took the second push and set a title back to what it was in the first: that arrives', async () => {
  const [, second] = await pushBeforeApproval([nothing, title('opp1', 'Second')]);
  approveWithEdit(second, (pl) => { title('opp1', OLD_TITLE)(pl); title('opp2', 'Approver')(pl); });
  assert.equal((await pulledItems()).opp1.title, OLD_TITLE);
});

// ── The hash in the pushed file that tells which push was approved ────────

const FIELD = 'pushedContentHash';

for (const [what, set] of [['has no hash', undefined], ['has a hash of something else', 'x']] as const) {
  test(`the approved file ${what}: what was added after the first push stays`, async () => {
    const [first] = await pushBeforeApproval([nothing, addSolution('new1'), addSolution('new2')]);
    approveWithEdit(first, (pl) => { title('opp2', 'Approver')(pl); Object.assign(pl, { [FIELD]: set }); });
    const { new1, new2 } = await pulledItems();
    assert(new1 && new2);
  });
}

test('the hash is in the pushed file and never in the app', async () => {
  const [first] = await pushBeforeApproval([nothing]);
  assert.equal(JSON.parse(first)[FIELD], links().shop.sent[0].hash);
  approveWithEdit(first, title('opp2', 'Approver'));
  const pulled = await box.pull('shop');
  assert(!JSON.stringify(pulled).includes(FIELD));
  assert(!box.storeText().includes(FIELD));

  // Someone else opens the same file
  const { find, open } = await import('../app/lib/sharing/actions');
  writeFileSync(box.file('store.json'), '{}');
  assert(!JSON.stringify(await find(box.url)).includes(FIELD));
  assert(!JSON.stringify(await open(box.url, 'shop')).includes(FIELD));
  assert(!box.storeText().includes(FIELD));
});

test('the same content gives the same file, and an unedited approval is recognised', async () => {
  const [first, second] = await pushBeforeApproval([nothing, nothing]);
  assert.equal(first, second);
  box.repo.approve('shop', first);
  assert.equal((await box.push('shop', false)).outcome, 'nothing-to-send');
  assert.equal(links().shop.base.blob, links().shop.sent[1].blob);
});

test('after an approval, pushes have no hash', async () => {
  const [first] = await pushBeforeApproval([nothing]);
  box.repo.approve('shop', first);
  change(title('opp1', 'Later'));
  assert.equal((await box.push('shop', false)).outcome, 'pushed');
  assert.deepEqual([JSON.parse(lastPushed()).entities.opp1.title, JSON.parse(lastPushed())[FIELD]], ['Later', undefined]);
});

for (const what of ['is missing', 'is damaged'] as const) {
  /** Two pushes, where one of them can't be read any more. The second is approved with an edit. */
  const pushAndBreak = async (index: number) => {
    const [, second] = await pushBeforeApproval([nothing, addSolution('new1')]);
    const broken = links();
    broken.shop.sent[index].blob = what === 'is missing' ? '1'.repeat(40) : box.repo.approve('broken', '{broken');
    box.writeLinks(broken);
    approveWithEdit(second, title('opp2', 'Approver'));
  };

  test(`the pushed version that was approved ${what}: nothing changes`, async () => {
    await pushAndBreak(1);
    await assertPullFails(/couldn't be read, so nothing was changed/);
  });

  test(`another pushed version ${what}: the pull works`, async () => {
    await pushAndBreak(0);
    assert((await pulledItems()).new1);
  });
}

// ── Starting an empty repo ────────────────────────────────────────────────

test('two refused starts of an empty repo do not stop a later pull', async () => {
  linkToEmptyRepo();
  box.repo.protectMain();
  await assert.rejects(box.push('shop', true), /doesn't allow pushing straight to main/);
  change(title('opp1', 'Edited'));
  await assert.rejects(box.push('shop', true), /doesn't allow pushing straight to main/);
  // The person adds a first file to the repo, as the message says
  box.repo.approve('other', '{}');
  change(addSolution('new1'));
  assert.equal((await box.push('shop', false)).outcome, 'pushed');
  const sent = lastPushed();
  change(title('sol2', 'Not sent yet'));
  approveWithEdit(sent, title('opp2', 'Approver'));
  const { new1, opp1, sol2 } = await pulledItems();
  assert(new1);
  assert.deepEqual([opp1.title, sol2.title], ['Edited', 'Not sent yet']);
});

for (const next of ['push', 'pull'] as const) {
  test(`a start of an empty repo arrived but its answer got lost: the next ${next} knows it as our own`, async () => {
    linkToEmptyRepo();
    assert.equal((await box.push('shop', true)).outcome, 'started');
    // What is on disk when the answer never comes: the version is noted, but not as approved
    const noted = links();
    noted.shop.base = null;
    box.writeLinks(noted);
    change(title('opp1', 'Edited'));
    if (next === 'push') {
      assert.equal((await box.push('shop', false)).outcome, 'pushed');
    } else {
      const reply = await box.pull('shop');
      assert(reply.outcome === 'up-to-date');
      assert.equal(reply.hasOwnChanges, true);
    }
    assert.equal(store().entities.opp1.title, 'Edited');
    assert.notEqual(links().shop.base, null);
  });
}
