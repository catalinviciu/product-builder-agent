/**
 * The app in a real browser, for tests. It runs on made-up data in a temporary folder, with a
 * throwaway Git repo, and nothing reaches the internet: no Mixpanel, no GitLab, no GitHub.
 * Use `start`, `approve` and the other steps from ../pull-steps to set up the data, then `openApp`.
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { after, afterEach } from 'node:test';
import { fileURLToPath } from 'node:url';
// First, because it moves to the temporary folder before any app code loads
import { box } from '../pull-steps';
import type { ProductLine } from '../../app/lib/schemas';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

const APP_FOLDER = fileURLToPath(new URL('../..', import.meta.url));
const START_LIMIT = 30_000;
const LOAD_LIMIT = 10_000;

let server: ChildProcess | undefined;
let serverLog = '';
let url: string;
let browser: Browser | undefined;
/** The app and the browser start once, for the first test that opens the app. */
let starting: Promise<Browser> | undefined;
let contexts: BrowserContext[] = [];

afterEach(async () => {
  // An open page would save over the data of the next test
  await Promise.all(contexts.map((context) => context.close()));
  contexts = [];
});
after(async () => {
  await browser?.close();
  server?.kill();
});
process.on('exit', () => server?.kill());

async function startServer() {
  const port = await freePort();
  url = `http://localhost:${port}`;
  const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
  // The app keeps its data in the folder it was started in: the temporary one
  const app = server = spawn(process.execPath, [next, 'start', APP_FOLDER, '-H', 'localhost', '-p', String(port)], {
    cwd: path.dirname(path.dirname(box.file('store.json'))), stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [app.stdout, app.stderr]) stream.on('data', (part) => { serverLog += part; });

  // Only reads until it's clear that the app uses the temporary folder
  const prepared = box.storeText();
  const marker = `made-up-${port}`;
  box.writeStore({ id: marker, entities: {} } as ProductLine);
  const started = Date.now();
  for (;;) {
    const reply = await fetch(`${url}/api/store`).then((r) => r.json(), () => null);
    if (reply) {
      assert.deepEqual(Object.keys(reply.data ?? {}), [marker], 'The app uses data outside the temporary folder, so no test ran.');
      writeFileSync(box.file('store.json'), prepared);
      return;
    }
    if (app.exitCode !== null) throw new Error(`The app stopped while starting:\n${serverLog}`);
    if (Date.now() - started > START_LIMIT) throw new Error(`The app didn't start in ${START_LIMIT / 1000} seconds:\n${serverLog}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((ready) => probe.listen(0, 'localhost', ready));
  const { port } = probe.address() as net.AddressInfo;
  await new Promise((done) => probe.close(done));
  return port;
}

/** Chrome or Edge, whichever is on this computer, with an empty profile. */
async function openBrowser(): Promise<Browser> {
  const problems: string[] = [];
  for (const channel of ['chrome', 'msedge']) {
    try {
      // The browser finds no address except this computer's, also for what a page rule would miss
      return await chromium.launch({ channel, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] });
    } catch (error) {
      problems.push(String(error).split('\n')[0]);
    }
  }
  throw new Error(`These tests need Chrome or Edge.\n${problems.join('\n')}`);
}

export interface App {
  page: Page;
  /** The analytics events the app wanted to send, oldest first. */
  events: { name: string; properties: unknown }[];
  /** Errors in the browser's console. */
  errors: string[];
  /** The text that was copied last. The computer's own clipboard isn't touched. */
  copied: () => Promise<string | null>;
  /** The addresses the app opened in a new tab. */
  opened: () => Promise<string[]>;
  /** Loads the page again and checks that it really loaded. */
  reload: () => Promise<void>;
}

/** Opens the app in a browser window of its own, and fails with the reason when it doesn't load. */
export async function openApp({ theme = 'dark' }: { theme?: 'dark' | 'light' } = {}): Promise<App> {
  starting ??= startServer().then(openBrowser);
  browser = await starting;
  const context = await browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 900 } });
  contexts.push(context);
  // tsx adds calls to this helper to the functions that run in the page
  await context.addInitScript('globalThis.__name = (fn) => fn');
  await context.addInitScript(() => {
    localStorage.setItem('pa-analytics-consent', JSON.stringify({ status: 'accepted', timestamp: Date.now() }));
    const seen = Object.assign(window, { copied: null as string | null, opened: [] as string[] });
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (text: string) => { seen.copied = text; },
      readText: async () => seen.copied ?? '',
    } });
    window.open = (address) => { seen.opened.push(String(address)); return null; };
  });

  const page = await context.newPage();
  const events: App['events'] = [];
  const errors: string[] = [];
  const waiting = new Set<string>();
  const failed: string[] = [];
  // Blocks by address, never by a word in the link: the app's own files can have "mixpanel" in their name
  await context.route((address) => address.origin !== url, (route) =>
    new URL(route.request().url()).hostname.endsWith('mixpanel.com')
      ? route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': url, 'Access-Control-Allow-Credentials': 'true' }, body: '1' })
      : route.abort());
  let askedForData = false;
  page.on('request', (request) => {
    waiting.add(request.url());
    askedForData ||= request.url() === `${url}/api/store`;
  });
  page.on('requestfinished', (request) => waiting.delete(request.url()));
  page.on('requestfailed', (request) => {
    waiting.delete(request.url());
    failed.push(`${request.url()} ${request.failure()?.errorText}`);
  });
  page.on('response', (response) => { if (response.status() >= 400) failed.push(`${response.url()} ${response.status()}`); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', async (message) => {
    if (message.type() === 'error') errors.push(message.text());
    const name = /^\[Analytics\] (\S.*?)(?: \{.*| undefined)?$/.exec(message.text())?.[1];
    if (!name) return;
    const event: App['events'][number] = { name, properties: undefined };
    events.push(event);
    event.properties = await message.args()[1]?.jsonValue().catch(() => undefined);
  });

  const load = async () => {
    waiting.clear();
    failed.length = 0;
    askedForData = false;
    try {
      await page.goto(url, { timeout: LOAD_LIMIT, waitUntil: 'commit' });
      // Until the app has its data it only says "Loading"
      const names = Object.values<ProductLine>(JSON.parse(box.storeText())).map((pl) => pl.name);
      await page.waitForFunction((all) => all.some((name) => document.body?.innerText.includes(name)), names, { timeout: LOAD_LIMIT });
    } catch (error) {
      const list = (name: string, lines: Iterable<string>) => `${name}:\n${[...lines].map((l) => `  ${l}`).join('\n') || '  none'}`;
      throw new Error([
        `The app didn't load in ${LOAD_LIMIT / 1000} seconds.`,
        list('On the page', [await page.locator('body').innerText({ timeout: 1000 }).catch(() => String(error))]),
        askedForData ? 'It did ask for its data.' : "It never asked for its data, so the app's own code didn't start. Check that no page rule answers for one of its files.",
        list('Errors in the browser', errors),
        list('Requests that failed', failed),
        list('Requests still waiting', waiting),
        list('Last lines from the app', serverLog.trim().split('\n').slice(-10)),
      ].join('\n'));
    }
  };
  await load();

  return {
    page, events, errors, reload: load,
    copied: () => page.evaluate(() => (window as unknown as { copied: string | null }).copied),
    opened: () => page.evaluate(() => (window as unknown as { opened: string[] }).opened),
  };
}
