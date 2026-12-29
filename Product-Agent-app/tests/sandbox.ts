/**
 * A temporary folder for tests that write files, so they never touch the app's own
 * `data` folder. The app's code picks its `data` folder when it loads, from the folder
 * it was started in. So import this file before any app code: it moves to the
 * temporary folder straight away, and `openSandbox` checks that it worked.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createGunzip } from 'node:zlib';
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

  // The computer's own Git settings and sign-ins stay out of it. These only save time: no clean-up after
  // each command, and no waiting for the disk.
  writeFileSync(path.join(root, 'gitconfig'), '[maintenance]\n\tauto = false\n[receive]\n\tautogc = false\n[core]\n\tfsync = none\n');
  Object.assign(process.env, {
    GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  });

  // On Windows, the `git` on the PATH can be a small program that starts the real one, which is slow
  const realGit = execFileSync('git', ['--exec-path']).toString().trim();
  process.env.PATH = `${path.normalize(realGit)}${path.delimiter}${process.env.PATH}`;

  const writeStore = (productLine: ProductLine) => writeFileSync(file('store.json'), JSON.stringify({ [productLine.id]: productLine }));
  const writeLinks = (links: object) => writeFileSync(file('sharing/links.json'), JSON.stringify(links));

  // Only reads. If the app's code looks anywhere else, no test may run.
  const marker = path.basename(root);
  writeFileSync(file('store.json'), JSON.stringify({ [marker]: { id: marker, entities: {} } }));
  writeLinks({ [marker]: {} });
  const wrongFolder = 'The app would use files outside the temporary folder, so no test ran. Import ./sandbox before any app code.';
  const { readStore } = await import('../app/lib/storeAccess');
  const { readLinks, sharingInfo } = await import('../app/lib/sharing/links');
  assert.deepEqual(Object.keys(await readStore()), [marker], wrongFolder);
  assert.deepEqual(Object.keys(await readLinks()), [marker], wrongFolder);
  const { changePushedBox, check, checkNewer, finishPull, goBack, open, pull, push, recount, share } = await import('../app/lib/sharing/actions');

  const server = await serveRepos(root);

  return {
    file, writeStore, writeLinks, pull, push, finishPull, changePushedBox, check, checkNewer, goBack, open, recount, share, sharingInfo,
    url: `http://localhost:${(server.address() as AddressInfo).port}/acme/shop.git`,
    connection,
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
  const empty = `${gitDir}.empty`;
  cpSync(gitDir, empty, { recursive: true });
  let versions = 0;
  const commit = (branch: string, id: string, content: string, from = 'main', merging = ''): string => {
    const size = Buffer.byteLength(content);
    const parent = (existsSync(path.join(gitDir, 'refs', 'heads', from)) ? `from refs/heads/${from}^0\n` : '')
      + (merging ? `merge refs/heads/${merging}^0\n` : '');
    // One Git command for the whole version, because starting Git is slow on Windows
    git(['fast-import', '--quiet'], `commit refs/heads/${branch}\ncommitter Test <test@example.com> ${++versions} +0000\ndata 8\nApproved\n${parent}M 100644 inline product-agent/${id}.json\ndata ${size}\n${content}\n`);
    return createHash('sha1').update(`blob ${size}\0${content}`).digest('hex');
  };
  return {
    /** Starts over with an empty repo. */
    reset() {
      rmSync(gitDir, { recursive: true, force: true, maxRetries: 5 });
      cpSync(empty, gitDir, { recursive: true });
    },
    /** From now on, a push straight to main is refused. Approving still works. */
    protectMain() {
      mkdirSync(path.join(gitDir, 'hooks'), { recursive: true });
      // This hook, unlike `update`, also makes Git throw away what was sent
      writeFileSync(path.join(gitDir, 'hooks', 'pre-receive'), '#!/bin/sh\n! grep -q " refs/heads/main$"\n', { mode: 0o755 });
    },
    /** Changes the default branch. Only for a repo that is still empty. */
    setDefaultBranch: (branch: string) => { git(['symbolic-ref', 'HEAD', `refs/heads/${branch}`]); },
    /** From now on, a push needs a branch name and commit messages the way company GitLab servers often ask for them. */
    limitNames() {
      mkdirSync(path.join(gitDir, 'hooks'), { recursive: true });
      const message = '(feat|fix|chore|docs|ci|test|refactor|perf|style|build|revert)\\([A-Za-z0-9_]+\\): .+';
      writeFileSync(path.join(gitDir, 'hooks', 'pre-receive'), `#!/bin/sh
while read -r old new ref; do
  echo "$ref" | grep -qE "^refs/heads/(main|master|(feature|bugfix|hotfix|release)/.+)$" || exit 1
  git log --format=%s "$new" --not --all | grep -qvE "^${message}$" && exit 1
done
exit 0
`, { mode: 0o755 });
    },
    /** Approves a version of the file and returns its Git blob id. */
    approve: (id: string, content: string) => commit('main', id, content),
    /** Adds a version of the file on a branch of its own, on top of what is approved, the way a push does. */
    commit,
    /** Someone else adds a version of a file to a branch that is there. `merging` brings another branch into its history. */
    commitOn: (branch: string, id: string, content: string, merging = '') => commit(branch, id, content, branch, merging),
    /** Approves a branch with a merge commit. Nothing else may have been approved since. */
    merge: (branch: string) => {
      const tree = git(['rev-parse', `${branch}^{tree}`]);
      git(['update-ref', 'refs/heads/main', git(['commit-tree', tree, '-p', 'main', '-p', branch, '-m', 'Merge'])]);
    },
    /** Merges a branch into main when both changed the file. `content` is what the file is afterwards. */
    mergeInto: (branch: string, content: string) => commit('main', 'shop', content, 'main', branch),
    deleteBranch: (branch: string) => { git(['update-ref', '-d', `refs/heads/${branch}`]); },
    tip: (branch: string) => git(['rev-parse', branch]),
    tips: (...branches: string[]) => git(['rev-parse', ...branches]).split('\n'),
    /** What a request for this branch shows. */
    filesChangedOn: (branch: string) => git(['diff', '--name-only', `main...${branch}`]).split('\n'),
    branches: () => git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']).split('\n'),
    read: (branch: string, id: string) => git(['show', `${branch}:product-agent/${id}.json`]),
  };
}

