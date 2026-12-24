/** Real pulls and pushes against a throwaway Git repo, in a temporary folder. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { openSandbox, type Sandbox } from './sandbox';
import type { ProductLine } from '../app/lib/schemas';
import { brokenLinks } from '../app/lib/sharing/combine';
import { localHash, parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import { sample, story, type Edit } from './product-line';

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
