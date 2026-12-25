/**
 * Edits made while a pull is running, through the page's own store. Its requests go
 * straight to the app's server code, and the test decides what happens in between.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { openSandbox, type Sandbox } from './sandbox';
import type { ProductLine, Story } from '../app/lib/schemas';
import { brokenLinks } from '../app/lib/sharing/combine';
import { localHash, parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import { sample, story, type Edit } from './product-line';

/** Warnings the person would see. The real toast needs a browser. */
const warnings: string[] = [];
require.cache[require.resolve('../components/ui/toast')] = {
  exports: { showToast: ({ message }: { message: string }) => warnings.push(message) },
} as NodeJS.Module;

/** Properties of each "ProductLinePulled" event. */
const events: object[] = [];

const nothing = async () => {};
/** What happens while the pull runs: before the server combines, after it, and before a save's reply arrives. */
let during = { beforeServer: nothing, afterServer: nothing, saveReply: nothing, recountReply: nothing };

let box: Sandbox;
let page: typeof import('../app/lib/store');
const realFetch = globalThis.fetch;

before(async () => {
  box = await openSandbox();
  const route = await import('../app/api/store/route');
  globalThis.fetch = async (input, init) => {
    if (input === '/api/store' && init?.method === 'POST') {
      const reply = await route.POST(new Request('http://localhost/api/store', init));
      await during.saveReply();
      return reply;
    }
    if (input === '/api/store') return route.GET();
    if (input === '/api/sharing/recount') {
      const { productLineId, shown: listed } = JSON.parse(String(init?.body));
      const data = await box.recount(productLineId, listed);
      await during.recountReply();
      return Response.json({ ok: true, data });
    }
    await during.beforeServer();
    const { shown: list, confirmed } = JSON.parse(String(init?.body));
    if (input !== '/api/sharing/finish-pull') assert.equal(input, '/api/sharing/pull');
    const data = input === '/api/sharing/pull' ? await box.pull('shop', list) : await box.finishPull('shop', list, confirmed);
    await during.afterServer();
    return Response.json({ ok: true, data });
  };
  page = await import('../app/lib/store');
  const { analyticsEmitter } = await import('../app/lib/analytics-events');
  analyticsEmitter.on('ProductLinePulled', (properties) => events.push(properties));
});
after(() => { globalThis.fetch = realFetch; return box?.close(); });
beforeEach(() => {
  warnings.length = 0;
  events.length = 0;
  during = { beforeServer: nothing, afterServer: nothing, saveReply: nothing, recountReply: nothing };
});

const state = () => page.useAppStore.getState();
const shown = () => state().productLines.shop;
const onServer = (): ProductLine => JSON.parse(box.storeText()).shop;
const setTitle = (id: string, title: string) => state().updateEntity(id, { title });
const storiesOf = (pl: ProductLine) => pl.entities.sol1.stories!;
const saveEdits = async () => assert.equal(await page.flushSave(), true);

/** Theirs is approved. Mine is on this computer and open on the page. */
async function openPage(mine: Edit, theirs: Edit) {
  const base = parseSharedFile(serializeSharedFile(sample()), 'shop')!;
  box.repo.reset();
  const blob = box.repo.approve('shop', serializeSharedFile(base));
  const [local, approved] = [structuredClone(base), structuredClone(base)];
  mine(local);
  theirs(approved);
  box.repo.approve('shop', serializeSharedFile(approved));
  box.writeStore(local);
  box.writeLinks({
    shop: {
      repoUrl: box.url, repoName: 'acme/shop', webUrl: box.url, host: 'other', revision: Date.now(), seq: 1,
      base: { blob, hash: localHash(base), seq: 1 }, sent: [],
    },
  });
  page.useAppStore.setState({ isHydrated: false, repoNotes: {}, clashLists: {}, finishConfirm: null, storyDetailOpen: false, storyDetailSolutionId: null, storyDetailStoryId: null });
  await state().hydrate();
  await saveEdits();
}

/** The page shows a complete tree, and the server has the same one. */
async function assertSaved() {
  await saveEdits();
  assert.deepEqual(brokenLinks(shown()), []);
  assert.equal(localHash(onServer()), localHash(shown()));
}

const theirTitle: Edit = (pl) => { pl.entities.opp2.title = 'Theirs'; };
const addStory = (added: Story): Edit => (pl) => { storiesOf(pl).push(added); };