/**
 * Serves the repos in `root` over http, because the app only accepts web and SSH links. It starts Git's own
 * server programs directly: `git http-backend` does the same, but starts three programs for every request.
 */
/** While true, the server takes a push and the connection drops before it can say so. */
const connection = { losesReply: false };

async function serveRepos(root: string): Promise<http.Server> {
  // What Git answers first in protocol 2: only what the server can do, nothing about the repo. So once is enough.
  let greeting: Buffer | undefined;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const [, repo, action] = /^(\/.+\.git)\/(info\/refs|git-upload-pack|git-receive-pack)$/.exec(url.pathname) ?? [];
    const listing = action === 'info/refs';
    const service = listing ? url.searchParams.get('service') : action;
    if (service !== 'git-upload-pack' && service !== 'git-receive-pack') return void res.writeHead(404).end();

    const protocol = String(req.headers['git-protocol'] ?? '');
    const isGreeting = listing && service === 'git-upload-pack' && protocol.includes('version=2');
    res.setHeader('Content-Type', `application/x-${service}-${listing ? 'advertisement' : 'result'}`);
    if (isGreeting && greeting) return void res.end(greeting);
    const git = spawn('git', [
      service.slice('git-'.length), '--stateless-rpc', ...(listing ? ['--http-backend-info-refs'] : []), path.join(root, repo),
    ], { env: { ...process.env, GIT_PROTOCOL: protocol } });
    git.stdin.on('error', () => {});
    (req.headers['content-encoding'] === 'gzip' ? req.pipe(createGunzip()) : req).pipe(git.stdin);
    if (isGreeting) {
      const parts: Buffer[] = [];
      git.stdout.on('data', (part) => parts.push(part));
      git.on('close', (code) => { if (code === 0) greeting = Buffer.concat(parts); });
    }
    // Only the older protocol starts its list with the name of the service
    if (listing && !protocol.includes('version=2')) {
      const line = `# service=${service}\n`;
      res.write(`${(line.length + 4).toString(16).padStart(4, '0')}${line}0000`);
    }
    if (connection.losesReply && action === 'git-receive-pack') {
      git.stdout.resume();
      return void git.on('close', () => res.destroy());
    }
    git.stdout.pipe(res);
  });
  // Any free port, reachable only from this computer
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
  return server;
}
