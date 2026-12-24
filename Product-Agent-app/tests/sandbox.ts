/**
 * A temporary folder for tests that write files, so they never touch the app's own
 * `data` folder. The app's code picks its `data` folder when it loads, from the folder
 * it was started in. So import this file before any app code: it moves to the
 * temporary folder straight away, and `openSandbox` checks that it worked.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ProductLine } from '../app/lib/schemas';

const PREFIX = 'product-agent-test-';
const startedIn = process.cwd();
removeLeftovers();
const root = realpathSync(mkdtempSync(path.join(tmpdir(), PREFIX)));
process.chdir(root);
process.on('exit', () => {
  process.chdir(startedIn);
  for (const name of readdirSync(root)) rmSync(path.join(root, name), { recursive: true, force: true, maxRetries: 5 });
  try {
    rmdirSync(root);
  } catch {
    // On Windows, tsx's helper program can still be running in it. A later run removes the empty folder.
  }
});

/** Removes empty folders of earlier runs. Anything younger than an hour may belong to a run that's still going. */
function removeLeftovers() {
  for (const name of readdirSync(tmpdir()).filter((n) => n.startsWith(PREFIX))) {
    const folder = path.join(tmpdir(), name);
    try {
      if (Date.now() - statSync(folder).mtimeMs > 3_600_000) rmdirSync(folder);
    } catch {
      // Not empty, still in use, or already gone
    }
  }
}

export type Sandbox = Awaited<ReturnType<typeof openSandbox>>;

export async function openSandbox() {
  const file = (name: string) => path.join(root, 'data', name);
  mkdirSync(file('sharing'), { recursive: true });

  // The computer's own Git settings and sign-ins stay out of it.
  writeFileSync(path.join(root, 'gitconfig'), '');
  Object.assign(process.env, {
    GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  });

  const writeStore = (productLine: ProductLine) => writeFileSync(file('store.json'), JSON.stringify({ [productLine.id]: productLine }));
  const writeLinks = (links: object) => writeFileSync(file('sharing/links.json'), JSON.stringify(links));

  // Only reads. If the app's code looks anywhere else, no test may run.
  const marker = path.basename(root);
  writeFileSync(file('store.json'), JSON.stringify({ [marker]: { id: marker, entities: {} } }));
  writeLinks({ [marker]: {} });
  const wrongFolder = 'The app would use files outside the temporary folder, so no test ran. Import ./sandbox before any app code.';
  const { readStore } = await import('../app/lib/storeAccess');
  const { readLinks } = await import('../app/lib/sharing/links');
  assert.deepEqual(Object.keys(await readStore()), [marker], wrongFolder);
  assert.deepEqual(Object.keys(await readLinks()), [marker], wrongFolder);
  const { pull, push } = await import('../app/lib/sharing/actions');

  const server = await serveRepos(root);

  return {
    file, writeStore, writeLinks, pull, push,
    url: `http://localhost:${(server.address() as AddressInfo).port}/acme/shop.git`,
    storeText: () => readFileSync(file('store.json'), 'utf-8'),
    /** Everyone else's side of the repo. */
    repo: openRepo(path.join(root, 'acme', 'shop.git')),
    async close() {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}

function openRepo(gitDir: string) {
  const git = (args: string[], input?: string) => execFileSync('git', [`--git-dir=${gitDir}`, ...args], { input, stdio: 'pipe' }).toString().trim();
  mkdirSync(gitDir, { recursive: true });
  git(['init', '--bare', '--quiet', '--initial-branch=main']);
  git(['config', 'http.receivepack', 'true']);
  const empty = `${gitDir}.empty`;
  cpSync(gitDir, empty, { recursive: true });
  let versions = 0;
  return {
    /** Starts over with an empty repo. */
    reset() {
      rmSync(gitDir, { recursive: true, force: true, maxRetries: 5 });
      cpSync(empty, gitDir, { recursive: true });
      versions = 0;
    },
    /** From now on, a push straight to main is refused. Approving still works. */
    protectMain() {
      mkdirSync(path.join(gitDir, 'hooks'), { recursive: true });
      // This hook, unlike `update`, also makes Git throw away what was sent
      writeFileSync(path.join(gitDir, 'hooks', 'pre-receive'), '#!/bin/sh\n! grep -q " refs/heads/main$"\n', { mode: 0o755 });
    },
    /** Approves a version of the file and returns its Git blob id. */
    approve(id: string, content: string): string {
      const size = Buffer.byteLength(content);
      const parent = versions++ ? 'from refs/heads/main^0\n' : '';
      // One Git command for the whole version, because starting Git is slow on Windows
      git(['fast-import', '--quiet'], `commit refs/heads/main\ncommitter Test <test@example.com> ${versions} +0000\ndata 8\nApproved\n${parent}M 100644 inline product-agent/${id}.json\ndata ${size}\n${content}\n`);
      return createHash('sha1').update(`blob ${size}\0${content}`).digest('hex');
    },
    branches: () => git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']).split('\n'),
    read: (branch: string, id: string) => git(['show', `${branch}:product-agent/${id}.json`]),
  };
}

/** Serves the repos in `root` over http, because the app only accepts web and SSH links. */
async function serveRepos(root: string): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const header = (name: string) => String(req.headers[name] ?? '');
    const git = spawn('git', ['http-backend'], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: '1', GIT_PROTOCOL: header('git-protocol'),
        PATH_INFO: url.pathname, QUERY_STRING: url.search.slice(1), REQUEST_METHOD: req.method,
        CONTENT_TYPE: header('content-type'), CONTENT_LENGTH: header('content-length'),
        HTTP_CONTENT_ENCODING: header('content-encoding'), REMOTE_ADDR: '127.0.0.1',
      },
    });
    git.stdin.on('error', () => {});
    req.pipe(git.stdin);
    const chunks: Buffer[] = [];
    git.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    git.on('close', () => {
      const reply = Buffer.concat(chunks);
      const end = reply.indexOf('\r\n\r\n');
      for (const line of reply.subarray(0, Math.max(end, 0)).toString().split('\r\n').filter(Boolean)) {
        const [name, value] = line.split(/: (.*)/);
        if (name === 'Status') res.statusCode = parseInt(value, 10);
        else res.setHeader(name, value);
      }
      res.end(end < 0 ? undefined : reply.subarray(end + 4));
    });
  });
  // Any free port, reachable only from this computer
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
  return server;
}
