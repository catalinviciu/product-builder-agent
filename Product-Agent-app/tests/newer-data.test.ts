/** The approved version was saved by a newer app, in a data version this app doesn't know. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { box, change, links, nothing, start, startPushed, store, title } from './pull-steps';
import { find } from '../app/lib/sharing/actions';
import { NEEDS_UPDATE } from '../app/lib/sharing/errors';
import { serializeSharedFile } from '../app/lib/sharing/shared-file';
import { CURRENT_SCHEMA_VERSION, type ProductLine } from '../app/lib/schemas';
import { sample } from './product-line';

/** What a newer app saves: another version, a field and a kind of item that this app doesn't know. */
function approveNewer(id = 'shop', name: unknown = 'Shop') {
  const file = JSON.parse(serializeSharedFile({ ...sample(), id }));
  Object.assign(file, { name, schemaVersion: CURRENT_SCHEMA_VERSION + 1, roadmap: ['Later'] });
  file.entities.new1 = { ...file.entities.opp1, id: 'new1', level: 'experiment', children: [] };
  box.repo.approve(id, JSON.stringify(file));
}
const onDisk = () => [box.storeText(), readFileSync(box.file('sharing/links.json'), 'utf-8')];
/** The person gets the message and nothing else, and nothing changes on this computer or in the repo. */
async function assertStops(run: () => Promise<unknown>) {
  const before = [onDisk(), box.repo.branches()];
  await assert.rejects(run, { message: NEEDS_UPDATE });
  assert.deepEqual([onDisk(), box.repo.branches()], before);
}

test('pull and push stop, with and without changes of my own', async () => {
  for (const mine of [nothing, title('opp1', 'Mine')]) {
    start(mine, null);
    approveNewer();
    await assertStops(() => box.pull('shop'));
    await assertStops(() => box.push('shop', false));
  }
});

test('it stops too when the version I started from is the newer one, as after going back to an older app', async () => {
  start(title('opp1', 'Mine'), null);
  approveNewer();
  const linked = links();
  linked.shop.base.blob = box.repo.approve('shop', `${box.repo.read('main', 'shop')}\n`);
  box.writeLinks(linked);
  await assertStops(() => box.push('shop', false));
  await assertStops(() => box.pull('shop'));
});

test('opening it says to update instead of to pull', async () => {
  start(title('opp1', 'Mine'), null);
  approveNewer();
  const before = onDisk();
  assert.equal((await box.checkNewer('shop')).outcome, 'needs-update');
  assert.deepEqual(onDisk(), before);
});

test('it is listed by name when opening from the repo, and picking it adds nothing', async () => {
  start(nothing, null);
  writeFileSync(box.file('store.json'), '{}');
  writeFileSync(box.file('sharing/links.json'), '{}');
  approveNewer();
  approveNewer('nameless', { text: 'New kind of name' });
  box.repo.approve('older', serializeSharedFile({ ...sample(), id: 'older', name: 'Older' }));
  const { productLines, damagedFiles } = await find(box.url);
  assert.deepEqual([productLines.map((pl) => pl.name).sort(), damagedFiles], [['Older', 'Shop', 'nameless.json'], []]);
  await assertStops(() => box.open(box.url, 'shop'));

  // The others in the same repo work as usual
  assert.equal((await box.open(box.url, 'older')).productLine.name, 'Older');
  assert.equal((await box.pull('older')).outcome, 'up-to-date');
});

test('finishing a pull with clashes keeps the settled texts', async () => {
  start(title('opp1', 'Mine'), title('opp1', 'Theirs'));
  const list = await box.pull('shop');
  assert(list.outcome === 'clashes');
  change(title('opp1', 'Settled'));
  approveNewer();
  await assertStops(() => box.finishPull('shop', list, false));
  await assertStops(() => box.finishPull('shop', list, true));
  assert.equal(store().entities.opp1.title, 'Settled');
});

test('going back after a decline stops', async () => {
  startPushed(title('opp1', 'Declined'));
  approveNewer();
  await assertStops(() => box.goBack('shop'));
});

test('an older data version comes in without a message', async () => {
  start(nothing, null);
  const older: Partial<ProductLine> = JSON.parse(box.repo.read('main', 'shop'));
  delete older.schemaVersion;
  older.name = 'From an older app';
  box.repo.approve('shop', JSON.stringify(older));
  assert.equal((await box.checkNewer('shop')).outcome, 'newer');
  assert.equal((await box.pull('shop')).outcome, 'pulled');
  assert.deepEqual([store().name, store().schemaVersion], ['From an older app', CURRENT_SCHEMA_VERSION]);
});

test('on the page, a pull or push that stops takes away the note that says to pull', async () => {
  const { useAppStore } = await import('../app/lib/store');
  const state = () => useAppStore.getState();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => Response.json(
    String(input).startsWith('/api/sharing/') ? { ok: false, error: NEEDS_UPDATE } : { ok: true, mtime: 0 },
  );
  try {
    for (const act of [() => state().pullProductLine('shop'), () => state().pushProductLine('shop')]) {
      useAppStore.setState({
        productLines: { shop: sample() }, sharing: { shop: { revision: 1, host: 'other', repoUrl: '', repoName: '', webUrl: '' } }, newerNotes: { shop: 'newer' }, repoNotes: {},
      });
      await act();
      assert.deepEqual([state().newerNotes.shop, state().repoNotes.shop], [undefined, { tone: 'error', text: NEEDS_UPDATE }]);
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});
