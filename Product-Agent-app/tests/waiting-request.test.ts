/** A request that isn't merged is never taken for merged, and a check doesn't get in the way of anything else. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { asIfPushed, box, change, links, nothing, OLD_TITLE, remove, start, startPushed, store, title } from './pull-steps';
import { serializeSharedFile } from '../app/lib/sharing/shared-file';
import type { NewerReply, SharingApiReply, SharingInfo } from '../app/lib/sharing/types';
import { sample, type Edit } from './product-line';

const LINK = 'https://gitlab.example/new';
const all = (...edits: Edit[]): Edit => (pl) => edits.forEach((edit) => edit(pl));
const edited = (branch: string, edit: Edit) => {
  const pl = JSON.parse(box.repo.read(branch, 'shop'));
  edit(pl);
  return serializeSharedFile(pl);
};
const approveMore = (edit: Edit) => box.repo.approve('shop', edited('main', edit));
const squash = (branch: string) => box.repo.approve('shop', `${box.repo.read(branch, 'shop')}\n`);
const withLink = () => {
  const linked = links();
  Object.assign(linked.shop.sent.at(-1), { requestUrl: LINK, box: { seq: linked.shop.sent.at(-1).seq, pushedFile: 'C:/pushed.json' } });
  box.writeLinks(linked);
};
function pushed(edit = title('opp1', 'Mine')) {
  const branch = startPushed(edit);
  withLink();
  return branch;
}
const offers = () => {
  const { requestUrl, pushed: box_, canGoBack } = box.sharingInfo(links().shop);
  return { link: !!requestUrl, prompt: !!box_, goBack: !!canGoBack };
};
const NONE = { link: false, prompt: false, goBack: false };
const ALL = { link: true, prompt: true, goBack: true };
const onDisk = () => [box.storeText(), JSON.stringify(links())];
/** The check notes nothing at all. */
async function assertWaits(what: string) {
  const before = onDisk();
  const { isMerged } = await box.checkNewer('shop');
  assert.deepEqual([isMerged, onDisk()], [undefined, before], what);
}
const isOldRecord = () => {
  const linked = links();
  for (const field of ['commit', 'approvedCommit']) delete linked.shop.sent.at(-1)[field];
  box.writeLinks(linked);
};

test('an open request keeps its offers, whatever else is approved or happens on its branch', async () => {
  const cases: [string, (branch: string) => void][] = [
    ['nothing happened', () => {}],
    ['someone else\'s change was approved', () => approveMore(title('opp2', 'Ana'))],
    ['someone else changed the same text', () => approveMore(title('opp1', 'Ana'))],
    ['the reviewer edited it on the branch', (b) => { box.repo.commitOn(b, 'shop', edited(b, title('opp1', 'Reviewer'))); approveMore(title('opp2', 'Ana')); }],
    ['the branch was brought up to date', (b) => { approveMore(title('opp2', 'Ana')); box.repo.commitOn(b, 'shop', edited(b, title('opp2', 'Ana')), 'main'); }],
    ['the reviewer took my change out on the branch', (b) => { approveMore(title('opp2', 'Ana')); box.repo.commitOn(b, 'shop', edited('main', nothing), 'main'); }],
  ];
  for (const [what, happens] of cases) {
    happens(pushed());
    await assertWaits(what);
  }
  assert.deepEqual(offers(), ALL);
});

test('only a part of what I pushed was approved', async () => {
  pushed(all(title('opp1', 'Mine'), title('sol1', 'Mine')));
  approveMore(title('opp1', 'Mine'));
  await assertWaits('one of two titles');
  pushed(remove('sol2'));
  approveMore(title('sol2', 'Ana'));
  await assertWaits('I deleted what someone else changed');
});

test('undoing an approved change gives an older approved file, and that is not this request', async () => {
  for (const isOld of [false, true]) {
    start(nothing, title('opp1', 'Approved'));
    const older = `${box.repo.read('main~1', 'shop')}\n`;
    await box.pull('shop');
    change(title('opp1', OLD_TITLE));
    assert.equal((await box.push('shop', false)).outcome, 'pushed');
    withLink();
    if (isOld) isOldRecord();
    // The same file as the first approved version
    assert.equal(links().shop.sent.at(-1).blob, box.repo.commit('compare', 'shop', older));
    await assertWaits('open');

    // Someone's long-running branch from before that change gets merged. What was on it still had the old text.
    box.repo.commit('ana', 'shop', edited('main~1', title('opp2', 'Ana')), 'main~1');
    box.repo.mergeInto('ana', edited('main', title('opp2', 'Ana')));
    await assertWaits('after the merge of an older branch');
    assert.deepEqual(offers(), ALL);

    approveMore(title('opp1', OLD_TITLE));
    assert.equal((await box.checkNewer('shop')).isMerged, true);
    assert.deepEqual(offers(), NONE);
  }
});

