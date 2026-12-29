/** Pushing again while a request is open, merged, declined or changed by someone else. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { box, change, links, OLD_TITLE, start, startPushed, store, title } from './pull-steps';
import { parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import type { PushReply } from '../app/lib/sharing/types';
import type { Edit } from './product-line';

const push = async () => {
  const reply = await box.push('shop', false);
  assert(reply.outcome === 'pushed', `expected a push, got ${reply.outcome}`);
  return reply;
};
const isSameBranch = (reply: PushReply) => !!reply.sharing.pushed?.isSameBranch;
const lastBranch = (): string => links().shop.sent.at(-1).branch;
const requests = () => box.repo.branches().filter((branch) => branch !== 'main');
const on = (branch: string) => parseSharedFile(box.repo.read(branch, 'shop'), 'shop')!.entities;
const edited = (branch: string, edit: Edit) => {
  const pl = JSON.parse(box.repo.read(branch, 'shop'));
  edit(pl);
  return serializeSharedFile(pl);
};

/** Pushed once, and the request waits. */
const pushOnce = () => startPushed(title('opp1', 'First'));

test('the quick set-up of these tests leaves the same as a real push', async () => {
  const look = () => {
    const [last] = links().shop.sent;
    // Each commit has its own time and message
    assert.deepEqual([last.commit, last.approvedCommit], box.repo.tips(last.branch, 'main'));
    const sent = { ...last, branch: '', commit: '', approvedCommit: '', box: undefined };
    return { store: store(), link: { ...links().shop, sent }, kept: readFileSync(box.file('sharing/sent/shop.json'), 'utf-8'), on: box.repo.read(last.branch, 'shop') };
  };
  start(title('opp1', 'First'), null);
  assert.equal((await push()).sharing.canGoBack, true);
  const real = look();
  pushOnce();
  assert.deepEqual(look(), real);
});

test('a second push goes to the same branch, also after someone else\'s version was pulled in between', async () => {
  const branch = pushOnce();
  change(title('sol1', 'Second'));
  const reply = await push();
  assert.deepEqual([requests(), isSameBranch(reply), reply.sharing.pushed!.changes], [[branch], true, 2]);
  assert.deepEqual([on(branch).opp1.title, on(branch).sol1.title], ['First', 'Second']);

  // Another file changes too, which must not look like a change of this request
  box.repo.approve('other', '{}');
  box.repo.approve('shop', edited('main', title('opp2', 'Ana')));
  assert.equal((await box.push('shop', false)).outcome, 'pull-first');
  assert.equal((await box.pull('shop')).outcome, 'pulled');
  assert.equal((await push()).sharing.pushed!.changes, 2);
  assert.deepEqual([requests(), on(branch).opp2.title, on(branch).opp1.title], [[branch], 'Ana', 'First']);
  assert.deepEqual(box.repo.filesChangedOn(branch), ['product-agent/shop.json']);
});

test('a repo with rules for branch names and commit messages takes a first and a second push', async () => {
  start((pl) => { pl.name = 'Small\ntools'; }, null);
  box.repo.limitNames();
  box.repo.approve('other', '{}');
  await push();
  change(title('opp1', 'Second'));
  await push();
  assert.equal(on(lastBranch()).opp1.title, 'Second');
  assert.equal(box.repo.read(lastBranch(), 'other'), '{}');
  assert.deepEqual(box.repo.filesChangedOn(lastBranch()), ['product-agent/shop.json']);
});

test('after the merge, the next push has a new branch, whatever kind of merge it was', async () => {
  for (const merge of ['merge', 'squash'] as const) {
    const branch = pushOnce();
    if (merge === 'merge') box.repo.merge(branch);
    else box.repo.approve('shop', `${box.repo.read(branch, 'shop')}\n`);
    change(title('sol1', 'Second'));
    const reply = await push();
    assert.notEqual(lastBranch(), branch);
    assert.deepEqual([isSameBranch(reply), reply.sharing.pushed!.changes, reply.earlier], [false, 1, undefined], merge);
  }
});

test('after the branch was deleted, the push has a new branch', async () => {
  const branch = pushOnce();
  box.repo.deleteBranch(branch);
  const reply = await push();
  assert.deepEqual([isSameBranch(reply), requests()], [false, [lastBranch()]]);
  assert.equal(on(lastBranch()).opp1.title, 'First');
});

test('a branch that someone else changed is left alone, and the app says so', async () => {
  const theirs: [string, (branch: string) => void][] = [
    ['the same file', (branch) => box.repo.commitOn(branch, 'shop', edited(branch, title('opp2', 'Reviewer')))],
    ['another file', (branch) => box.repo.commitOn(branch, 'other', '{}')],
  ];
  for (const [what, changeIt] of theirs) {
    const branch = pushOnce();
    changeIt(branch);
    const before = box.repo.tip(branch);
    change(title('sol1', 'Second'));
    const reply = await push();
    assert.deepEqual([!!reply.earlier, isSameBranch(reply), box.repo.tip(branch), requests().length], [true, false, before, 2], what);
  }
});

test('a request that the reviewer edited and squash-merged is no longer open, also with a newer version on top', async () => {
  const branch = startPushed((pl) => { title('opp1', 'First')(pl); title('sol1', 'Dropped')(pl); });
  const reviewed = edited(branch, title('sol1', store().entities.sol2.title));
  box.repo.commitOn(branch, 'shop', reviewed);
  box.repo.commitOn(branch, 'other', '{}');
  box.repo.approve('other', '{}');
  box.repo.approve('shop', reviewed);
  box.repo.approve('shop', edited('main', title('opp2', 'Ana')));
  const list = await box.pull('shop');
  if (list.outcome === 'clashes') await box.finishPull('shop', list, true);
  change(title('sol2', 'Second'));
  const reply = await push();
  assert.deepEqual([reply.earlier, isSameBranch(reply), requests().length], [undefined, false, 2]);
});

test('a branch that was brought up to date with the approved version is still the same request', async () => {
  const branch = pushOnce();
  box.repo.approve('shop', edited('main', title('opp2', 'Ana')));
  // What the host's own button does
  box.repo.commitOn(branch, 'shop', edited(branch, title('opp2', 'Ana')), 'main');
  await box.pull('shop');
  change(title('sol1', 'Second'));
  assert(isSameBranch(await push()));
  assert.deepEqual([requests(), on(branch).sol1.title, on(branch).opp2.title], [[branch], 'Second', 'Ana']);
});

test('undoing everything empties the waiting request, and the next edit goes to it again', async () => {
  const branch = pushOnce();
  change(title('opp1', OLD_TITLE));
  const reply = await box.push('shop', false);
  assert.deepEqual([reply.outcome, reply.sharing.pushed, on(branch).opp1.title], ['taken-back', undefined, OLD_TITLE]);
  assert.equal((await box.push('shop', false)).outcome, 'nothing-to-send');
  change(title('sol1', 'New idea'));
  await push();
  assert.deepEqual([requests(), on(branch).sol1.title], [[branch], 'New idea']);

  // Without that branch, there is no request to empty
  box.repo.deleteBranch(branch);
  change((pl) => { pl.entities.sol1.title = parseSharedFile(box.repo.read('main', 'shop'), 'shop')!.entities.sol1.title; });
  assert.equal((await box.push('shop', false)).outcome, 'nothing-to-send');
  assert.equal(store().entities.opp1.title, OLD_TITLE);
});
