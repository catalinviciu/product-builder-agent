/** The hash in a pushed file that tells which push was approved, and pushed versions that can't be read. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import {
  FIELD, addSolution, approveWithEdit, asIfPushed, assertPullFails, box, change, lastPushed, links,
  nothing, pulledItems, pushBeforeApproval, store, title,
} from './pull-steps';

for (const [what, set] of [['has no hash', undefined], ['has a hash of something else', 'x']] as const) {
  test(`the approved file ${what}: what was added after the first push stays`, async () => {
    const [first] = asIfPushed([nothing, addSolution('new1'), addSolution('new2')]);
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
  const [first] = asIfPushed([nothing]);
  box.repo.approve('shop', first);
  change(title('opp1', 'Later'));
  assert.equal((await box.push('shop', false)).outcome, 'pushed');
  assert.deepEqual([JSON.parse(lastPushed()).entities.opp1.title, JSON.parse(lastPushed())[FIELD]], ['Later', undefined]);
});

for (const what of ['is missing', 'is damaged'] as const) {
  /** Two pushes, where one of them can't be read any more. The second is approved with an edit. */
  const pushAndBreak = async (index: number) => {
    const [, second] = asIfPushed([nothing, addSolution('new1')]);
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

test('the quick set-up of these tests leaves the same as real pushes', async () => {
  const edits = [nothing, addSolution('new1')];
  // The box for the page and the commits are left out: no test about pulling needs them
  const look = () => ({ store: store(), ...links().shop, revision: 0, sent: links().shop.sent.map((s: object) => ({ ...s, branch: '', box: undefined, commit: undefined, approvedCommit: undefined })) });
  const real = { files: await pushBeforeApproval(edits), left: look() };
  const quick = { files: asIfPushed(edits), left: look() };
  assert.deepEqual(quick, real);
});