test('before anything of mine was approved, someone else\'s version is not mine', async () => {
  const [mine] = asIfPushed([title('opp1', 'Mine')]);
  withLink();
  box.repo.approve('shop', serializeSharedFile(sample()));
  await assertWaits('someone else\'s version');
  // An approver edited mine, and the file still names the push it came from
  box.repo.approve('shop', JSON.stringify({ ...JSON.parse(mine), name: 'Approver' }));
  assert.equal((await box.checkNewer('shop')).isMerged, true);
  assert.equal(offers().link, false);
});

test('the branch is gone and nothing tells that it was merged: only going back stays', async () => {
  const branch = pushed();
  box.repo.deleteBranch(branch);
  assert.equal((await box.checkNewer('shop')).isMerged, undefined);
  assert.deepEqual(offers(), { ...NONE, goBack: true });
  assert.equal((await box.goBack('shop')).outcome, 'pulled');
  assert.equal(store().entities.opp1.title, OLD_TITLE);
});

// ── Together with something else ──────────────────────────────────────────

/** Passes everything on to the repo. The first request after `hold` waits until `release`. */
async function slowRepo() {
  let held: Promise<void> | undefined;
  let release = () => {};
  let isWaiting = false;
  const server = http.createServer(async (req, res) => {
    const wait = held;
    held = undefined;
    if (wait) { isWaiting = true; await wait; }
    const target = http.request(`${new URL(box.url).origin}${req.url}`, { method: req.method, headers: req.headers }, (reply) => {
      res.writeHead(reply.statusCode!, reply.headers);
      reply.pipe(res);
    });
    req.pipe(target);
  });
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
  const linked = links();
  linked.shop.repoUrl = `http://localhost:${(server.address() as AddressInfo).port}/acme/shop.git`;
  box.writeLinks(linked);
  return {
    /** Starts a check, does something else while it runs, and gives the check's reply. */
    async during<T>(run: () => Promise<T>): Promise<[NewerReply, T]> {
      isWaiting = false;
      held = new Promise<void>((done) => { release = done; });
      const check = box.checkNewer('shop');
      while (!isWaiting) await new Promise((done) => setTimeout(done, 10));
      const result = await run();
      release();
      return [await check, result];
    },
    close: () => { release(); server.closeAllConnections(); server.close(); },
  };
}

test('with a list of clashes open, only the link and the prompt go, and the list still works', async () => {
  // Going back
  const branch = pushed();
  change(title('opp1', 'Edited again'));
  const back = await box.goBack('shop');
  assert(back.outcome === 'clashes');
  approveMore(all(title('opp1', 'Mine'), title('opp2', 'Ana')));
  assert.equal((await box.checkNewer('shop', true)).isMerged, true);
  assert.deepEqual(offers(), { ...NONE, goBack: true });
  assert.equal((await box.recount('shop', back)).clashes.length, 1);
  assert.equal((await box.checkNewer('shop', true)).isMerged, undefined);
  assert.equal((await box.finishPull('shop', back, true)).outcome, 'approved');
  assert.deepEqual([offers(), store().entities.opp1.title], [NONE, 'Edited again']);
  box.repo.deleteBranch(branch);

  // A pull
  const compact = JSON.stringify(JSON.parse(box.repo.read(pushed(), 'shop')));
  change(title('sol1', 'Mine'));
  approveMore(title('sol1', 'Ana'));
  const list = await box.pull('shop');
  assert(list.outcome === 'clashes');
  box.repo.approve('shop', compact);
  await box.checkNewer('shop', true);
  assert.deepEqual(offers(), { ...NONE, goBack: true });
  assert.equal((await box.recount('shop', list)).clashes.length, 1);
  assert.equal((await box.pull('shop', list)).outcome, 'up-to-date');
  assert.deepEqual([offers(), store().entities.sol1.title], [NONE, 'Mine']);
});