// ── The person's new story gets another number ────────────────────────────

const TEXT = { narrative: { role: 'shopper', action: 'pay', benefit: 'done' }, acceptanceCriteria: 'Given a basket' };

/** An edit of one story, the way the story panel makes it. */
function editStory(id: string, patch: Partial<Story>) {
  state().updateEntity('sol1', { stories: storiesOf(shown()).map((s) => (s.id === id ? { ...s, ...patch } : s)) });
}

for (const [what, context] of [['with text', 'Why'], ['with only a title', undefined]] as const) {
  test(`a new story ${what} gets another number while it is edited: the edit stays on it`, async () => {
    const theirs = { ...story('story-3', 'Theirs'), context };
    await openPage(addStory({ ...story('story-3', 'Mine'), context }), addStory(theirs));
    state().openStoryDetail('sol1', 'story-3');
    during.afterServer = async () => {
      state().setStoryDone('sol1', 'story-3', true);
      editStory('story-3', TEXT);
    };
    await state().pullProductLine('shop');

    const [other, mine] = ['Theirs', 'Mine'].map((title) => storiesOf(shown()).find((s) => s.title === title)!);
    assert.deepEqual([other?.id, mine?.id], ['story-3', 'story-4']);
    assert.deepEqual([other.done, other.acceptanceCriteria, other.context], [undefined, undefined, context]);
    assert.deepEqual([mine.done, mine.acceptanceCriteria, mine.narrative], [true, TEXT.acceptanceCriteria, TEXT.narrative]);
    assert.equal(storiesOf(shown()).length, 4);
    assert.equal(state().storyDetailStoryId, 'story-4', 'the open story is still the same story');
    assert.deepEqual(warnings, []);
    await assertSaved();
  });

  test(`a story ${what} added during the pull has the number the pull gives out: every story stays`, async () => {
    await openPage(addStory({ ...story('story-3', 'Mine'), context }), addStory({ ...story('story-3', 'Theirs'), context }));
    during.afterServer = async () => {
      state().updateEntity('sol1', { stories: [...storiesOf(shown()), { ...story('story-4', 'Late'), context }] });
      state().setStoryDone('sol1', 'story-3', true);
      state().openStoryDetail('sol1', 'story-4');
    };
    await state().pullProductLine('shop');

    const added = storiesOf(shown()).slice(2).map((s) => [s.id, s.title, s.done]).sort();
    assert.deepEqual(added, [['story-3', 'Theirs', undefined], ['story-4', 'Mine', true], ['story-5', 'Late', undefined]]);
    assert.equal(state().storyDetailStoryId, 'story-5', 'the open story is still the same story');
    assert.deepEqual(warnings, []);
    await assertSaved();
  });
}

test('a story added during the pull has the number of their new story: both stay and the open one stays open', async () => {
  await openPage(() => {}, addStory(story('story-3', 'Theirs')));
  during.afterServer = async () => {
    state().updateEntity('sol1', { stories: [...storiesOf(shown()), story('story-3', 'Late')] });
    state().openStoryDetail('sol1', 'story-3');
  };
  await state().pullProductLine('shop');
  assert.deepEqual(storiesOf(shown()).slice(2).map((s) => [s.id, s.title]).sort(), [['story-3', 'Theirs'], ['story-4', 'Late']]);
  assert.equal(state().storyDetailStoryId, 'story-4');
  await assertSaved();
});

// ── The same title edited more than once ──────────────────────────────────

test('a title is edited, saved and edited again during the pull: the last text stays, and so does another edit', async () => {
  await openPage((pl) => { pl.entities.sol2.title = 'Mine'; }, theirTitle);
  during.beforeServer = async () => { setTitle('opp1', 'First'); await saveEdits(); };
  during.afterServer = async () => { setTitle('opp1', 'Second'); setTitle('sol1', 'Also'); };
  await state().pullProductLine('shop');
  const titles = ['opp1', 'sol1', 'sol2', 'opp2'].map((id) => shown().entities[id].title);
  assert.deepEqual(titles, ['Second', 'Also', 'Mine', 'Theirs']);
  assert.deepEqual(warnings, []);
  await assertSaved();
});

