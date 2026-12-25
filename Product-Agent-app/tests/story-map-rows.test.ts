/** Every story shows up on the story map. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deriveIterationRows, getStoriesAt, orderStoriesForTraversal } from '../app/lib/story-map-utils';
import { story } from './product-line';

const column = { activity: 'Buy', task: 'Pay' };

test('a walking skeleton or general availability story with another label stays on the map', () => {
  const stories = [
    story('a', 'Pay by card'),
    { ...story('b', 'Pay by phone'), iteration: { kind: 'ws' as const, label: 'Walking Skeleton' } },
    { ...story('c', 'Pay in parts'), iteration: { kind: 'ga' as const, label: 'GA' } },
    { ...story('d', 'Pay later'), iteration: { kind: 'ga' as const, label: 'General availability' } },
  ];
  assert.deepEqual(deriveIterationRows(stories).map((r) => r.kind), ['ws', 'ga']);
  assert.deepEqual(orderStoriesForTraversal(stories, [column]).map((s) => s.id), ['a', 'b', 'c', 'd']);
});

test('enhancements with different labels keep their own rows', () => {
  const stories = ['One', 'Two'].map((label) => ({ ...story(label, label), iteration: { kind: 'enh' as const, label } }));
  const rows = deriveIterationRows(stories);
  assert.deepEqual(rows.map((r) => getStoriesAt(stories, column, r).map((s) => s.id)), [['One'], ['Two']]);
});
