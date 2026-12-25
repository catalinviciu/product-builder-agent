/** Going back after a decline: what was sent goes, what came after it stays. The rules, without Git. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProductLine } from '../app/lib/schemas';
import { BACK_WORDS } from '../app/lib/sharing/clashes';
import { brokenLinks, combine } from '../app/lib/sharing/combine';
import { sharingInfo, waitingPush, type LinkRecord } from '../app/lib/sharing/links';
import { carryForward, withPulledNumbers } from '../app/lib/sharing/sent';
import { localHash, parseSharedFile, serializeSharedFile } from '../app/lib/sharing/shared-file';
import { add, attach, deleteItem, item, sample, story, type Edit } from './product-line';

const BASE = parseSharedFile(serializeSharedFile(sample()), 'shop')!;
const all = (...edits: Edit[]): Edit => (pl) => edits.forEach((edit) => edit(pl));
const edited = (pl: ProductLine, edit: Edit) => { const out = structuredClone(pl); edit(out); return out; };
const title = (id: string, to: string): Edit => (pl) => { pl.entities[id].title = to; };
const addItem = (id: string): Edit => (pl) => add(pl, item(id, 'opportunity', id, 'po1'));
const addStory = (name: string): Edit => (pl) => { pl.entities.sol1.stories!.push(story('story-3', name)); };

/** Pushed, and then pulled someone else's version while the request waited. */
function pullWhileWaiting(sent: ProductLine, tree: ProductLine, approved: ProductLine, start = BASE) {
  const pulled = combine(start, tree, approved);
  assert(pulled.ok, 'the pull clashed');
  const carried = carryForward(start, withPulledNumbers(sent, pulled.productLine, pulled.renumbered), approved);
  assert(carried);
  return { tree: pulled.productLine, sent: carried };
}
function goBack(sent: ProductLine, tree: ProductLine, approved: ProductLine) {
  const result = combine(sent, tree, approved);
  assert(result.ok, result.ok ? '' : result.clashes.map((c) => c.text).join());
  assert.deepEqual(brokenLinks(result.productLine), []);
  return result.productLine;
}

const DECLINED = all(
  title('opp1', 'Declined'), addItem('declined'), (pl) => deleteItem(pl, 'sol2'),
  (pl) => attach(pl, 'm-free', 'declined-po', 'Declined outcome'), addStory('Declined story'),
);

test('without later edits, the tree is the approved version again', () => {
  const sent = edited(BASE, DECLINED);
  assert.equal(localHash(goBack(sent, sent, BASE)), localHash(BASE));
});

test('later edits stay, and everything that was declined goes', () => {
  const sent = edited(BASE, DECLINED);
  const later = all(title('opp2', 'Later'), addItem('later'), (pl) => deleteItem(pl, 'asm1'));
  const back = goBack(sent, edited(sent, later), BASE);
  assert.equal(localHash(back), localHash(edited(BASE, later)));
});

test('a declined text that was edited again is a clash', () => {
  const sent = edited(BASE, title('opp1', 'Declined'));
  const result = combine(sent, edited(sent, title('opp1', 'Reworked')), BASE);
  assert(!result.ok);
  assert.deepEqual(result.clashes.map((c) => c.key), ['item:opp1:title']);
});

test('after pulling Ana\'s version in between, hers is not taken for a later edit of mine', () => {
  const sent = edited(BASE, DECLINED);
  const ana = edited(BASE, all(title('opp2', 'Ana'), addItem('ana')));
  const now = pullWhileWaiting(sent, edited(sent, title('po1', 'Later')), ana);
  assert.equal(localHash(goBack(now.sent, now.tree, ana)), localHash(edited(ana, title('po1', 'Later'))));

  // She takes part of it back, and changes the rest again
  const newest = edited(ana, all((pl) => deleteItem(pl, 'ana'), title('opp2', 'Ana again')));
  assert.equal(localHash(goBack(now.sent, now.tree, newest)), localHash(edited(newest, title('po1', 'Later'))));
});