test('the reply of that save arrives after the pull: the last text still stays', async () => {
  await openPage(() => {}, theirTitle);
  let releaseSave = () => {};
  during.beforeServer = async () => {
    during.saveReply = () => new Promise<void>((done) => { releaseSave = done; });
    setTitle('opp1', 'First');
    void page.flushSave();
    while (onServer().entities.opp1.title !== 'First') await new Promise((done) => setTimeout(done, 10));
  };
  during.afterServer = async () => {
    setTitle('opp1', 'Second');
    setTimeout(() => { during.saveReply = nothing; releaseSave(); }, 100);
  };
  await state().pullProductLine('shop');
  assert.deepEqual([shown().entities.opp1.title, shown().entities.opp2.title], ['Second', 'Theirs']);
  assert.deepEqual(warnings, []);
  await assertSaved();
});

test('a save that comes too late for the pull is not counted as part of it', async () => {
  await openPage(() => {}, theirTitle);
  during.afterServer = async () => {
    setTitle('opp1', 'First');
    await saveEdits();
    setTitle('sol1', 'Also');
  };
  await state().pullProductLine('shop');
  const titles = ['opp1', 'sol1', 'opp2'].map((id) => shown().entities[id].title);
  assert.deepEqual(titles, ['First', 'Also', 'Theirs']);
  assert.deepEqual(warnings, []);
  await assertSaved();
});

test('the only late edit was already turned down by the server: it is saved after the pull', async () => {
  await openPage(() => {}, theirTitle);
  during.afterServer = async () => { setTitle('opp1', 'Late'); await saveEdits(); };
  await state().pullProductLine('shop');
  assert.deepEqual(warnings, []);
  await saveEdits();
  assert.deepEqual([onServer().entities.opp1.title, onServer().entities.opp2.title], ['Late', 'Theirs']);
  await assertSaved();
});

test('an edit made while the page is still saving for the pull reaches the server before the pull', async () => {
  await openPage(() => {}, theirTitle);
  setTitle('opp1', 'First');
  during.saveReply = async () => { during.saveReply = nothing; setTitle('sol1', 'Also'); };
  let sent = '';
  during.beforeServer = async () => { sent = onServer().entities.sol1.title; };
  await state().pullProductLine('shop');
  assert.equal(sent, 'Also');
  assert.deepEqual([shown().entities.opp1.title, shown().entities.sol1.title], ['First', 'Also']);
  await assertSaved();
});

test('something a coding agent added during the pull is still there after a late edit', async () => {
  await openPage(() => {}, theirTitle);
  during.beforeServer = async () => {
    const pl = onServer();
    pl.entities.asm1.title = 'Agent';
    storiesOf(pl).push(story('story-3', 'Agent'));
    box.writeStore(pl);
  };
  during.afterServer = async () => { setTitle('opp1', 'Late'); };
  await state().pullProductLine('shop');
  assert.deepEqual(['opp1', 'opp2', 'asm1'].map((id) => shown().entities[id].title), ['Late', 'Theirs', 'Agent']);
  assert(storiesOf(shown()).some((s) => s.title === 'Agent'));
  await assertSaved();
});

test('a late edit of something the approved version changed: the approved version wins, with a warning', async () => {
  await openPage(() => {}, theirTitle);
  during.afterServer = async () => { setTitle('opp2', 'Late'); };
  await state().pullProductLine('shop');
  assert.equal(shown().entities.opp2.title, 'Theirs');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /wasn't saved because a newer version was pulled/);
  await assertSaved();
});

// ── Clashes on the page ───────────────────────────────────────────────────

const describe = (to: string): Edit => (pl) => { pl.entities.opp1.description = to; };
const note = () => state().repoNotes.shop?.text;

test('a pull with a clash offers to finish it, asks first, and then keeps my version and a late edit', async () => {
  await openPage(describe('Mine'), (pl) => { describe('Theirs')(pl); theirTitle(pl); });
  await state().pullProductLine('shop');
  assert.equal(state().clashLists.shop.clashes.length, 1);
  assert.equal(shown().entities.opp2.title, sample().entities.opp2.title);
  assert.deepEqual(events, []);

  await state().finishPull('shop');
  assert.deepEqual(state().finishConfirm, { id: 'shop', unsettled: 1 });
  assert.deepEqual(events, []);

  during.afterServer = async () => { setTitle('sol1', 'Late'); };
  await state().finishPull('shop', true);
  assert.deepEqual([state().finishConfirm, state().clashLists.shop], [null, undefined]);
  assert.deepEqual([shown().entities.opp1.description, shown().entities.opp2.title, shown().entities.sol1.title], ['Mine', 'Theirs', 'Late']);
  assert.match(note(), /You have the latest approved version, and your changes were kept/);
  assert.deepEqual(events, [{}]);
  assert.deepEqual(warnings, []);
  await assertSaved();
});

