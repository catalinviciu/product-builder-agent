/** What the prompt for settling clashes says. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { upsertDataPoint } from '../app/lib/metrics';
import { buildClashPrompt } from '../app/lib/sharing/clash-prompt';
import { returnedText } from '../app/lib/sharing/clashes';
import { combine } from '../app/lib/sharing/combine';
import { updateStep } from '../app/lib/story-backbone';
import { attach, deleteItem, moveMetric, sample, text, type Edit } from './product-line';

const COPY = 'C:\\app\\data\\saved-copies\\shop-2026-02-01T10-00-00-000Z.json';

function promptFor(mine: Edit, theirs: Edit, start = sample()): string {
  const [m, t] = [mine, theirs].map((edit) => { const pl = structuredClone(start); edit(pl); return pl; });
  const result = combine(start, m, t);
  assert(!result.ok);
  return buildClashPrompt(m, { blob: 'b', copyPath: COPY, clashes: result.clashes.map((c) => ({ ...c, mineHash: '' })) });
}
/** The part about one clash. */
const about = (prompt: string, sentence: string) => prompt.split('\n### ').find((part) => part.includes(sentence))!;

test('it names the product line, the copy and every version of every clash, in full', () => {
  const long = (who: string) => `${who} starts here.\n\n${'A long text with "quotes" and ```code```. '.repeat(400)}\n${who} ends here.`;
  const edit = (who: string): Edit => (pl) => {
    pl.entities.opp1.description = long(who);
    pl.entities.sol1.stories![0].acceptanceCriteria = long(`${who} story`);
    pl.entities.sol2.status = who === 'Mine' ? 'dropped' : 'commit';
  };
  const prompt = promptFor(edit('Mine'), edit('Theirs'));
  for (const part of ['Product Line: Shop (id: shop)', COPY, 'settle 3 clashes', long('Mine'), long('Theirs'), long('Mine story'), long('Theirs story'), 'About I forget what I bought']) {
    assert(prompt.includes(part), part.slice(0, 60));
  }
  const status = about(prompt, 'the status of "Weekly list"');
  assert.match(status, /id: sol2/);
  assert.match(status, /<before>\nexplore\n<\/before>\n<mine>\ndropped\n<\/mine>\n<theirs>\ncommit\n<\/theirs>/);
});

test('it tells the agent how to settle them', () => {
  const prompt = promptFor((p) => { p.name = 'M'; }, (p) => { p.name = 'T'; });
  for (const rule of [
    /settle 1 clash in/, /combine them/, /one question at a time/, /Never rewrite a customer quote or a text in a test/,
    /Change only the fields listed/, /Don't add anything again that was deleted/, /press "Finish pull"/, /show me what was combined/, /put a text back/,
  ]) assert.match(prompt, rule);
  assert.match(about(prompt, 'the name of the product line'), /no tool for this, so tell me what to type in the app/);
  assert.doesNotMatch(prompt, /\u2014|undefined|\[object/);
});

test('a quote and a text in a test are marked as exact words', () => {
  const start = sample();
  start.entities.opp1.blocks.push({ id: 'q', type: 'quote', content: 'I forget' });
  const edit = (to: string): Edit => (p) => {
    p.entities.opp1.blocks[3] = { id: 'q', type: 'quote', content: to };
    p.entities.opp1.blocks[0] = text('opp1-one', 'one', to);
  };
  const prompt = promptFor(edit('Mine'), edit('Theirs'), start);
  assert.match(about(prompt, 'a quote in'), /Exact words/);
  assert.doesNotMatch(about(prompt, 'the "one" text in'), /Exact words/);
});

test('for a deleted item it shows what the other person changed, and says that it stays', () => {
  const part = about(promptFor((p) => deleteItem(p, 'sol2'), (p) => {
    p.entities.sol2.title = 'Monthly list';
    (p.entities.sol2.blocks[0] as { content: string }).content = 'Changed text';
  }), 'You deleted "Monthly list"');
  assert.match(part, /it stays when I finish the pull/);
  assert.match(part, /<mine>\n\(not there\)\n<\/mine>/);
  for (const shown of ['Weekly list', 'Weekly list one', 'Monthly list', 'Changed text']) assert(part.includes(shown), shown);
  assert(!part.includes('Weekly list two'), 'what did not change is left out');
});

test('a clash that keeping one side cannot settle says so', () => {
  const part = about(promptFor((p) => attach(p, 'm-free', 'a', 'A'), (p) => attach(p, 'm-free', 'b', 'B')), 'each put an outcome');
  assert.match(part, /has to change before the pull can be finished/);
});

test('every tool it names exists', () => {
  const edit = (to: string, n: number): Edit => (p) => {
    p.entities.opp1.title = to;
    (p.entities.opp1.blocks[0] as { content: string }).content = to;
    p.entities.sol1.stories![0].context = to;
    p.metrics[1].name = to;
    upsertDataPoint(p.metrics[1], '2026-03-02', n);
    updateStep(p.entities.sol1, p.entities.sol1.backbone![0].steps[0].id, { name: to });
    moveMetric(p, 'm-po2', n === 1 ? 'm-po1' : 'm-side');
  };
  const named = new Set(promptFor(edit('Mine', 1), edit('Theirs', 2)).match(/pa_[a-z_]*[a-z]/g));
  assert.deepEqual([...named].sort(), [
    'pa_record_metric_value', 'pa_reparent_metric', 'pa_update_block', 'pa_update_entity', 'pa_update_metric', 'pa_update_step', 'pa_update_story',
  ]);
  const source = (file: string) => readFileSync(path.join(__dirname, '..', file), 'utf-8');
  const tools = source('../mcp-server/src/tools/register.ts');
  for (const [name] of source('app/lib/sharing/clash-prompt.ts').matchAll(/pa_[a-z_]*[a-z]/g)) assert(tools.includes(`"${name}"`), name);
});

test('what is back after the pull is named, and can be deleted again', () => {
  assert.equal(returnedText([]), '');
  assert.equal(returnedText([{ name: '"Weekly list"', deletedBy: 'mine' }]), '"Weekly list" is back, because someone else changed or used it. You can delete it again.');
  const many = ['the story "A"', '"B"', '"C"', '"D"', '"E"'].map((name) => ({ name, deletedBy: 'theirs' as const }));
  assert.match(returnedText(many), /^Someone else deleted the story "A", "B", "C" and 2 more\. .*You can delete them again\.$/);
});
