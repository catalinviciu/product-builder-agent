/** Opening a product line, or coming back to it, notices that the request of the last push was merged. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { box, change, links, startPushed, store, title } from './pull-steps';
import { localHash, parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import { CURRENT_SCHEMA_VERSION } from '../app/lib/schemas';
import type { Edit } from './product-line';

const LINK = 'https://gitlab.example/new';
const all = (...edits: Edit[]): Edit => (pl) => edits.forEach((edit) => edit(pl));
const edited = (branch: string, edit: Edit) => {
  const pl = JSON.parse(box.repo.read(branch, 'shop'));
  edit(pl);
  return serializeSharedFile(pl);
};
const approveMore = (edit: Edit) => box.repo.approve('shop', edited('main', edit));
const squash = (branch: string) => box.repo.approve('shop', `${box.repo.read(branch, 'shop')}\n`);
/** The same content in another file, as after an approver's tool wrote it. */
const compact = (branch: string) => JSON.stringify(JSON.parse(box.repo.read(branch, 'shop')));

/** Pushed, with everything the app offers about a push. `isOld`: noted by an app from before pushes had their commits. */
function pushed({ isOld = false, edit = title('opp1', 'Mine') } = {}) {
  const branch = startPushed(edit);
  const linked = links();
  const last = linked.shop.sent[0];
  Object.assign(last, { requestUrl: LINK, box: { seq: 2, changes: 1, pushedFile: 'C:/pushed.json' } });
  if (isOld) for (const field of ['commit', 'approvedCommit']) delete last[field];
  box.writeLinks(linked);
  return branch;
}
const offers = () => {
  const { requestUrl, pushed: box_, canGoBack } = box.sharingInfo(links().shop);
  return { link: !!requestUrl, prompt: !!box_, goBack: !!canGoBack };
};
const NONE = { link: false, prompt: false, goBack: false };
const ALL = { link: true, prompt: true, goBack: true };
/** Checks, and makes sure that the tree stayed as it is and the reply says what is on disk. */
async function look(hasClashes = false) {
  const before = box.storeText();
  const { outcome, sharing, isMerged } = await box.checkNewer('shop', hasClashes);
  assert.equal(box.storeText(), before, 'the tree changed');
  assert.deepEqual(sharing, box.sharingInfo(links().shop));
  return { outcome, isMerged: !!isMerged };
}

const reviewed = title('opp1', 'Reviewer');
/** What happens in the repo, and if there is something to pull afterwards. */
const merges: Record<string, [(branch: string) => void, 'newer' | 'nothing-newer']> = {
  'a merge commit': [(b) => box.repo.merge(b), 'nothing-newer'],
  'a merge commit, and then someone else\'s change': [(b) => { box.repo.merge(b); approveMore(title('opp2', 'Ana')); }, 'newer'],
  'a squash': [squash, 'nothing-newer'],
  'a squash that wrote the file in another way': [(b) => box.repo.approve('shop', compact(b)), 'nothing-newer'],
  'a squash that wrote the file in another way, and then someone else changed my text': [(b) => { box.repo.approve('shop', compact(b)); approveMore(title('opp1', 'Ana')); }, 'newer'],
  'a squash together with someone else\'s change': [() => approveMore(all(title('opp1', 'Mine'), title('opp2', 'Ana'))), 'newer'],
  'a squash together with someone else\'s change, and then they changed my text': [() => { approveMore(all(title('opp1', 'Mine'), title('opp2', 'Ana'))); approveMore(title('opp1', 'Ana')); }, 'newer'],
  'an edit on the branch and a merge commit, branch kept': [(b) => { box.repo.commitOn(b, 'shop', edited(b, reviewed)); box.repo.merge(b); }, 'newer'],
  'an edit on the branch and a merge commit, branch deleted': [(b) => { box.repo.commitOn(b, 'shop', edited(b, reviewed)); box.repo.merge(b); box.repo.deleteBranch(b); }, 'newer'],
  'an edit on the branch and a squash, branch kept': [(b) => { box.repo.commitOn(b, 'shop', edited(b, reviewed)); squash(b); }, 'newer'],
  'an edit on the branch and a squash, edited again on top': [(b) => { box.repo.commitOn(b, 'shop', edited(b, reviewed)); squash(b); approveMore(title('opp1', 'Again')); }, 'newer'],
  'an edit on the branch, squashed together with someone else\'s change': [(b) => { box.repo.commitOn(b, 'shop', edited(b, reviewed)); approveMore(all(reviewed, title('opp2', 'Ana'))); }, 'newer'],
  'an edit of another text and a squash, branch deleted': [(b) => { box.repo.approve('shop', edited(b, title('opp2', 'Reviewer'))); box.repo.deleteBranch(b); }, 'newer'],
};