test('a clash settled on the page is finished without a question', async () => {
  await openPage(describe('Mine'), describe('Theirs'));
  await state().pullProductLine('shop');
  state().updateEntity('opp1', { description: 'Both' });
  await state().finishPull('shop');
  assert.equal(state().finishConfirm, null);
  assert.equal(shown().entities.opp1.description, 'Both');
  await assertSaved();
});

test('an item I deleted is back after finishing, and the app says so', async () => {
  await openPage((pl) => { pl.entities.opp1.children = ['sol1']; delete pl.entities.sol2; }, (pl) => { pl.entities.sol2.description = 'Theirs'; });
  await state().pullProductLine('shop');
  await state().finishPull('shop', true);
  assert.equal(shown().entities.sol2.description, 'Theirs');
  assert.match(note(), /"Weekly list" is back, .* You can delete it again\./);
  await assertSaved();
});

test('when finishing fails, it can be tried again', async () => {
  await openPage(describe('Mine'), describe('Theirs'));
  await state().pullProductLine('shop');
  state().markClashPromptCopied('shop');
  const list = state().clashLists.shop;
  const serve = globalThis.fetch;
  globalThis.fetch = async (input, init) => (input === '/api/sharing/finish-pull' ? Response.json({ ok: false, error: 'No connection' }) : serve(input, init));
  try {
    await state().finishPull('shop', true);
  } finally {
    globalThis.fetch = serve;
  }
  assert.equal(note(), 'No connection');
  assert.deepEqual([state().clashLists.shop, shown().entities.opp1.description], [list, 'Mine']);
});

