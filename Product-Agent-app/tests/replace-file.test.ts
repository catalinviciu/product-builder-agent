import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, before, mock, test } from 'node:test';
import { replaceFile } from '../app/lib/replace-file';

/** On Windows a file can't be replaced while another program reads it. */

let folder: string;
let file: string;
before(async () => {
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'product-agent-replace-'));
  file = path.join(folder, 'store.json');
});
afterEach(() => mock.restoreAll());
after(() => fs.rm(folder, { recursive: true }));

function failRename(times: number, code: string) {
  const rename = fs.rename;
  let calls = 0;
  mock.method(fs, 'rename', async (from: string, to: string) => {
    if (calls++ < times) throw Object.assign(new Error(code), { code });
    return rename(from, to);
  });
  return () => calls;
}

test('a file in use is tried again until it can be replaced', async () => {
  await fs.writeFile(file, 'old');
  failRename(3, 'EPERM');
  await replaceFile(file, 'new');
  assert.equal(await fs.readFile(file, 'utf8'), 'new');
  assert.deepEqual(await fs.readdir(folder), ['store.json']);
});

test('another error is reported at once, and leaves the old file and no copy behind', async () => {
  await fs.writeFile(file, 'old');
  const calls = failRename(99, 'ENOSPC');
  await assert.rejects(replaceFile(file, 'new'), /ENOSPC/);
  assert.equal(calls(), 1);
  assert.equal(await fs.readFile(file, 'utf8'), 'old');
  assert.deepEqual(await fs.readdir(folder), ['store.json']);
});
