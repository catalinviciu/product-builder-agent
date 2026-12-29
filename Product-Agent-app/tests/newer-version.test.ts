/** The check for a newer approved version when a product line is opened. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { box, change, links, nothing, start, startPushed, store, title } from './pull-steps';
import { serializeSharedFile } from '../app/lib/sharing/shared-file';
import type { NewerReply, SharingApiReply, SharingInfo } from '../app/lib/sharing/types';
import { sample, type Edit } from './product-line';

/** The outcome, after making sure that looking changed nothing, except for noting that a request was merged. */
async function found(): Promise<string> {
  const onDisk = () => [box.storeText(), readFileSync(box.file('sharing/links.json'), 'utf-8')];
  const before = onDisk();
  const { outcome, isMerged } = await box.checkNewer('shop');
  const after = onDisk();
  assert.equal(after[0], before[0]);
  if (!isMerged) assert.equal(after[1], before[1]);
  return outcome;
}
/** Approves what is on main with one more edit. */
function approveMore(edit: Edit) {
  const pl = JSON.parse(box.repo.read('main', 'shop'));
  edit(pl);
  box.repo.approve('shop', serializeSharedFile(pl));
}

async function serve(answer: http.RequestListener) {
  const server = http.createServer(answer);
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
  return { port: (server.address() as AddressInfo).port, close: () => { server.closeAllConnections(); server.close(); } };
}

test('someone else\'s change is a newer version, until it is pulled', async () => {
  start(title('opp1', 'Mine'), title('opp2', 'Ana'));
  assert.equal(await found(), 'newer');
  assert.equal((await box.pull('shop')).outcome, 'pulled');
  assert.equal(await found(), 'nothing-newer');
});

test('my own change that was approved is no news, also when I pulled in between', async () => {
  startPushed(title('opp1', 'Mine'));
  box.repo.approve('shop', `${box.repo.read(links().shop.sent[0].branch, 'shop')}\n`);
  assert.equal(await found(), 'nothing-newer');

  startPushed(title('opp1', 'Mine'));
  approveMore(title('opp2', 'Ana'));
  await box.pull('shop');
  change(title('sol1', 'Later'));
  // The merge gives a file that nobody pushed
  approveMore(title('opp1', 'Mine'));
  assert.equal(await found(), 'nothing-newer');
  // A pull knows it too, and the request no longer waits
  const reply = await box.pull('shop');
  assert(reply.outcome === 'up-to-date' && reply.hasOwnChanges);
  assert.deepEqual([reply.sharing.pushed, links().shop.sent[0].isClosed, store().entities.sol1.title], [undefined, true, 'Later']);

  approveMore(title('sol2', 'Ana'));
  assert.equal(await found(), 'newer');
});

test('without a sign-in it says so, and without the repo it fails', async () => {
  const server = await serve((_, res) => void res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Git"' }).end());
  try {
    start(nothing, null, `http://localhost:${server.port}/acme/shop.git`);
    assert.equal(await found(), 'sign-in');
  } finally {
    server.close();
  }
  await assert.rejects(box.checkNewer('shop'));
});

test('a push does not wait for a check that is still running', async () => {
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  let requests = 0;
  const server = await serve(async (req, res) => {
    if (++requests === 1) await held;
    const target = http.request(`${new URL(box.url).origin}${req.url}`, { method: req.method, headers: req.headers }, (reply) => {
      res.writeHead(reply.statusCode!, reply.headers);
      reply.pipe(res);
    });
    req.pipe(target);
  });
  try {
    start(title('opp1', 'Mine'), null, `http://localhost:${server.port}/acme/shop.git`);
    const check = box.checkNewer('shop');
    while (requests === 0) await new Promise((done) => setTimeout(done, 20));
    assert.equal((await box.push('shop', false)).outcome, 'pushed');
    release();
    assert.equal((await check).outcome, 'nothing-newer');
  } finally {
    release();
    server.close();
  }
});

test('the page shows the answer, but not one that comes after a push or a pull', async () => {
  const { useAppStore } = await import('../app/lib/store');
  const state = () => useAppStore.getState();
  const info = { revision: 1, host: 'other' } as SharingInfo;
  useAppStore.setState({ productLines: { shop: sample() }, sharing: { shop: info } });
  const answers: ((reply: SharingApiReply<NewerReply>) => void)[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => Response.json(
    input === '/api/sharing/newer' ? await new Promise((done) => answers.push(done)) : { ok: true, data: { outcome: 'nothing-to-send', sharing: info } },
  );
  const check = async (reply: SharingApiReply<NewerReply>, meanwhile = async () => {}) => {
    const done = state().checkForNewer('shop');
    await meanwhile();
    answers.pop()!(reply);
    await done;
    return state().newerNotes.shop;
  };
  const newer = { ok: true, data: { outcome: 'newer' } } as const;
  try {
    assert.equal(await check(newer), 'newer');
    assert.equal(await check({ ok: false, error: 'No network' }), undefined);
    assert.equal(await check({ ok: true, data: { outcome: 'sign-in' } }), 'sign-in');
    // Another tab pulled, and this one takes that version in: at once, or when it looks at the file again
    const pulled = (revision: number) => ({ exists: true, data: { shop: sample() }, sharing: { shop: { ...info, revision } } });
    const answer = globalThis.fetch;
    const otherTab = new BroadcastChannel('pa-sharing');
    const hearIt = async () => {
      state().startPolling();
      otherTab.postMessage('linked-changed');
      while (state().sharing.shop.revision !== 2) await new Promise((done) => setTimeout(done, 10));
      state().stopPolling();
    };
    for (const [revision, takeIn] of [[2, hearIt], [3, () => state().hydrate()]] as const) {
      assert.equal(await check(newer), 'newer');
      globalThis.fetch = async (input) => Response.json(
        input === '/api/store' ? pulled(revision) : { mtime: 0 },
      );
      await takeIn();
      assert.deepEqual([state().sharing.shop.revision, state().newerNotes.shop], [revision, undefined]);
      globalThis.fetch = answer;
    }
    otherTab.close();
    useAppStore.setState({ sharing: { shop: info } });
    assert.equal(await check(newer, () => state().pushProductLine('shop')), undefined);
    assert.equal(await check(newer, async () => useAppStore.setState({ sharing: { shop: { ...info, revision: 2 } } })), undefined);
  } finally {
    globalThis.fetch = realFetch;
  }
});
