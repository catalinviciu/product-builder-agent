/** Pushed more than once before the first approval, and the first push is the one that was approved. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import {
  OLD_TITLE, addSolution, approveWithEdit, asIfPushed, box, change, nothing, pulledItems,
  pushBeforeApproval, remove, store, title,
} from './pull-steps';
import { brokenLinks } from '../app/lib/sharing/combine';
import { story, type Edit } from './product-line';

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
  const [first] = asIfPushed([nothing, addSolution('new1'), addSolution('new2')]);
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

test('the first push was approved with an edit: what I undid or changed again since the second push stays that way', async () => {
  const [first] = asIfPushed([nothing, (pl) => {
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

test('the first push was approved with an edit of what the second one changed: the clash is named', async () => {
  const [first] = asIfPushed([nothing, title('opp1', 'Second')]);
  approveWithEdit(first, title('opp1', 'Approver'));
  const before = box.storeText();
  const reply = await box.pull('shop');
  assert(reply.outcome === 'clashes');
  assert.deepEqual(reply.clashes.map((c) => c.text), ['You and someone else changed the title of "Second".']);
  assert.equal(box.storeText(), before);
});

test('the approver deleted an item the second push had shortened: the other changes of the second push stay', async () => {
  const [first] = asIfPushed([nothing, (pl) => { pl.entities.sol2.blocks = []; title('opp1', 'Second')(pl); }]);
  approveWithEdit(first, remove('sol2'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'clashes');
  assert.deepEqual(reply.clashes.map((c) => c.text), ['Someone else deleted "Weekly list", and you changed it.']);
});

test('the approver made one of the changes of the second push themselves: the rest of that push stays', async () => {
  const commit: Edit = (pl) => {
    pl.entities.sol1.status = 'commit';
    pl.entities.sol1.statusHistory!.push({ status: 'commit', date: '2026-02-01' });
  };
  const [first] = asIfPushed([nothing, (pl) => { commit(pl); pl.entities.sol1.stories!.push(story('story-3', 'New')); }]);
  approveWithEdit(first, commit);
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert(store().entities.sol1.stories!.some((s) => s.title === 'New'), 'the added story is gone');
  assert.equal(reply.keptChanges, true);
});
