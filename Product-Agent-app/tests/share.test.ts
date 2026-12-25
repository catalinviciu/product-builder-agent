/** Linking a product line that is already in the app, and what comes after it. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { addSolution, approveWithEdit, box, change, lastPushed, links, store, title } from './pull-steps';
import { localHash, serializeSharedFile } from '../app/lib/sharing/shared-file';
import type { SaveReply, SharingInfo } from '../app/lib/sharing/types';
import type { ProductLine } from '../app/lib/schemas';
import { sample, story, type Edit } from './product-line';

const everything = () => JSON.parse(box.storeText()) as Record<string, ProductLine>;
const copies = () => { try { return readdirSync(box.file('saved-copies')); } catch { return []; } };
const refs = () => box.repo.branches().map((b) => [b, box.repo.tip(b)]);
/** Runs a request that fails, and checks that this computer and the repo are as before. */
async function assertNothingChanges(request: Promise<unknown>, message: RegExp) {
  const before = [box.storeText(), links(), refs()];
  await assert.rejects(request, message);
  assert.deepEqual([box.storeText(), links(), refs()], before);
}

beforeEach(() => {
  box.repo.reset();
  // The repo already holds something else, so a push needs approval
  box.repo.approve('other', '{}');
  const mine = sample();
  mine.settings.codebasePath = 'C:/secret/code';
  mine.codePath = 'C:/secret/old';
  mine.metrics[0].dataSeries = [{ date: '2026-01-05', value: 10 }, { date: '2026-02-05', value: 12 }];
  writeFileSync(box.file('store.json'), JSON.stringify({ shop: mine, second: { ...sample(), id: 'second', name: 'Second' } }));
  box.writeLinks({});
});

test('everything goes along except settings and folders, and a teammate gets the same', async () => {
  const before = everything();
  const { sharing } = await box.share(box.url, 'shop');
  assert.deepEqual([sharing.repoName, sharing.requestUrl, sharing.canGoBack], ['acme/shop', undefined, undefined]);
  assert.deepEqual(everything(), before, 'linking changed a product line');
  assert.deepEqual(Object.keys(links()), ['shop']);
  const [copy] = copies();
  assert.deepEqual(JSON.parse(readFileSync(box.file(`saved-copies/${copy}`), 'utf-8')), before.shop);
  assert.equal(box.repo.branches().length, 1, 'something was sent before the push');

  const reply = await box.push('shop', false);
  assert.equal(reply.outcome, 'pushed');
  assert.deepEqual(everything(), before);
  const file = lastPushed();
  assert(!/secret|settings|codePath/i.test(file));
  const sent = JSON.parse(file);
  assert.deepEqual(sent.personas, before.shop.personas);
  assert.deepEqual(sent.entities.sol1.stories, before.shop.entities.sol1.stories);
  assert.deepEqual(Object.keys(sent.entities), Object.keys(before.shop.entities));
  assert.deepEqual(sent.metrics, before.shop.metrics);

  // The teammate's computer
  box.repo.merge(links().shop.sent[0].branch);
  box.writeLinks({});
  writeFileSync(box.file('store.json'), '{}');
  const { productLine } = await box.open(box.url, 'shop');
  assert.equal(localHash(productLine), localHash(before.shop));
  assert.deepEqual(productLine.metrics, before.shop.metrics);
  assert.equal(productLine.settings.codebasePath, null);
});

