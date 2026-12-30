/** The sections of a solution that show as tabs of their own. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SECTION_TABS, countEntries, sectionTabOf, sectionsOfTab } from '../app/lib/solution-tabs';
import { item, text } from './product-line';

const solution = item('sol', 'solution', 'Weekly list');

test('the sections the slicing skill saves get a tab, and other sections stay in Details', () => {
  const tabOf = (label: string, content = 'Something') => sectionTabOf(solution, text('b', label, content));
  assert.deepEqual(SECTION_TABS.map((t) => tabOf(t.section)), ['decisions', 'questions', 'first-slice']);
  assert.equal(tabOf(' story map decisions '), 'decisions');
  assert.deepEqual(['Decisions', 'Open questions', 'Input Metrics', 'Trade-offs'].map((label) => tabOf(label)), [null, null, null, null]);
});

test('an empty section stays in Details, so it can be filled in', () => {
  for (const content of ['', '  \n', '*How does this solution address the parent opportunity?*']) {
    assert.equal(sectionTabOf(solution, text('b', 'Story Map Decisions', content)), null);
  }
});

test('only solutions have these tabs', () => {
  assert.equal(sectionTabOf(item('opp', 'opportunity', 'Offers'), text('b', 'Story Map Decisions', 'Something')), null);
});

test('no section is lost when two have the same title', () => {
  const blocks = [text('a', 'Story Map Decisions', '### One\nWhy\n\n### Two\nWhy'), text('b', 'Trade-offs', '### Not counted'), text('c', 'Story Map Decisions', '### Three')];
  const sections = sectionsOfTab({ level: 'solution', blocks }, 'decisions');
  assert.deepEqual(sections.map((b) => b.id), ['a', 'c']);
  assert.equal(countEntries(sections), 3);
});

test('the skills use the same titles as the app', () => {
  for (const skill of ['user-story-slicer', 'user-story-ac-writer']) {
    const words = readFileSync(`../ProductSkills/${skill}/SKILL.md`, 'utf-8');
    for (const { section } of SECTION_TABS.filter((t) => skill === 'user-story-slicer' || t.key !== 'first-slice')) {
      assert.ok(words.includes(`\`${section}\``), `${skill} doesn't mention "${section}"`);
    }
  }
});
