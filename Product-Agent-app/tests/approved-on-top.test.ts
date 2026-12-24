/** More than one version was approved before the person pulls. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import {
  FIELD, OLD_TITLE, addSolution, approveWithEdit, asIfPushed, box, change, nothing, pulledItems, remove,
  start, title,
} from './pull-steps';
import type { Edit } from './product-line';

/** Someone else opened the approved version and got a change of their own approved. Their push has no hash. */
function approveFromTeammate(edit: Edit) {
  approveWithEdit(box.repo.read('main', 'shop'), (pl) => { Object.assign(pl, { [FIELD]: undefined }); edit(pl); });
}
const addAndRetitle: Edit = (pl) => { addSolution('new1')(pl); title('opp1', 'Second')(pl); };
const undo: Edit = (pl) => { remove('new1')(pl); title('opp1', OLD_TITLE)(pl); };

/** The two ways the second push can be approved without the newest file telling so. */
const WAYS = {
  'someone else got a change approved on top': async () => {
    const [, second] = asIfPushed([nothing, addAndRetitle]);
    approveWithEdit(second, title('opp2', 'Approver'));
    approveFromTeammate(title('sol2', 'Teammate'));
  },
  'the first push was approved as sent, and the second with an edit': async () => {
    const [first, second] = asIfPushed([nothing, addAndRetitle]);
    box.repo.approve('shop', first);
    approveWithEdit(second, (pl) => { title('opp2', 'Approver')(pl); title('sol2', 'Teammate')(pl); });
  },
};

for (const [way, approve] of Object.entries(WAYS)) {
  test(`${way}: what I undid since the second push stays undone`, async () => {
    await approve();
    change(undo);
    const { new1, opp1, sol2 } = await pulledItems();
    assert(!new1, 'the deleted item is back');
    assert.deepEqual([opp1.title, sol2.title], [OLD_TITLE, 'Teammate']);
  });

  test(`${way}: a title I changed again is no clash`, async () => {
    await approve();
    change(title('opp1', 'Third'));
    const { new1, opp1, sol2 } = await pulledItems();
    assert(new1);
    assert.deepEqual([opp1.title, sol2.title], ['Third', 'Teammate']);
  });
}

test('someone else got a change approved on top of my first push: what the second one added stays', async () => {
  const [first] = asIfPushed([nothing, addAndRetitle]);
  approveWithEdit(first, title('opp2', 'Approver'));
  approveFromTeammate(title('sol2', 'Teammate'));
  const { new1, opp1, sol2 } = await pulledItems();
  assert(new1, 'the item added before the second push is gone');
  assert.deepEqual([opp1.title, sol2.title], ['Second', 'Teammate']);
});

test('a damaged version among the approved ones is skipped', async () => {
  await WAYS['someone else got a change approved on top']();
  const newest = box.repo.read('main', 'shop');
  box.repo.approve('shop', '{broken');
  box.repo.approve('shop', newest);
  change(undo);
  const { new1, opp1 } = await pulledItems();
  assert(!new1);
  assert.equal(opp1.title, OLD_TITLE);
});

test('with an approved version and a request of mine that still waits, a pull starts from the approved version', async () => {
  start(title('opp1', 'Mine'), null);
  assert.equal((await box.push('shop', false)).outcome, 'pushed');
  change(title('sol1', 'Not sent yet'));
  approveFromTeammate(title('opp2', 'Approver'));
  const { opp1, sol1 } = await pulledItems();
  assert.deepEqual([opp1.title, sol1.title], ['Mine', 'Not sent yet']);
});