/** Older records don't tell which commit was pushed, so these are recognised by their content. */
const ALSO_OLD = ['a merge commit', 'a squash that wrote the file in another way', 'a squash together with someone else\'s change', 'an edit on the branch and a squash, edited again on top'];

for (const isOld of [false, true]) {
  for (const [what, [merge, outcome]] of Object.entries(merges)) {
    if (isOld && !ALSO_OLD.includes(what)) continue;
    test(`${isOld ? 'older record, ' : ''}merged with ${what}: all offers go, and later edits stay`, async () => {
      const branch = pushed({ isOld });
      change(title('sol1', 'Later'));
      merge(branch);
      assert.deepEqual([await look(), offers()], [{ outcome, isMerged: true }, NONE]);
      assert.deepEqual([store().entities.opp1.title, store().entities.sol1.title], ['Mine', 'Later']);

      // Only noted once, and the next push is about the later edit
      const saved = readFileSync(box.file('sharing/links.json'), 'utf-8');
      assert.deepEqual(await look(), { outcome, isMerged: false });
      assert.equal(readFileSync(box.file('sharing/links.json'), 'utf-8'), saved);
      if (isOld || outcome === 'newer') return;
      const reply = await box.push('shop', false);
      assert(reply.outcome === 'pushed');
      assert.deepEqual([reply.sharing.pushed?.changes, reply.sharing.pushed?.isSameBranch], [1, undefined]);
    });
  }
}

test('merged after someone else\'s version was pulled in between', async () => {
  const branch = pushed();
  approveMore(title('opp2', 'Ana'));
  assert.equal((await box.pull('shop')).outcome, 'pulled');
  assert.deepEqual([(await look()).isMerged, offers()], [false, ALL]);
  approveMore(title('opp1', 'Mine'));
  box.repo.deleteBranch(branch);
  assert.deepEqual([await look(), offers()], [{ outcome: 'nothing-newer', isMerged: true }, NONE]);
});

test('merged, and then a newer app saved the approved version', async () => {
  const branch = pushed();
  squash(branch);
  // The app writes its own version number, so this puts the newer one in
  box.repo.approve('shop', JSON.stringify({ ...JSON.parse(box.repo.read('main', 'shop')), schemaVersion: CURRENT_SCHEMA_VERSION + 1 }));
  assert.deepEqual([await look(), offers()], [{ outcome: 'needs-update', isMerged: true }, NONE]);
});

test('my text rewritten, squashed and the branch deleted: the link goes, and going back gives the approved version', async () => {
  const branch = pushed();
  box.repo.approve('shop', edited(branch, reviewed));
  box.repo.deleteBranch(branch);
  assert.deepEqual([await look(), offers()], [{ outcome: 'newer', isMerged: false }, { ...NONE, goBack: true }]);
  assert.equal((await box.goBack('shop')).outcome, 'pulled');
  assert.equal(store().entities.opp1.title, 'Reviewer');
  assert.equal(localHash(store()), localHash(parseSharedFile(box.repo.read('main', 'shop'), 'shop')!));
});
