/** Every story shows up on the story map. */
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { todayIso } from '../app/lib/schemas';
import { deriveIterationRows, findLinkedStory, getStoriesAt, orderStoriesForTraversal, storyNeighbours } from '../app/lib/story-map-utils';
import { sample, story } from './product-line';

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

test('previous and next follow the map of the open story\'s persona', () => {
  const stories = [
    story('a', 'Shop one'), { ...story('b', 'Deliver one'), persona: 'Courier' },
    story('c', 'Shop two'), { ...story('d', 'Deliver two'), persona: 'Courier' },
  ];
  const around = (id: string) => { const { prev, next } = storyNeighbours({ stories }, id); return [prev?.id, next?.id]; };
  assert.deepEqual(around('b'), [undefined, 'd']);
  assert.deepEqual(around('d'), ['b', undefined]);
  assert.deepEqual(around('a'), [undefined, 'c']);
  assert.deepEqual(around('gone'), [undefined, undefined]);
});

test('a link opens the story of its own solution, not another one with the same number', () => {
  const [first, second] = [sample(), { ...sample(), id: 'second' }];
  first.entities.sol2.stories = [story('story-1', 'Same number')];
  const lines = { shop: first, second };
  assert.deepEqual(findLinkedStory(lines, 'shop', 'story-1', 'sol2'), { productLineId: 'shop', solutionId: 'sol2' });
  assert.deepEqual(findLinkedStory(lines, 'shop', 'story-1', 'sol1'), { productLineId: 'shop', solutionId: 'sol1' });
  // An older link has no solution in it
  assert.equal(findLinkedStory(lines, 'second', 'story-1', null)?.productLineId, 'second');
  assert.equal(findLinkedStory(lines, 'shop', 'story-1', 'gone'), null);
});

test('today is the day where the user is', () => {
  const zone = process.env.TZ;
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-07-01T23:30:00Z') });
  try {
    process.env.TZ = 'Europe/Bucharest';
    assert.equal(todayIso(), '2026-07-02');
    process.env.TZ = 'America/New_York';
    assert.equal(todayIso(), '2026-07-01');
  } finally {
    mock.timers.reset();
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
});
