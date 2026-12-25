/** Whether a repo can be read without signing in. The servers are made up and run on this computer. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, test } from 'node:test';
// Before any app code, so nothing touches the app's own data
import { box } from './pull-steps';
import { readAccess } from '../app/lib/sharing/repo-access';
import { parseRepoUrl, type RepoLink } from '../app/lib/sharing/repo-url';

const SIGN_IN = `Basic ${Buffer.from('me:secret').toString('base64')}`;
const isSignedIn = (req: http.IncomingMessage) => req.headers.authorization === SIGN_IN;
const open: http.Server[] = [];
after(() => open.forEach((server) => { server.closeAllConnections(); server.close(); }));

/** A server in front of the sandbox's repos. It passes on what `answer` leaves alone. Returns its address. */
async function serve(answer: (req: http.IncomingMessage, res: http.ServerResponse) => boolean | void) {
  const server = http.createServer((req, res) => {
    if (answer(req, res)) return;
    const { pathname, search } = new URL(req.url!, 'http://localhost');
    const { port } = new URL(box.url);
    req.pipe(http.request({ port, host: 'localhost', path: pathname + search, method: req.method, headers: req.headers }, (from) => {
      res.writeHead(from.statusCode!, from.headers);
      from.pipe(res);
    }));
  });
  open.push(server);
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}
const reply = (res: http.ServerResponse, status: number, body = '', headers = {}) => { res.writeHead(status, headers).end(body); return true; };
const askSignIn = (res: http.ServerResponse) => reply(res, 401, '', { 'WWW-Authenticate': 'Basic realm="Company"' });

/** Runs with other Git settings and environment, and puts them back. */
async function having<T>(settings: string, env: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const file = process.env.GIT_CONFIG_GLOBAL!;
  const [content, before] = [readFileSync(file, 'utf-8'), { ...process.env }];
  writeFileSync(file, content + settings);
  Object.assign(process.env, env);
  try {
    return await fn();
  } finally {
    writeFileSync(file, content);
    for (const name of Object.keys(env)) delete process.env[name];
    Object.assign(process.env, before);
  }
}

const access = async (url: string) => (await box.check(url)).access;

test('a repo that anyone can read is public, also while it is empty', async () => {
  box.repo.reset();
  assert.deepEqual(await box.check(box.url), { access: 'public', repoName: 'acme/shop' });
  box.repo.approve('other', '{}');
  assert.equal(await access(box.url), 'public');
});