test('a list of clashes that is made while a check runs still works', async () => {
  pushed();
  change(title('opp1', 'Edited again'));
  approveMore(title('opp2', 'Ana'));
  const slow = await slowRepo();
  try {
    const [, list] = await slow.during(async () => {
      const reply = await box.goBack('shop');
      approveMore(title('opp1', 'Mine'));
      return reply;
    });
    assert(list.outcome === 'clashes');
    assert.deepEqual(offers(), { ...NONE, goBack: true });
    assert.equal((await box.recount('shop', list)).clashes.length, 1);
    await box.checkNewer('shop');
    assert.deepEqual(offers(), NONE);
  } finally {
    slow.close();
  }
});

test('closing the link or pushing again while a check runs is not undone by it', async () => {
  const branch = pushed();
  const slow = await slowRepo();
  try {
    const [closed] = await slow.during(() => box.changePushedBox('shop', 2, 'closed'));
    assert.deepEqual([closed.sharing?.requestUrl, offers()], [undefined, { ...NONE, goBack: true }]);

    change(title('sol1', 'Second'));
    const [reply, again] = await slow.during(() => box.push('shop', false));
    assert(again.outcome === 'pushed' && again.sharing.pushed);
    assert.deepEqual([reply.isMerged, reply.sharing], [undefined, again.sharing]);
    squash(branch);
    assert.equal((await box.checkNewer('shop')).isMerged, true);
  } finally {
    slow.close();
  }
});

test('without the repo nothing changes', async () => {
  squash(pushed());
  const linked = links();
  linked.shop.repoUrl = 'http://localhost:1/acme/shop.git';
  box.writeLinks(linked);
  const before = onDisk();
  await assert.rejects(box.checkNewer('shop'));
  assert.deepEqual([onDisk(), offers()], [before, ALL]);
});

test('on the page: when it looks again, and what an answer may change', async () => {
  const { useAppStore } = await import('../app/lib/store');
  const state = () => useAppStore.getState();
  const bare = { revision: 1, host: 'gitlab' } as SharingInfo;
  const offered: SharingInfo = { ...bare, requestUrl: LINK, requestSeq: 2, canGoBack: true };
  const reset = (sharing: SharingInfo) => useAppStore.setState({ productLines: { shop: sample() }, sharing: { shop: sharing }, newerNotes: {}, clashLists: {}, repoBusy: {} });
  let answer: (reply: SharingApiReply<NewerReply>) => void = () => {};
  const asked: unknown[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (input !== '/api/sharing/newer') return Response.json({ ok: true, data: { sharing: bare } });
    asked.push(JSON.parse(String(init!.body)));
    return Response.json(await new Promise((done) => { answer = done; }));
  };
  const look = async (reply: SharingApiReply<NewerReply>, isReturn = true, meanwhile = () => {}) => {
    const done = state().checkForNewer('shop', isReturn ? 'return' : 'open');
    meanwhile();
    answer(reply);
    await done;
    return [state().newerNotes.shop, state().sharing.shop.requestUrl];
  };
  const newer = (sharing: SharingInfo, isMerged?: true) => ({ ok: true, data: { outcome: 'newer', sharing, isMerged } } as const);
  try {
    // Nothing about a push is offered, or a push is running: no need to look
    reset(bare);
    await state().checkForNewer('shop', 'return');
    reset(offered);
    useAppStore.setState({ repoBusy: { shop: 'push' } });
    await state().checkForNewer('shop', 'return');
    assert.equal(asked.length, 0);

    reset(offered);
    assert.deepEqual(await look(newer(bare, true)), ['newer', undefined]);
    // A note that was closed stays closed, until the merge is found or the product line is opened again
    reset(offered);
    assert.deepEqual(await look(newer(offered)), ['newer', LINK]);
    state().dismissNewerNote('shop');
    assert.deepEqual(await look(newer(offered)), [undefined, LINK]);
    assert.deepEqual(await look(newer(offered), false), ['newer', LINK]);
    state().dismissNewerNote('shop');
    assert.deepEqual(await look(newer(bare, true)), ['newer', undefined]);
    // No network
    reset(offered);
    await look(newer(offered));
    assert.deepEqual(await look({ ok: false, error: 'No network' }), ['newer', LINK]);
    // The link was used or closed in the meantime
    assert.deepEqual(await look(newer(offered), true, () => state().closePushedBox('shop')), ['newer', undefined]);
    // It says when there is a list of clashes
    reset(offered);
    useAppStore.setState({ clashLists: { shop: { clashes: [], listed: [], blob: '', promptCopied: false } } });
    await look(newer(offered));
    assert.deepEqual([asked.at(-1), asked[0]], [{ productLineId: 'shop', hasClashes: true }, { productLineId: 'shop', hasClashes: false }]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