test('after two pulls in between, also with a clash that kept what I sent', () => {
  const sent = edited(BASE, title('opp1', 'Declined'));
  const ana1 = edited(BASE, all(title('opp1', 'Ana'), title('opp2', 'Ana')));
  // The pull was finished with my version of the clash
  const tree1 = edited(ana1, title('opp1', 'Declined'));
  const sent1 = carryForward(BASE, sent, ana1)!;
  assert.equal(localHash(sent1), localHash(tree1));
  const ana2 = edited(ana1, title('sol1', 'Ana'));
  const now = pullWhileWaiting(sent1, tree1, ana2, ana1);
  assert.equal(localHash(goBack(now.sent, now.tree, ana2)), localHash(ana2));
});

test('a declined story that got another number in a pull goes, and Ana\'s stays', () => {
  const sent = edited(BASE, addStory('Declined story'));
  const ana = edited(BASE, addStory('Ana story'));
  const now = pullWhileWaiting(sent, sent, ana);
  assert.deepEqual(now.tree.entities.sol1.stories!.map((s) => s.title).slice(2).sort(), ['Ana story', 'Declined story']);
  assert.equal(localHash(goBack(now.sent, now.tree, ana)), localHash(ana));
});

test('something new under a declined item keeps that item', () => {
  const sent = edited(BASE, addItem('declined'));
  const tree = edited(sent, (pl) => add(pl, item('later', 'solution', 'Later', 'declined')));
  const result = combine(sent, tree, BASE);
  assert(!result.ok);
  const listed = new Map(result.clashes.map((c) => [c.key, { mineHash: 'x' }]));
  const finished = combine(sent, tree, BASE, { listed, theirs: BASE });
  assert(finished.ok);
  assert.deepEqual(finished.productLine.entities.declined.children, ['later']);
});

test('in a record from before pushes noted whether they still wait, an approved push does not wait', () => {
  // As the app wrote them then: the link to the request went away once that push was approved
  const version = (seq: number) => ({ blob: `${seq}`, hash: `${seq}`, seq });
  const record = (requestUrl: object, baseSeq = 3): LinkRecord => ({
    repoUrl: '', repoName: '', webUrl: '', host: 'gitlab', revision: 2, seq: 3, base: version(baseSeq), sent: [{ ...version(2), branch: 'b', ...requestUrl }],
  });
  const link = { requestUrl: 'https://gitlab.example/new' };
  const offered = (r: LinkRecord) => { const { canGoBack, requestUrl } = sharingInfo(r); return [!!waitingPush(r), !!canGoBack, !!requestUrl]; };
  // Approved, and then someone else's version was pulled
  assert.deepEqual(offered(record({})), [false, false, false]);
  // Someone else's version was pulled while it waited
  assert.deepEqual(offered(record(link)), [true, true, true]);
  // Nothing was pulled since, and the server never gave a link
  assert.deepEqual(offered(record({}, 1)), [true, true, false]);
});

test('after going back, no clash says that someone else did something', () => {
  const many = (who: string): Edit => (pl) => {
    title('opp1', who)(pl);
    Object.assign(pl.entities.opp1.blocks[0], { label: who });
    pl.name = who;
    pl.personas![0].name = who;
    pl.metrics[1].name = who;
    pl.metrics[1].dataSeries = [{ date: '2026-02-01', value: who.length }];
    pl.entities.sol1.stories![0].title = who;
    pl.entities.sol1.stories![0].context = who;
  };
  const sent = edited(BASE, many('Declined'));
  const [change, remove]: Edit[] = [all(many('Later on'), title('sol2', 'Changed')), (pl) => { deleteItem(pl, 'sol2'); pl.entities.sol1.stories!.shift(); }];
  for (const [mine, theirs] of [[edited(sent, change), edited(BASE, remove)], [edited(sent, remove), edited(BASE, all(title('sol2', 'Ana')))], [edited(sent, change), BASE]]) {
    const result = combine(sent, mine, theirs, { listed: new Map(), theirs, words: BACK_WORDS });
    assert(!result.ok);
    for (const { text } of result.clashes) assert.doesNotMatch(text, /someone else/i);
    const deleted = result.clashes.filter((c) => c.key === 'item:sol2:deleted').map((c) => c.text);
    if (mine.entities.sol2 && !theirs.entities.sol2) assert.deepEqual(deleted, ['"Changed" isn\'t in the approved version, and you changed or used it after the push.']);
    if (!mine.entities.sol2) assert.deepEqual(deleted, ['You deleted "Ana" after the push, and the approved version still uses it or is different there.']);
  }
});
