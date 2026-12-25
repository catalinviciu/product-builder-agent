import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { normalizeProductLine } from '../app/lib/normalize-product-line';
import type { Block, ProductLine } from '../app/lib/schemas';
import { sample } from './product-line';
import { openSandbox, type Sandbox } from './sandbox';

/** A coding agent can leave parts of a block out. The page can't show such a block, so the gaps are filled. */

let box: Sandbox;
let route: typeof import('../app/api/store/entity/[id]/block/route');
before(async () => {
  box = await openSandbox();
  box.writeStore(sample());
  route = await import('../app/api/store/entity/[id]/block/route');
});
after(() => box?.close());

const FILLED: Record<string, object> = {
  accordion: { label: 'New section', content: '' },
  pills: { items: [] },
  quote: { content: '' },
};
const add = (block: object) => route.POST(
  new Request('http://localhost', { method: 'POST', body: JSON.stringify(block) }),
  { params: Promise.resolve({ id: 'sol2' }) },
);

test('a block added with only a type is saved with its gaps filled', async () => {
  for (const [type, parts] of Object.entries(FILLED)) {
    assert.equal((await add({ type, id: `new-${type}` })).status, 200);
    const { entities } = (JSON.parse(box.storeText()) as Record<string, ProductLine>).shop;
    assert.deepEqual(entities.sol2.blocks.find((b) => b.id === `new-${type}`), { id: `new-${type}`, type, ...parts });
  }
});

test('a block of a type that does not exist is turned down', async () => {
  const before = box.storeText();
  assert.equal((await add({ type: 'table', content: 'x' })).status, 400);
  assert.equal(box.storeText(), before);
});

test('incomplete blocks that were saved before are filled when the page loads', () => {
  const pl = sample();
  const bare = () => Object.keys(FILLED).map((type) => ({ id: type, type }) as Block);
  pl.blocks = bare();
  pl.entities.sol2.blocks = bare();
  normalizeProductLine(pl);
  const expected = Object.entries(FILLED).map(([type, parts]) => ({ id: type, type, ...parts }));
  assert.deepEqual(pl.blocks, expected);
  assert.deepEqual(pl.entities.sol2.blocks, expected);
});