/** Runs with a localStorage, which the page keeps the clash box in. Gives it back what a reload does. */
async function withStorage(run: (reload: () => Promise<void>) => Promise<void>) {
  const saved = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value), removeItem: (key: string) => void saved.delete(key),
  };
  Object.assign(globalThis, { window: { localStorage }, localStorage });
  try {
    await run(async () => {
      page.useAppStore.setState({ clashLists: {}, isHydrated: false });
      await state().hydrate();
    });
    assert.deepEqual([...saved.keys()].filter((key) => key.startsWith('pa-clashes')), [], 'the box is not kept after the pull');
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

test('after a reload the clash box is the same, and a settled clash stays settled', () => withStorage(async (reload) => {
  await openPage(describe('Mine'), describe('Theirs'));
  await state().pullProductLine('shop');
  state().markClashPromptCopied('shop');
  const list = state().clashLists.shop;
  await reload();
  assert.deepEqual(state().clashLists.shop, list);
  state().updateEntity('opp1', { description: 'Both' });
  await state().pullProductLine('shop');
  const again = state().clashLists.shop;
  assert.deepEqual([again.promptCopied, again.clashes[0].isSettled, again.clashes[0].copyPath], [true, true, list.clashes[0].copyPath]);
  await state().finishPull('shop');
  assert.deepEqual([state().finishConfirm, state().clashLists.shop, shown().entities.opp1.description], [null, undefined, 'Both']);
}));

test('closing the box only hides it, and a second pull that fails keeps it', async () => {
  await openPage(describe('Mine'), describe('Theirs'));
  await state().pullProductLine('shop');
  state().hideClashes('shop');
  assert.equal(state().clashLists.shop.isHidden, true);
  await state().pullProductLine('shop');
  const list = state().clashLists.shop;
  assert.equal(!!list.isHidden, false);
  during.beforeServer = async () => { throw new Error('offline'); };
  await state().pullProductLine('shop');
  assert.deepEqual([state().clashLists.shop, state().repoNotes.shop.tone], [list, 'error']);
});

test('a finish that brings a new list asks for the new prompt first', async () => {
  await openPage(describe('Mine'), describe('Theirs'));
  await state().pullProductLine('shop');
  state().markClashPromptCopied('shop');
  const approved = parseSharedFile(box.repo.read('main', 'shop'), 'shop')!;
  describe('Newest')(approved);
  box.repo.approve('shop', serializeSharedFile(approved));
  await state().finishPull('shop', true);
  const { promptCopied, clashes } = state().clashLists.shop;
  assert.deepEqual([promptCopied, clashes[0].theirs], [false, 'Newest']);
});

async function until(isDone: () => boolean) {
  for (let tries = 0; !isDone(); tries++) {
    assert(tries < 3000, 'it took too long');
    await new Promise((next) => setTimeout(next, 10));
  }
}

test('when the page reloads twice, the last count is the one that stays', () => withStorage(async (reload) => {
  const two = (who: string): Edit => (pl) => { for (const id of ['opp1', 'sol1']) pl.entities[id].title = who; };
  await openPage(two('Mine'), two('Theirs'));
  await state().pullProductLine('shop');
  const settle = (id: string) => { const pl = onServer(); pl.entities[id].title = 'Both'; box.writeStore(pl); };
  const waiting: (() => void)[] = [];
  during.recountReply = () => new Promise<void>((answer) => waiting.push(answer));
  settle('opp1');
  await reload();
  await until(() => waiting.length === 1);
  settle('sol1');
  await reload();
  await until(() => waiting.length === 2);
  const settled = () => state().clashLists.shop.clashes.filter((c) => c.isSettled).length;
  waiting[0]();
  await new Promise((next) => setTimeout(next, 50));
  waiting[1]();
  await until(() => settled() === 2);
  during.recountReply = nothing;
  await state().finishPull('shop');
}));

test('counting again changes nothing, and doesn\'t ask the repo', async () => {
  await openPage(describe('Mine'), describe('Theirs'));
  await state().pullProductLine('shop');
  const list = state().clashLists.shop;
  const before = [box.storeText(), readFileSync(box.file('sharing/links.json'), 'utf-8')];
  assert.equal((await box.recount('shop', list)).clashes.length, 1);
  await assert.rejects(box.recount('shop', { ...list, blob: '1'.repeat(40) }), /not allowed/);
  assert.deepEqual([box.storeText(), readFileSync(box.file('sharing/links.json'), 'utf-8')], before);
});

test('after a reload, clashes a coding agent settled meanwhile are not counted', () => withStorage(async (reload) => {
  const three = (who: string): Edit => (pl) => { for (const id of ['opp1', 'sol1', 'sol2']) pl.entities[id].title = who; };
  await openPage(three('Mine'), three('Theirs'));
  await state().pullProductLine('shop');
  state().markClashPromptCopied('shop');
  const pl = onServer();
  pl.entities.opp1.title = 'Both';
  pl.entities.sol1.title = 'Theirs';
  box.writeStore(pl);
  await reload();
  const settled = () => Object.fromEntries(state().clashLists.shop.clashes.map((c) => [c.place.id, [!!c.isSettled, !!c.isGone, c.mine]]));
  await until(() => settled().opp1[0]);
  assert.deepEqual(settled(), { opp1: [true, false, 'Both'], sol1: [true, true, 'Mine'], sol2: [false, false, 'Mine'] });
  assert.equal(state().clashLists.shop.promptCopied, true);
  await state().finishPull('shop');
  assert.deepEqual(state().finishConfirm, { id: 'shop', unsettled: 1 });
  await state().finishPull('shop', true);
  assert.deepEqual(['opp1', 'sol1', 'sol2'].map((id) => shown().entities[id].title), ['Both', 'Theirs', 'Mine']);
}));

test('a clash box from before a pull that another browser finished goes away, and clashes with nothing', () => withStorage(async (reload) => {
  await openPage(describe('Mine'), describe('Theirs'));
  await state().pullProductLine('shop');
  const old = state().clashLists.shop;
  // The other browser finishes, and then mine and a newer text get approved
  assert.equal((await box.finishPull('shop', old, true)).outcome, 'pulled');
  box.repo.approve('shop', serializeSharedFile(onServer()));
  await box.pull('shop');
  const newest = onServer();
  describe('Newest')(newest);
  box.repo.approve('shop', serializeSharedFile(newest));

  await reload();
  assert.deepEqual(state().clashLists, {});
  // A page that still shows the box sends the old list
  const reply = await box.pull('shop', old);
  assert.equal(reply.outcome, 'pulled');
  assert.equal(onServer().entities.opp1.description, 'Newest');
  await state().pullProductLine('shop');
}));
