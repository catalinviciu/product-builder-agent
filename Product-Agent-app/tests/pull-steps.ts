/**
 * What the tests with real pushes and pulls have in common. Every test file that
 * imports it runs on its own, with its own temporary folder and Git repo.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { after, before, beforeEach } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { openSandbox, type Sandbox } from './sandbox';
import type { ProductLine } from '../app/lib/schemas';
import { brokenLinks } from '../app/lib/sharing/combine';
import { localHash, parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import { add, deleteItem, item, sample, type Edit } from './product-line';

export let box: Sandbox;
before(async () => { box = await openSandbox(); });
after(() => box?.close());
beforeEach(() => {
  rmSync(box.file('saved-copies'), { recursive: true, force: true });
  // What earlier tests pushed
  rmSync(box.file('sharing/sent'), { recursive: true, force: true });
  // The app's own copy of the repo. The empty one it only asks questions with can stay.
  const copies = box.file('sharing/repos');
  for (const name of existsSync(copies) ? readdirSync(copies) : []) {
    if (name !== '_probe.git') rmSync(`${copies}/${name}`, { recursive: true, force: true, maxRetries: 5 });
  }
});

export const nothing: Edit = () => {};
export const title = (id: string, to: string): Edit => (pl) => { pl.entities[id].title = to; };
export const addSolution = (id: string): Edit => (pl) => add(pl, item(id, 'solution', `New ${id}`, 'opp1'));
export const remove = (id: string): Edit => (pl) => deleteItem(pl, id);
export const OLD_TITLE = sample().entities.opp1.title;
/** The field in a pushed file that tells which push was approved. */
export const FIELD = 'pushedContentHash';

export const store = (): ProductLine => JSON.parse(box.storeText()).shop;
export const links = () => JSON.parse(readFileSync(box.file('sharing/links.json'), 'utf-8'));
export const change = (edit: Edit) => { const pl = store(); edit(pl); box.writeStore(pl); };

/** What is on this computer: my product line, and its link to the repo. */
function openLocally(mine: ProductLine, url: string, approved: { seq: number; base: object | null }) {
  mine.settings.codebasePath = 'C:/my/code';
  box.writeStore(mine);
  box.writeLinks({
    shop: { repoUrl: url, repoName: 'acme/shop', webUrl: url, host: 'other', revision: 1, sent: [], ...approved },
  });
}
const sampleAsShared = () => parseSharedFile(serializeSharedFile(sample()), 'shop')!;

/** Both people start from the same approved version. Theirs is approved, mine is only on this computer. */
export function start(mine: Edit, theirs: Edit | null, url = box.url, before = nothing) {
  box.repo.reset();
  const base = sampleAsShared();
  before(base);
  const blob = box.repo.approve('shop', serializeSharedFile(base));
  if (theirs) {
    const approved = structuredClone(base);
    theirs(approved);
    box.repo.approve('shop', serializeSharedFile(approved));
  }
  const local = structuredClone(base);
  mine(local);
  openLocally(local, url, { seq: 1, base: { blob, hash: localHash(base), seq: 1 } });
}

/**
 * An approved version, and a push of mine on top that waits for approval. Leaves the same as `start` and a
 * real push, without the slow push. open-request.test.ts compares the two.
 */
export function startPushed(edit: Edit) {
  start(edit, null);
  const [mine, linked, branch] = [store(), links(), 'product-agent/shop-1'];
  const content = serializeSharedFile(mine);
  const blob = box.repo.commit(branch, 'shop', content);
  linked.shop.seq = 2;
  const [commit, approvedCommit] = box.repo.tips(branch, 'main');
  linked.shop.sent.push({ blob, hash: localHash(mine), seq: 2, branch, commit, approvedCommit, isClosed: false });
  box.writeLinks(linked);
  mkdirSync(box.file('sharing/sent'), { recursive: true });
  writeFileSync(box.file('sharing/sent/shop.json'), JSON.stringify({ blob, content }));
  return branch;
}

/** The pull fails with this message and changes nothing. */
export async function assertPullFails(message: RegExp) {
  const before = box.storeText();
  await assert.rejects(box.pull('shop'), message);
  assert.equal(box.storeText(), before);
}

// ── Before the first approval ─────────────────────────────────────────────

/** Linked to a repo that is still empty, and never pushed. */
export function linkToEmptyRepo() {
  box.repo.reset();
  openLocally(sampleAsShared(), box.url, { seq: 0, base: null });
}

/** The file as the last push sent it. */
export const lastPushed = () => `${box.repo.read(links().shop.sent.at(-1).branch, 'shop')}\n`;

/**
 * A product line that was never approved. Each push sends it with one more edit.
 * Returns the file each push sent. These are real pushes, which are slow.
 */
export async function pushBeforeApproval(edits: Edit[]): Promise<string[]> {
  linkToEmptyRepo();
  // The repo already holds something else, so a push needs approval
  box.repo.approve('other', '{}');
  const sent: string[] = [];
  for (const edit of edits) {
    change(edit);
    assert.equal((await box.push('shop', false)).outcome, 'pushed');
    sent.push(lastPushed());
  }
  return sent;
}

/**
 * Leaves the same as `pushBeforeApproval` without pushing, for tests about what comes after. pushed-hash.test.ts
 * compares the two. Only the commits are missing, as they are in older records.
 */
export function asIfPushed(edits: Edit[]): string[] {
  linkToEmptyRepo();
  box.repo.approve('other', '{}');
  const linked = links();
  const sent = edits.map((edit, i) => {
    change(edit);
    const hash = localHash(store());
    const file = serializeSharedFile(store(), hash);
    const branch = `product-agent/shop-${i + 1}`;
    linked.shop.seq = i + 1;
    linked.shop.sent.push({ blob: box.repo.commit(branch, 'shop', file), hash, seq: i + 1, branch, isClosed: false });
    return file;
  });
  box.writeLinks(linked);
  return sent;
}

/** The approver changes something in the file that was sent, and approves that. */
export function approveWithEdit(sent: string, edit: Edit) {
  const file = JSON.parse(sent);
  edit(file);
  box.repo.approve('shop', `${JSON.stringify(file, null, 2)}\n`);
}

/** Pulls, checks that the approver's title arrived and nothing clashed, and returns the items. */
export async function pulledItems() {
  const reply = await box.pull('shop');
  assert.deepEqual(reply.outcome === 'clashes' ? reply.clashes : [], []);
  assert.equal(reply.outcome, 'pulled');
  assert.equal(store().entities.opp2.title, 'Approver');
  assert.deepEqual(brokenLinks(store()), []);
  return store().entities;
}
