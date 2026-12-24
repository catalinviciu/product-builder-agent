/** What the box about clashes shows, in each state. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClashBox } from '../app/components/RepoPanel';

function shown(settled: (boolean | 'deleted')[], promptCopied: boolean, sentBlob?: string) {
  const clashes = settled.map((state, i) => ({
    key: `k${i}`, place: { kind: 'item' as const, id: 'a', field: state === 'deleted' ? 'deleted' : 'title' }, text: '', where: '', copyPath: '',
    ...(state === true ? { isSettled: true as const } : {}),
  }));
  const nothing = () => {};
  const html = renderToStaticMarkup(createElement(ClashBox, {
    box: { clashes, blob: '', listed: [], promptCopied, sentBlob }, busy: false, onCopy: nothing, onFinish: nothing, onHide: nothing,
  }));
  return {
    text: html.replace(/<[^>]+>/g, '|'),
    buttons: [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, inside]) => inside.replace(/<[^>]+>/g, '')).filter(Boolean),
  };
}

test('it says how many clashes there are, and offers only the prompt', () => {
  const { text, buttons } = shown([false, false, false], false);
  assert.match(text, /\|3 clashes to settle\|/);
  assert.match(text, /Nothing was pulled yet\. Copy the prompt/);
  assert.deepEqual(buttons, ['Copy prompt']);
  assert.match(shown([false], false).text, /\|1 clash to settle\|/);
});

test('once the prompt is copied, it offers to finish the pull', () => {
  const { text, buttons } = shown([false, false], true);
  assert.match(text, /Prompt copied\. When the clashes are settled, finish the pull\./);
  assert.deepEqual(buttons, ['Finish pull', 'Copy the prompt again']);
});

test('settled clashes are not counted, and with none left the pull can be finished', () => {
  assert.match(shown([true, false, false], false).text, /\|2 clashes to settle\|/);
  const { text, buttons } = shown([true, true], false);
  assert.match(text, /\|All clashes are settled\|/);
  assert.deepEqual(buttons, ['Finish pull', 'Copy prompt']);
  // Nothing is left to do about a deleted thing
  assert.match(shown([true, 'deleted'], false).text, /\|All clashes are settled\|/);
});

test('it speaks of one clash as one', () => {
  for (const sentBlob of [undefined, 'abc']) {
    assert.match(shown([false], false, sentBlob).text, /goes through it with you/);
    assert.match(shown([false], true, sentBlob).text, /When the clash is settled, finish/);
    assert.match(shown([true, false], false, sentBlob).text, /goes through it with you/);
    assert.match(shown([true], false, sentBlob).text, /\|The clash is settled\|/);
    assert.match(shown([false, false], false, sentBlob).text, /goes through them with you/);
  }
});

test('for going back, it does not talk about a pull that never happened', () => {
  assert.match(shown([false], false, 'abc').text, /Nothing was changed yet\. Copy the prompt/);
  assert.match(shown([true], false, 'abc').text, /Nothing was changed yet\. Finish the pull/);
});
