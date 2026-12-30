/** The desktop shortcut: what it starts, and what it says when it can't. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { start } from '../scripts/start.mjs';

const folder = realpathSync(mkdtempSync(path.join(tmpdir(), "product agent's test-")));
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

/** A program at a free port, with a page of this title. */
async function serve(title: string) {
  const server = http.createServer((_req, res) => { res.end(`<title>${title}</title>`); });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return { server, port: (server.address() as AddressInfo).port };
}

async function freePort() {
  const { server, port } = await serve('');
  await new Promise((done) => server.close(done));
  return port;
}

/** Stands in for the browser: loads each page that is opened and keeps its text. */
function browser() {
  const pages: { url: string; text: string }[] = [];
  return { pages, open: async (url: string) => { pages.push({ url, text: await (await fetch(url)).text() }); } };
}

/** Stands in for the app. It notes each start, answers for a moment and then ends. */
function fakeApp(port: number, endsWith = 0) {
  const starts = path.join(folder, `starts-${port}`);
  const script = path.join(folder, `app-${port}.mjs`);
  writeFileSync(script, `
import { appendFileSync } from 'node:fs';
import http from 'node:http';
appendFileSync(${JSON.stringify(starts)}, 'x');
setTimeout(() => http.createServer((q, r) => r.end('<title>Product Agent</title>')).listen(${port}, '127.0.0.1'), 500);
setTimeout(() => { console.log('the <reason>'); process.exit(${endsWith}); }, 3000);
`);
  return { command: `"${process.execPath}" "${script}"`, starts: () => readFileSync(starts, 'utf8').length };
}

test('starts the app and opens it once it answers', async () => {
  const port = await freePort();
  const { pages, open } = browser();
  assert.equal(await start({ port, command: fakeApp(port).command, open }), 0);
  assert.deepEqual(pages, [{ url: `http://localhost:${port}`, text: '<title>Product Agent</title>' }]);
});

test('two double-clicks start the app once and open it twice', async () => {
  const port = await freePort();
  const app = fakeApp(port);
  const { pages, open } = browser();
  await Promise.all([start({ port, command: app.command, open }), start({ port, command: app.command, open })]);
  assert.equal(app.starts(), 1);
  assert.deepEqual(pages.map((page) => page.url), [`http://localhost:${port}`, `http://localhost:${port}`]);
});

test('only opens the browser when the app already runs', async () => {
  const { server, port } = await serve('Product Agent');
  const { pages, open } = browser();
  assert.equal(await start({ port, command: 'exit 9', open }), 0);
  assert.deepEqual(pages.map((page) => page.url), [`http://localhost:${port}`]);
  server.close();
});

test('says that another program uses the address, and leaves it running', async () => {
  const { server, port } = await serve('Something else');
  const { pages, open } = browser();
  assert.equal(await start({ port, command: 'exit 9', open }), 1);
  assert.match(pages[0].text, /Another program is using http:\/\/localhost:\d+\. Close that program/);
  assert.ok(server.listening);
  server.close();
});

test('shows the error when the app does not start', async () => {
  const { pages, open } = browser();
  assert.equal(await start({ port: await freePort(), command: 'echo the reason && exit 3', open }), 1);
  assert.match(pages[0].text, /Product Agent didn't start/);
  assert.match(pages[0].text, /the reason/);
});

test('says so when the app stops by itself later', async () => {
  const port = await freePort();
  const { pages, open } = browser();
  assert.equal(await start({ port, command: fakeApp(port, 1).command, open }), 1);
  assert.match(pages[1].text, /Product Agent stopped/);
  assert.match(pages[1].text, /the &lt;reason>/);
});

test('a start whose window was closed does not block the next one', async () => {
  const port = await freePort();
  const gone = execFileSync(process.execPath, ['-p', 'process.pid']).toString().trim();
  writeFileSync(path.join(tmpdir(), `product-agent-start-${port}`), gone);
  assert.equal(await start({ port, command: fakeApp(port).command, open: browser().open }), 0);
});

const hasShortcut = process.platform === 'win32' || process.platform === 'darwin';

/** Another copy of Product Agent. Its start script only notes that it ran. */
async function makeCopy(name: string) {
  const scripts = path.join(folder, name, 'scripts');
  mkdirSync(scripts, { recursive: true });
  copyFileSync(path.join(import.meta.dirname, '..', 'scripts', 'create-shortcut.mjs'), path.join(scripts, 'create-shortcut.mjs'));
  writeFileSync(path.join(scripts, 'start.mjs'), "import { writeFileSync } from 'node:fs'; writeFileSync('ran', process.cwd());");
  const script: typeof import('../scripts/create-shortcut.mjs') = await import(pathToFileURL(path.join(scripts, 'create-shortcut.mjs')).href);
  return { folder: path.join(folder, name), ran: path.join(folder, name, 'ran'), createShortcut: script.createShortcut };
}

function openShortcut(file: string) {
  if (process.platform === 'win32') execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Start-Process $env:PA_FILE'], { env: { ...process.env, PA_FILE: file } });
  else execFileSync(file);
}

test('the shortcut starts its own copy, and another copy leaves it alone', { skip: !hasShortcut }, async () => {
  const desktop = path.join(folder, 'Desktop Ș');
  mkdirSync(desktop);
  const mine = await makeCopy("Ștefan's copy");
  const other = await makeCopy('other copy');

  const { file, created } = mine.createShortcut(desktop);
  assert.equal(created, true);
  openShortcut(file);
  for (let i = 0; i < 100 && !existsSync(mine.ran); i++) await sleep(100);
  assert.ok(existsSync(mine.ran), 'the shortcut did not start anything');

  const before = readFileSync(file);
  assert.deepEqual(other.createShortcut(desktop), { file, folder: mine.folder, created: false });
  assert.deepEqual(readFileSync(file), before);
  assert.equal(mine.createShortcut(desktop).created, true);

  // A shortcut to a copy that was deleted starts nothing, so it's replaced
  await sleep(500);
  rmSync(mine.folder, { recursive: true, maxRetries: 5 });
  assert.deepEqual(other.createShortcut(desktop), { file, folder: other.folder, created: true });
});

test('fails when the shortcut cannot be saved', { skip: !hasShortcut }, async () => {
  const copy = await makeCopy('blocked');
  assert.throws(() => copy.createShortcut(path.join(folder, 'no such folder')));
});
