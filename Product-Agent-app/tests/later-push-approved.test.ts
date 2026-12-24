/** Pushed more than once before the first approval, and a later push is the one that was approved. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import {
  OLD_TITLE, addSolution, approveWithEdit, asIfPushed, box, change, nothing, pulledItems,
  pushBeforeApproval, remove, store, title,
} from './pull-steps';
import type { Edit } from './product-line';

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
  const [, second] = asIfPushed([nothing, addSolution('new1')]);
  approveWithEdit(second, title('new1', 'Approver'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert.equal(store().entities.new1.title, 'Approver');
});

test('the second push was approved with an edit: an item it added and I deleted since stays deleted', async () => {
  const [, second] = asIfPushed([nothing, addSolution('new1')]);
  change(remove('new1'));
  approveWithEdit(second, title('opp2', 'Approver'));
  assert(!(await pulledItems()).new1, 'the deleted item is back');
});

test('the second push was approved with an edit: a title I set back since stays set back', async () => {
  const [, second] = asIfPushed([nothing, title('opp1', 'Second')]);
  change(title('opp1', OLD_TITLE));
  approveWithEdit(second, title('opp2', 'Approver'));
  assert.equal((await pulledItems()).opp1.title, OLD_TITLE);
});

test('the second push was approved with an edit: a title I changed again since is no clash', async () => {
  const [, second] = asIfPushed([nothing, title('opp1', 'Second')]);
  change(title('opp1', 'Third'));
  approveWithEdit(second, title('opp2', 'Approver'));
  assert.equal((await pulledItems()).opp1.title, 'Third');
});

test('pushed three times, and the middle push was approved with an edit: nothing is lost or back', async () => {
  const [, middle] = asIfPushed([nothing, addSolution('new1'), addSolution('new2')]);
  change(remove('new1'));
  approveWithEdit(middle, title('opp2', 'Approver'));
  const { new1, new2 } = await pulledItems();
  assert(!new1, 'the deleted item is back');
  assert(new2, 'what the third push added is gone');
});

test('the second push was approved with an edit of what it changed: the edit arrives', async () => {
  const [, second] = asIfPushed([nothing, title('opp1', 'Second')]);
  approveWithEdit(second, title('opp1', 'Approver'));
  assert.equal((await box.pull('shop')).outcome, 'pulled');
  assert.equal(store().entities.opp1.title, 'Approver');
});

const addAndRetitle: Edit = (pl) => { addSolution('new1')(pl); title('opp1', 'Second')(pl); };

/** The approver rewrites the item the second push added. */
const rewrite: Edit = (pl) => {
  const { new1 } = pl.entities;
  Object.assign(new1, { title: 'Approver', description: 'Approver' });
  new1.blocks = new1.blocks.map((b) => ({ ...b, content: 'Approver' }) as typeof b);
};

test('the approver rewrote an item of the second push that I deleted since: only that clashes', async () => {
  const [, second] = asIfPushed([nothing, addAndRetitle]);
  change(remove('new1'));
  change(title('opp1', OLD_TITLE));
  approveWithEdit(second, rewrite);
  const before = box.storeText();
  const reply = await box.pull('shop');
  assert.deepEqual(reply.outcome === 'clashes' && reply.clashes.map((c) => c.text), ['You deleted "Approver", and someone else changed it.']);
  assert.equal(box.storeText(), before);
});

test('the approver rewrote an item of the second push, and I changed another title again: no clash', async () => {
  const [, second] = asIfPushed([nothing, addAndRetitle]);
  change(title('opp1', 'Third'));
  approveWithEdit(second, rewrite);
  const reply = await box.pull('shop');
  assert.deepEqual(reply.outcome === 'clashes' ? reply.clashes : [], []);
  assert.deepEqual([store().entities.opp1.title, store().entities.new1.title], ['Third', 'Approver']);
});

test('the approver took the second push and set a title back to what it was in the first: that arrives', async () => {
  const [, second] = asIfPushed([nothing, title('opp1', 'Second')]);
  approveWithEdit(second, (pl) => { title('opp1', OLD_TITLE)(pl); title('opp2', 'Approver')(pl); });
  assert.equal((await pulledItems()).opp1.title, OLD_TITLE);
});