test('a repo that already has it: nothing is linked, copied or changed', async () => {
  box.repo.approve('shop', serializeSharedFile(sample()));
  await assertNothingChanges(box.share(box.url, 'shop'), /^Error: This repo already has Shop, so it wasn't linked\. Nothing was changed\.$/);
  assert.deepEqual(copies(), []);
});

test('a repo that can\'t be opened, a copy that can\'t be saved, or a product line that is gone: not linked', async () => {
  await assertNothingChanges(box.share('http://localhost:1/acme/shop.git', 'shop'), /unable to access/);
  await assertNothingChanges(box.share(box.url, 'gone'), /no longer in the app/);
  writeFileSync(box.file('saved-copies'), 'A file where the folder should be');
  await assertNothingChanges(box.share(box.url, 'shop'), /copy of your version could not be saved/);
});

test('linking twice: the same repo is fine, another one isn\'t', async () => {
  const { sharing } = await box.share(box.url, 'shop');
  assert.deepEqual((await box.share(box.url, 'shop')).sharing, sharing);
  const linked = links();
  Object.assign(linked.shop, { repoUrl: 'https://gitlab.com/acme/plans.git', repoName: 'acme/plans' });
  box.writeLinks(linked);
  await assertNothingChanges(box.share(box.url, 'shop'), /already linked to acme\/plans/);
});

test('a push that is refused leaves it linked and the repo as it was', async () => {
  await box.share(box.url, 'shop');
  const hooks = path.resolve('acme/shop.git/hooks');
  mkdirSync(hooks, { recursive: true });
  writeFileSync(`${hooks}/pre-receive`, '#!/bin/sh\necho "You can only read this repo"\nexit 1\n', { mode: 0o755 });
  await assertNothingChanges(box.push('shop', false), /You can only read this repo/);
  assert(links().shop);
  writeFileSync(`${hooks}/pre-receive`, '#!/bin/sh\n', { mode: 0o755 });
  assert.equal((await box.push('shop', false)).outcome, 'pushed');
});

// ── Pages that don't know the link yet ────────────────────────────────────

async function savePage(body: Record<string, ProductLine>, revisions: Record<string, number> = {}): Promise<SaveReply> {
  const { POST } = await import('../app/api/store/route');
  const res = await POST(new Request('http://localhost/api/store', {
    method: 'POST', body: JSON.stringify(body), headers: { 'x-pa-revisions': JSON.stringify(revisions) },
  }));
  return res.json();
}

test('an edit from a page that doesn\'t know the link is kept until something is pulled', async () => {
  const { sharing } = await box.share(box.url, 'shop');
  const page = everything();
  page.shop.entities.opp1.title = 'Edited late';
  assert.deepEqual((await savePage(page)).stale, undefined);
  assert.equal(store().entities.opp1.title, 'Edited late');

  // With another number it is an old copy, and it can't delete what it doesn't know is linked
  page.shop.entities.opp1.title = 'Old copy';
  assert.deepEqual((await savePage(page, { shop: sharing.revision - 1 })).stale, ['shop']);
  await savePage({ second: page.second });
  assert.equal(store().entities.opp1.title, 'Edited late');

  await box.push('shop', false);
  approveWithEdit(lastPushed(), title('opp2', 'Approver'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled');
  assert.equal(reply.sharing.isUnpulled, undefined);
  assert.deepEqual((await savePage(page)).stale, ['shop']);
  assert.deepEqual([store().entities.opp1.title, store().entities.opp2.title], ['Edited late', 'Approver']);
});

// ── After linking ─────────────────────────────────────────────────────────

test('my own first push, approved with an edit, is pulled as usual', async () => {
  await box.share(box.url, 'shop');
  await box.push('shop', false);
  change(addSolution('new1'));
  approveWithEdit(lastPushed(), title('opp2', 'Approver'));
  const reply = await box.pull('shop');
  assert(reply.outcome === 'pulled' && reply.keptChanges);
  assert(store().entities.new1);
  assert.equal(store().entities.opp2.title, 'Approver');
});

for (const pushed of [false, true]) {
  test(`someone else's version is approved after I linked mine${pushed ? ' and pushed it' : ''}: mine stays and is unlinked`, async () => {
    await box.share(box.url, 'shop');
    if (pushed) await box.push('shop', false);
    const theirs = sample();
    const edits: Edit[] = [title('opp1', 'Theirs'), (pl) => { pl.entities.sol1.stories!.push(story('story-9', 'Theirs')); }];
    for (const edit of edits) edit(theirs);
    box.repo.approve('shop', serializeSharedFile(theirs, localHash(theirs)));

    assert.equal((await box.push('shop', false)).outcome, 'pull-first');
    const before = box.storeText();
    assert.deepEqual(await box.pull('shop'), { outcome: 'unlinked', repoName: 'acme/shop' });
    assert.equal(box.storeText(), before);
    assert.deepEqual(links(), {});
  });
}

test('the answer to my first push got lost, and that push is approved: it is known as mine', async () => {
  for (const edit of [null, title('opp2', 'Approver')]) {
    box.repo.reset();
    box.repo.approve('other', '{}');
    box.writeLinks({});
    await box.share(box.url, 'shop');
    box.connection.losesReply = true;
    await assert.rejects(box.push('shop', false)).finally(() => { box.connection.losesReply = false; });
    assert.deepEqual(links().shop.sent, []);
    const branch = box.repo.branches().find((name) => name !== 'main')!;
    if (edit) approveWithEdit(box.repo.read(branch, 'shop'), edit);
    else box.repo.merge(branch);

    const reply = await box.pull('shop');
    assert.equal(reply.outcome, edit ? 'pulled' : 'up-to-date');
    assert(links().shop.base);
    if (edit) assert.equal(store().entities.opp2.title, 'Approver');
  }
});

/** What a tool that writes the file again can do: the line that tells whose push it was is gone. */
const withoutHash = (file: string, edit: Edit) => {
  const { pushedContentHash: _, ...content } = JSON.parse(file);
  edit(content);
  return `${JSON.stringify(content, null, 2)}\n`;
};

test('my push was edited on its branch without the hash, and squashed: it is still mine', async () => {
  await box.share(box.url, 'shop');
  await box.push('shop', false);
  change(addSolution('new1'));
  const { branch } = links().shop.sent[0];
  const edited = withoutHash(lastPushed(), title('opp2', 'Approver'));
  box.repo.commitOn(branch, 'shop', edited);
  box.repo.approve('shop', edited);
  assert.equal((await box.pull('shop')).outcome, 'pulled');
  assert(store().entities.new1);
  assert.equal(store().entities.opp2.title, 'Approver');
});

test('nothing tells whose push was approved: it is unlinked, and the app says that it can\'t tell', async () => {
  await box.share(box.url, 'shop');
  await box.push('shop', false);
  box.repo.approve('shop', withoutHash(lastPushed(), title('opp2', 'Approver')));
  const before = box.storeText();
  assert.deepEqual(await box.pull('shop'), { outcome: 'unlinked', repoName: 'acme/shop', isUnsure: true });
  assert.equal(box.storeText(), before);
});

// ── The page ──────────────────────────────────────────────────────────────

test('a second tab takes a new link in and keeps its edit, but not after a pull, and lets go of a link that ended', async () => {
  const { useAppStore } = await import('../app/lib/store');
  const state = () => useAppStore.getState();
  const info = { revision: 5, host: 'other', repoName: 'acme/shop' } as SharingInfo;
  const server = { sharing: {} as Record<string, SharingInfo> };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ exists: true, data: { shop: sample() }, sharing: server.sharing, mtime: 0, ok: true });
  const otherTab = new BroadcastChannel('pa-sharing');
  const hear = async (sharing: Record<string, SharingInfo>, done: () => boolean) => {
    server.sharing = sharing;
    otherTab.postMessage('linked-changed');
    while (!done()) await new Promise((next) => setTimeout(next, 10));
  };
  const edited = () => { const pl = sample(); title('opp1', 'Edited here')(pl); return pl; };
  try {
    useAppStore.setState({ productLines: { shop: edited() }, sharing: {} });
    state().startPolling();
    await hear({ shop: { ...info, isUnpulled: true } }, () => !!state().sharing.shop);
    assert.equal(state().productLines.shop.entities.opp1.title, 'Edited here');

    await hear({}, () => !state().sharing.shop);
    assert.equal(state().productLines.shop.entities.opp1.title, 'Edited here');

    await hear({ shop: info }, () => !!state().sharing.shop);
    assert.notEqual(state().productLines.shop.entities.opp1.title, 'Edited here');
  } finally {
    state().stopPolling();
    otherTab.close();
    globalThis.fetch = realFetch;
  }
});

test('the page saves first, links, and starts the push. A push that fails leaves it linked, a link that fails doesn\'t', async () => {
  const { useAppStore } = await import('../app/lib/store');
  const state = () => useAppStore.getState();
  const info: SharingInfo = { repoUrl: 'u', repoName: 'acme/shop', webUrl: 'u', host: 'other', revision: 5, isUnpulled: true };
  const asked: string[] = [];
  const replies: Record<string, object> = {
    '/api/store': { ok: true, mtime: 0 },
    '/api/sharing/share': { ok: false, error: 'Git said no' },
    '/api/sharing/push': { ok: false, error: 'You can only read this repo' },
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => { asked.push(String(input)); return Response.json(replies[String(input)]); };
  const isIdle = async () => { while (state().repoBusy.shop) await new Promise((next) => setTimeout(next, 10)); };
  try {
    useAppStore.setState({ productLines: { shop: sample() }, sharing: {}, repoNotes: {}, isHydrated: true });
    // An edit that isn't saved yet
    useAppStore.setState({ productLines: { shop: { ...sample(), name: 'Edited' } } });
    assert.equal(await state().shareProductLine('shop', 'u'), 'Git said no');
    assert.deepEqual(asked, ['/api/store', '/api/sharing/share']);
    assert.deepEqual([state().sharing, state().repoNotes], [{}, {}]);

    asked.length = 0;
    replies['/api/sharing/share'] = { ok: true, data: { sharing: info } };
    assert.equal(await state().shareProductLine('shop', 'u'), null);
    await isIdle();
    assert.deepEqual(asked, ['/api/sharing/share', '/api/sharing/push']);
    assert.deepEqual([state().sharing.shop, state().productLines.shop.name], [info, 'Edited']);
    assert.deepEqual(state().repoNotes.shop, { tone: 'error', text: 'You can only read this repo' });

    // The edit can't be saved, so what would be sent isn't what is on screen
    asked.length = 0;
    replies['/api/store'] = { ok: false, error: 'Disk full' };
    useAppStore.setState({ sharing: {}, productLines: { shop: { ...sample(), name: 'Again' } } });
    assert.match((await state().shareProductLine('shop', 'u'))!, /couldn't be saved, so nothing was linked/);
    assert.deepEqual([asked, state().sharing], [['/api/store'], {}]);
  } finally {
    useAppStore.setState({ isHydrated: false });
    globalThis.fetch = realFetch;
  }
});

test('the page lets go of the link when someone else\'s version is approved, and says so', async () => {
  const { useAppStore } = await import('../app/lib/store');
  const state = () => useAppStore.getState();
  const realFetch = globalThis.fetch;
  let isUnsure: true | undefined;
  globalThis.fetch = async (input) => Response.json(
    input === '/api/sharing/pull' ? { ok: true, data: { outcome: 'unlinked', repoName: 'acme/shop', isUnsure } } : { ok: true, mtime: 0 },
  );
  try {
    const mine = sample();
    useAppStore.setState({ productLines: { shop: mine }, sharing: { shop: { revision: 5 } as SharingInfo }, repoNotes: {} });
    await state().pullProductLine('shop');
    assert.deepEqual(state().sharing, {});
    assert.deepEqual(state().productLines.shop, mine);
    assert.equal(state().repoNotes.shop.text,
      "Someone else's version of Shop is approved in acme/shop. Your product line wasn't changed, and it isn't linked to that repo anymore.");
    isUnsure = true;
    await state().pullProductLine('shop');
    assert.match(state().repoNotes.shop.text, /^A version of Shop is approved in acme\/shop, and the app can't tell if it came from your push\. Your product line wasn't changed/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
