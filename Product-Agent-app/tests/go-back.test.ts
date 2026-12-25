/** Going back to the approved version after a decline, with real pushes and pulls. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { addSolution, asIfPushed, box, change, links, nothing, OLD_TITLE, remove, start, startPushed, store, title } from './pull-steps';
import { localHash, parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import type { PullReply } from '../app/lib/sharing/types';
import type { Edit } from './product-line';

const approved = () => parseSharedFile(box.repo.read('main', 'shop'), 'shop')!;
const lastBranch = (): string => links().shop.sent.at(-1).branch;
const approveMore = (edit: Edit) => {
  const pl = JSON.parse(box.repo.read('main', 'shop'));
  edit(pl);
  box.repo.approve('shop', serializeSharedFile(pl));
};
/** Pushed, and declined. The app can't see that, so nothing happens in the repo. */
const pushDeclined = (edit: Edit = title('opp1', 'Declined')) => startPushed(edit);
async function wentBack(): Promise<Extract<PullReply, { outcome: 'pulled' }>> {
  const reply = await box.goBack('shop');
  assert(reply.outcome === 'pulled', `expected to go back, got ${reply.outcome}`);
  assert.deepEqual([reply.sharing.canGoBack, reply.sharing.requestUrl, reply.sharing.pushed], [undefined, undefined, undefined]);
  return reply;
}
async function assertUnchanged(run: () => Promise<unknown>) {
  const before = box.storeText();
  await run();
  assert.equal(box.storeText(), before);
}

test('with nothing changed after the push, the tree is the approved version again and a copy is saved', async () => {
  pushDeclined((pl) => { title('opp1', 'Declined')(pl); addSolution('declined')(pl); });
  const mine = store();
  const { revision } = links().shop;
  const reply = await wentBack();
  assert.deepEqual([localHash(store()), reply.keptChanges], [localHash(approved()), false]);
  assert.deepEqual(JSON.parse(readFileSync(box.file(reply.copyPath!.replace('data/', '')), 'utf-8')), mine);
  assert(reply.sharing.revision > revision);
  // What is only on this computer stays
  assert.equal(store().settings.codebasePath, 'C:/my/code');
  await assert.rejects(box.goBack('shop'), /no declined push to take out/);
});

test('later edits stay, and the next push has only those, on a new branch', async () => {
  pushDeclined();
  const declined = lastBranch();
  change(title('sol1', 'Later'));
  assert.equal((await wentBack()).keptChanges, true);
  assert.deepEqual([store().entities.opp1.title, store().entities.sol1.title], [OLD_TITLE, 'Later']);

  const reply = await box.push('shop', false);
  assert(reply.outcome === 'pushed');
  assert.deepEqual([reply.sharing.pushed!.changes, reply.sharing.pushed!.isSameBranch], [1, undefined]);
  assert.notEqual(lastBranch(), declined);
  const sent = parseSharedFile(box.repo.read(lastBranch(), 'shop'), 'shop')!.entities;
  assert.deepEqual([sent.opp1.title, sent.sol1.title], [OLD_TITLE, 'Later']);
});

test('a declined text that was edited again is a clash, and finishing keeps what the person has', async () => {
  pushDeclined();
  change(title('opp1', 'Edited again'));
  await assertUnchanged(async () => {
    const reply = await box.goBack('shop');
    assert(reply.outcome === 'clashes');
    assert.equal(reply.clashes.length, 1);
    const [{ before, mine, theirs, text }] = reply.clashes;
    assert.equal(text, 'You changed the title of "Edited again" after the push, and the approved version is different there.');
    assert.deepEqual([before, mine, theirs], ['Declined', 'Edited again', OLD_TITLE]);
    assert.equal(reply.sentBlob, links().shop.sent.at(-1).blob);
    assert.equal((await box.finishPull('shop', reply, false)).outcome, 'confirm-finish');
  });
  const list = await box.goBack('shop');
  change(title('opp1', 'Settled'));
  const reply = await box.finishPull('shop', list, false);
  assert(reply.outcome === 'pulled');
  assert.deepEqual([store().entities.opp1.title, reply.sharing.canGoBack], ['Settled', undefined]);
});

test('a list of clashes from before another push is refused', async () => {
  pushDeclined();
  change(title('opp1', 'Edited again'));
  const list = await box.goBack('shop');
  await box.push('shop', false);
  await assertUnchanged(() => assert.rejects(box.finishPull('shop', list, true), /You pushed again after this list/));
});

test('someone else\'s approved change comes in, whether it was pulled before or not', async () => {
  for (const isPulled of [false, true]) {
    pushDeclined();
    approveMore(title('opp2', 'Ana'));
    if (isPulled) assert.equal((await box.pull('shop')).outcome, 'pulled');
    change(title('sol1', 'Later'));
    await wentBack();
    const { opp1, opp2, sol1 } = store().entities;
    assert.deepEqual([opp1.title, opp2.title, sol1.title], [OLD_TITLE, 'Ana', 'Later'], `pulled: ${isPulled}`);
  }
});

test('a push that was approved after all changes nothing', async () => {
  const approvals: [string, () => void, boolean][] = [
    ['as it was sent', () => box.repo.approve('shop', `${box.repo.read(lastBranch(), 'shop')}\n`), false],
    ['together with a change of someone else', () => approveMore((pl) => { title('opp1', 'Declined')(pl); title('opp2', 'Ana')(pl); }), true],
  ];
  for (const [what, approve, hasNewer] of approvals) {
    pushDeclined();
    approve();
    await assertUnchanged(async () => {
      const reply = await box.goBack('shop');
      assert(reply.outcome === 'approved', what);
      assert.deepEqual([reply.hasNewer, reply.sharing.canGoBack], [hasNewer, undefined], what);
    });
  }
});

test('a declined push that only deleted something someone else changed is not taken for approved', async () => {
  for (const isPulled of [false, true]) {
    pushDeclined(remove('sol2'));
    approveMore(title('sol2', 'Ana'));
    if (isPulled) {
      const list = await box.pull('shop');
      assert(list.outcome === 'clashes');
      const reply = await box.finishPull('shop', list, true);
      assert(reply.outcome === 'pulled');
      assert.equal(reply.sharing.canGoBack, true, 'the request can still be open');
    }
    await wentBack();
    assert.equal(store().entities.sol2.title, 'Ana', `pulled: ${isPulled}`);
  }
});

test('when the copy cannot be saved, or the pushed version cannot be read, nothing changes', async () => {
  pushDeclined();
  writeFileSync(box.file('saved-copies'), '');
  await assertUnchanged(() => assert.rejects(box.goBack('shop'), /could not be saved, so nothing was changed/));
  rmSync(box.file('saved-copies'));

  // Without the app's file, it reads the push from its copy of the repo
  rmSync(box.file('sharing/sent'), { recursive: true });
  const { blob } = links().shop.sent.at(-1);
  const linked = links();
  linked.shop.sent.at(-1).blob = '1'.repeat(40);
  box.writeLinks(linked);
  await assertUnchanged(() => assert.rejects(box.goBack('shop'), /version you pushed couldn't be read/));
  linked.shop.sent.at(-1).blob = blob;
  box.writeLinks(linked);
  await wentBack();
  assert.equal(readdirSync(box.file('saved-copies')).length, 1);
});

test('there is nothing to go back from without a push, or before anything was approved', async () => {
  start(nothing, null);
  await assert.rejects(box.goBack('shop'), /no declined push/);
  asIfPushed([nothing]);
  await assert.rejects(box.goBack('shop'), /no declined push/);
});
