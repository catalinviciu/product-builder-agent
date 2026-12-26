import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openSandbox, type Sandbox } from './sandbox';

/** The page can only say that the data file is damaged when the reply says so. */

let box: Sandbox;
let route: typeof import('../app/api/store/route');
before(async () => {
  box = await openSandbox();
  route = await import('../app/api/store/route');
});
after(() => box?.close());

test('a damaged data file is reported and stays as it is', async () => {
  const file = path.join(process.cwd(), 'data', 'store.json');
  for (const text of ['', '{"shop": {"id": "sh', '<<<<<<< HEAD\n{}']) {
    fs.writeFileSync(file, text);
    assert.deepEqual(await (await route.GET()).json(), { exists: false, damaged: true });
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
});
