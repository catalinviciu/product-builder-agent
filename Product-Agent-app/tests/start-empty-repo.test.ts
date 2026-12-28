/** Starting an empty repo, where the first push goes straight to its default branch. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import {
  FIELD, addSolution, approveWithEdit, box, change, lastPushed, linkToEmptyRepo, links, pulledItems, store,
  title,
} from './pull-steps';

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

test('starting an empty repo puts the hash in the file, which tells later what was approved', async () => {
  linkToEmptyRepo();
  assert.equal((await box.push('shop', true)).outcome, 'started');
  assert.equal(JSON.parse(box.repo.read('main', 'shop'))[FIELD], links().shop.sent[0].hash);
});

for (const branch of ['main', 'master']) {
  test(`an empty repo with ${branch} as default and rules for names and messages takes the start and the next push`, async () => {
    linkToEmptyRepo();
    box.repo.setDefaultBranch(branch);
    box.repo.limitNames();
    const reply = await box.push('shop', true);
    assert(reply.outcome === 'started');
    assert.deepEqual([reply.branch, box.repo.branches()], [branch, [branch]]);
    change(title('opp1', 'Edited'));
    assert.equal((await box.push('shop', false)).outcome, 'pushed');
    assert.equal(box.repo.branches().length, 2);
  });
}
