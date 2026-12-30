/** Every story shows up on the story map. */
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { todayIso, type StoryMapStep } from '../app/lib/schemas';
import { resolveBackbone } from '../app/lib/story-backbone';
import { deriveIterationRows, findLinkedStory, getStoriesAt, orderStoriesForTraversal, personaForNewStory, personasOfActivity, storyNeighbours } from '../app/lib/story-map-utils';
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

test('previous and next follow the whole map, whoever a story is for', () => {
  const stories = [
    story('a', 'Shop one'), { ...story('b', 'Deliver one'), persona: 'Courier' },
    story('c', 'Shop two'), { ...story('d', 'Deliver two'), persona: 'Courier' },
  ];
  const around = (id: string) => { const { prev, next } = storyNeighbours({ stories }, id); return [prev?.id, next?.id]; };
  assert.deepEqual(['a', 'b', 'd', 'gone'].map(around), [[undefined, 'b'], ['a', 'c'], ['c', undefined], [undefined, undefined]]);
});

test('an activity names everyone who does it, and nobody for work the system does', () => {
  const activity = (name: string, ...steps: StoryMapStep[]) => ({ id: name, name, steps });
  const step = (name: string, persona?: string): StoryMapStep => ({ id: name, name, status: 'manual', persona });
  const stories = [
    story('a', 'Pay by card'), { ...story('b', 'Take the money'), persona: 'Courier' }, story('c', 'Pay in parts'),
    { ...story('d', 'Send receipts', 'Receipt'), persona: 'System' },
  ];
  assert.deepEqual(personasOfActivity(activity('Buy', step('Pay'), step('Receipt')), stories), ['Shopper', 'Courier']);
  // The stories of a step say who does it, not the persona it was saved with before
  assert.deepEqual(personasOfActivity(activity('Buy', step('Pay', 'Old name')), stories), ['Shopper', 'Courier']);
  assert.deepEqual(personasOfActivity(activity('Deliver', step('Pack', 'Courier'), step('Wait')), stories), ['Courier']);
  assert.deepEqual(personasOfActivity(activity('Buy', step('Receipt')), stories), []);
});

test('a story added by hand is for the persona closest to it on the map', () => {
  const stories = [story('a', 'Pay by card'), { ...story('b', 'Find the door', 'Arrive'), persona: 'Courier', activity: 'Deliver' }];
  const backbone = resolveBackbone({ stories, backbone: [
    { id: 'activity-1', name: 'Buy', steps: [{ id: 'step-1', name: 'Pay' }] },
    { id: 'activity-2', name: 'Deliver', steps: [{ id: 'step-2', name: 'Arrive' }, { id: 'step-3', name: 'Hand over', status: 'manual' }, { id: 'step-4', name: 'Sign', status: 'manual', persona: 'Shopper' }] },
    { id: 'activity-3', name: 'Return', steps: [{ id: 'step-5', name: 'Send back', status: 'manual' }] },
  ] });
  const persona = (activity: string, task: string) => personaForNewStory(backbone, stories, { activity, task });
  assert.equal(persona('Deliver', 'Arrive'), 'Courier');
  assert.equal(persona('Deliver', 'Hand over'), 'Courier');
  assert.equal(persona('Deliver', 'Sign'), 'Shopper');
  assert.equal(persona('Return', 'Send back'), 'Shopper');
  assert.equal(personaForNewStory([], [], column), undefined);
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