test('none of the ways to be signed in makes a private repo look public', async () => {
  box.repo.reset();
  box.repo.approve('other', '{}');
  const asked: boolean[] = [];
  const site = await serve((req, res) => { asked.push(isSignedIn(req)); if (!isSignedIn(req)) return askSignIn(res); });
  const home = path.resolve('signed-in-home');
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(home, '.netrc'), 'machine localhost login me password secret\n');
  writeFileSync(path.join(home, '_netrc'), 'machine localhost login me password secret\n');

  const header = `Authorization: ${SIGN_IN}`;
  const ways: [string, string, Record<string, string>][] = [
    ['a saved sign-in', '[credential]\n\thelper = "!f() { echo username=me; echo password=secret; }; f"\n', {}],
    ['a header in the settings', `[http]\n\textraHeader = "${header}"\n`, {}],
    ['a header for this address', `[http "${site}"]\n\textraHeader = "${header}"\n`, {}],
    ['a sign-in in a replaced address', `[url "${site.replace('//', '//me:secret@')}/"]\n\tinsteadOf = "${site}/"\n`, {}],
    ['.netrc', '', { HOME: home, USERPROFILE: home }],
    ['settings in the environment', '', { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.extraHeader', GIT_CONFIG_VALUE_0: header }],
    ['settings of a git command around it', '', { GIT_CONFIG_PARAMETERS: `'http.extraheader=${header}'` }],
  ];
  for (const [name, settings, env] of ways) {
    asked.length = 0;
    assert.equal(await having(settings, env, () => access(`${site}/acme/shop.git`)), 'private', name);
    assert(asked.includes(true), `${name}: the first read wasn't signed in`);
    assert.equal(asked.at(-1), false, `${name}: the second read was signed in`);
  }
  rmSync(home, { recursive: true });
});

test('any other answer means the app can\'t tell', async () => {
  box.repo.reset();
  box.repo.approve('other', '{}');
  const settings = `[http]\n\textraHeader = "Authorization: ${SIGN_IN}"\n`;
  const page = '<!DOCTYPE html>\n<html>\n<head><title>Sign in</title></head>\n</html>\n';
  const answers: [string, (res: http.ServerResponse) => boolean][] = [
    ['403', (res) => reply(res, 403, 'Only SSH is allowed')],
    ['404', (res) => reply(res, 404)],
    ['500', (res) => reply(res, 500)],
    ['a web page', (res) => reply(res, 200, page)],
    ['a web page in one line', (res) => reply(res, 200, '<html>Sign in</html>')],
    ['a dropped connection', (res) => { res.destroy(); return true; }],
  ];
  for (const [name, answer] of answers) {
    const site = await serve((req, res) => !isSignedIn(req) && answer(res));
    assert.equal(await having(settings, {}, () => access(`${site}/acme/shop.git`)), 'unknown', name);
  }
});

test('the second read goes through the same proxy as the first', async () => {
  box.repo.reset();
  box.repo.approve('other', '{}');
  let count = 0;
  const proxy = await serve(() => { count++; });
  // This address only exists for the proxy
  const url = 'http://repo.invalid/acme/shop.git';
  assert.equal(await having(`[http]\n\tproxy = ${proxy}\n`, {}, () => access(url)), 'public');
  assert(count > 0);
});

test('a repo that can\'t be opened gives Git\'s own message', async () => {
  const site = await serve((_, res) => reply(res, 404));
  await assert.rejects(box.check(`${site}/acme/shop.git`), /repository .* not found/i);
});

test('SSH link: a sign-in question on a guessed address is checked with GitLab', async () => {
  const project = { id: 1, path_with_namespace: 'acme/shop' };
  const answers: [number, unknown, string][] = [
    [200, project, 'public'],
    [404, { message: '404 Project Not Found' }, 'private'],
    [404, { message: 'Not Found' }, 'unknown'],
    [404, '<html>', 'unknown'],
    [200, '<html>', 'unknown'],
    [200, null, 'unknown'],
    [401, { message: '401 Unauthorized' }, 'unknown'],
    [403, project, 'unknown'],
  ];
  for (const [status, body, expected] of answers) {
    const asked: string[] = [];
    const site = await serve((req, res) => {
      if (!req.url!.startsWith('/api/')) return askSignIn(res);
      asked.push(req.url!);
      return reply(res, status, typeof body === 'string' ? body : JSON.stringify(body));
    });
    const link: RepoLink = { url: 'git@host:acme/shop.git', repoName: 'acme/shop', webUrl: `${site}/acme/shop`, host: 'other', ssh: true };
    assert.equal(await readAccess(link, false), expected, `${status} ${JSON.stringify(body)}`);
    assert.deepEqual(asked, ['/api/v4/projects/acme%2Fshop']);
    // A web link isn't a guess, so there's nothing to ask
    assert.equal(await readAccess({ ...link, url: link.webUrl, ssh: false }, false), 'private');
    assert.equal(asked.length, 1);
  }
});

test('SSH link: a repo that can be read on its web address is public', async () => {
  box.repo.reset();
  box.repo.approve('other', '{}');
  const link: RepoLink = { url: 'git@host:acme/shop.git', repoName: 'acme/shop', webUrl: box.url, host: 'other', ssh: true };
  assert.equal(await readAccess(link, false), 'public');
});

test('SSH link: an address that is only for SSH leads to the website', () => {
  const links = [
    ['ssh://git@ssh.github.com:443/acme/shop.git', 'https://github.com/acme/shop'],
    ['ssh://git@altssh.gitlab.com:443/acme/shop.git', 'https://gitlab.com/acme/shop'],
    ['git@altssh.bitbucket.org:acme/shop.git', 'https://bitbucket.org/acme/shop'],
    ['git@git.acme.com:acme/shop.git', 'https://git.acme.com/acme/shop'],
    ['git@constructor:acme/shop.git', 'https://constructor/acme/shop'],
  ];
  for (const [url, webUrl] of links) assert.deepEqual([parseRepoUrl(url).webUrl, parseRepoUrl(url).url], [webUrl, url]);
});

test('a sign-in question means private where public repos are open, and not on Codeberg', async () => {
  // Stands in for the real website
  const proxy = await serve((_, res) => askSignIn(res));
  const settings = `[http]\n\tproxy = ${proxy}\n`;
  const on = (host: string) => ({ ...parseRepoUrl(`git@${host}:acme/shop.git`), webUrl: `http://${host}/acme/shop` });
  for (const [host, access] of [['github.com', 'private'], ['bitbucket.org', 'private'], ['codeberg.org', 'unknown']]) {
    for (const ssh of [true, false]) {
      const link = { ...on(host), ssh, ...(ssh ? {} : { url: `http://${host}/acme/shop.git` }) };
      assert.equal(await having(settings, {}, () => readAccess(link, false)), access, `${host}, SSH: ${ssh}`);
    }
  }
});
