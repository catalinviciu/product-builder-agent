/** The main steps of sharing a product line, on screen. The rules behind them are in the other tests. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app';
import { box, links, nothing, start, startPushed, store, title } from '../pull-steps';

const button = (name: string) => ({ name, exact: true });

async function waitFor(isTrue: () => unknown) {
  for (let i = 0; !isTrue(); i += 1) {
    assert(i < 100, `never became true: ${isTrue}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

test('a push offers the prompt first, and then the request', async () => {
  start(title('opp1', 'Mine'), null);
  const { page, events, errors, copied, reload } = await openApp();
  await page.getByRole('button', button('Push')).click();
  await page.getByText('Pushed: 1 change to approve').waitFor();
  assert.match(box.repo.read(links().shop.sent.at(-1).branch, 'shop'), /"title": "Mine"/);
  assert.deepEqual(events.filter((e) => e.name.startsWith('ProductLine')).map((e) => e.name), ['ProductLinePushed']);

  await page.getByRole('button', button('Copy prompt')).click();
  await page.getByText('Prompt copied. When you have the summary').waitFor();
  assert.match((await copied())!, /shop-pushed\.json/);

  await reload();
  await page.getByText('Prompt copied. When you have the summary').waitFor();
  assert.deepEqual(errors, []);
});

test('the button and the link for creating the request go away once they are used or closed', async () => {
  const requestUrl = 'https://gitlab.example/new';
  start(title('opp1', 'Mine'), null);
  const { page, errors, opened, reload } = await openApp();
  const create = page.getByText('Create the request', { exact: true });
  const push = page.getByRole('button', button('Push'));
  /** The test repo has no page for creating a request, so this adds one. */
  const pushWithPage = async (keepsBox: boolean) => {
    await push.click();
    await page.getByRole('button', button('Copy prompt')).waitFor();
    const linked = links();
    linked.shop.sent.at(-1).requestUrl = requestUrl;
    if (!keepsBox) delete linked.shop.sent.at(-1).box;
    box.writeLinks(linked);
    await reload();
    if (keepsBox) await page.getByRole('button', button('Copy prompt')).click();
    await create.waitFor();
  };
  const staysAway = async () => {
    await create.waitFor({ state: 'detached' });
    await waitFor(() => links().shop.sent.at(-1).isRequestDone);
    await reload();
    await page.getByRole('button', button('Go back to the approved version')).waitFor();
    assert.equal(await create.count(), 0);
  };

  await pushWithPage(true);
  await create.click();
  assert.deepEqual(await opened(), [requestUrl]);
  await staysAway();

  await pushWithPage(true);
  await page.getByRole('button', button('Dismiss')).click();
  await staysAway();

  await pushWithPage(false);
  const [tab] = await Promise.all([page.waitForEvent('popup'), create.click()]);
  await tab.close();
  await staysAway();

  await pushWithPage(false);
  await page.getByRole('button', button('Dismiss')).click();
  await staysAway();
  assert.deepEqual(errors, []);
});

test('after the merge, coming back to the app takes the link away without a reload', async () => {
  const branch = startPushed(title('opp1', 'Mine'));
  const linked = links();
  linked.shop.sent[0].requestUrl = 'https://gitlab.example/new';
  box.writeLinks(linked);
  const { page, errors } = await openApp();
  const create = page.getByText('Create the request', { exact: true });
  const goBack = page.getByRole('button', button('Go back to the approved version'));
  await create.waitFor();
  await page.evaluate(() => { Object.assign(window, { isSamePage: true }); });

  const comeBack = async () => {
    const answer = page.waitForResponse((r) => r.url().endsWith('/api/sharing/newer'));
    await page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
    await answer;
  };
  await comeBack();
  assert.deepEqual([await create.count(), await goBack.count()], [1, 1]);

  box.repo.merge(branch);
  const pl = JSON.parse(box.repo.read('main', 'shop'));
  title('opp2', 'Theirs')(pl);
  box.repo.approve('shop', JSON.stringify(pl));
  await comeBack();
  await create.waitFor({ state: 'detached' });
  await goBack.waitFor({ state: 'detached' });
  await page.getByText('A newer version is approved. Pull it before you start editing.').waitFor();
  assert.equal(store().entities.opp2.title, 'I miss offers');
  assert.equal(await page.evaluate(() => 'isSamePage' in window), true);
  assert.deepEqual(errors, []);
});

test('while it looks for the merge it says so, and it looks again while the person stays', async () => {
  const branch = startPushed(title('opp1', 'Mine'));
  const linked = links();
  linked.shop.sent[0].requestUrl = 'https://gitlab.example/new';
  box.writeLinks(linked);
  const { page, errors } = await openApp();
  const create = page.getByText('Create the request', { exact: true });
  const goBack = page.getByRole('button', button('Go back to the approved version'));
  const checking = page.getByText('Checking if your request was merged…');
  await goBack.waitFor();
  await checking.waitFor({ state: 'detached' });

  let asked = 0;
  let letThrough = () => {};
  await page.route('**/api/sharing/newer', async (route) => {
    asked += 1;
    await new Promise<void>((done) => { letThrough = done; });
    await route.continue();
  });
  await page.clock.install();
  const shown = async () => [await checking.count(), await create.count(), await goBack.count()];
  const comeBack = () => page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await comeBack();
  await checking.waitFor();
  assert.deepEqual(await shown(), [1, 0, 0]);
  await waitFor(() => asked === 1);
  letThrough();
  await goBack.waitFor();
  assert.deepEqual(await shown(), [0, 1, 1]);

  // Looking again is silent, and stops after 5 minutes
  for (let i = 2; i <= 11; i += 1) {
    const answer = page.waitForResponse((r) => r.url().endsWith('/api/sharing/newer'));
    await page.clock.runFor(30_000);
    await waitFor(() => asked === i);
    assert.deepEqual(await shown(), [0, 1, 1]);
    letThrough();
    await answer;
  }
  await page.clock.runFor(120_000);
  assert.equal(asked, 11);

  await comeBack();
  await waitFor(() => asked === 12);
  letThrough();
  await goBack.waitFor();
  box.repo.merge(branch);
  await page.clock.runFor(30_000);
  await waitFor(() => asked === 13);
  letThrough();
  await goBack.waitFor({ state: 'detached' });
  assert.deepEqual(await shown(), [0, 0, 0]);
  // Nothing is offered anymore, so it stops looking
  await page.clock.runFor(90_000);
  assert.equal(asked, 13);
  assert.deepEqual(errors, []);
});

test('when the check fails, the links are there again', async () => {
  startPushed(title('opp1', 'Mine'));
  const { page } = await openApp();
  const goBack = page.getByRole('button', button('Go back to the approved version'));
  await goBack.waitFor();
  await page.route('**/api/sharing/newer', async (route) => {
    await new Promise((done) => setTimeout(done, 500));
    await route.abort();
  });
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  await page.getByText('Checking if your request was merged…').waitFor();
  await goBack.waitFor();
  assert.equal(await page.getByText('Checking if your request was merged…').count(), 0);
});

test('an approved version from a newer app says to update, on opening, pulling and picking it', async () => {
  start(title('opp1', 'Mine'), null);
  const file = JSON.parse(box.repo.read('main', 'shop'));
  box.repo.approve('shop', JSON.stringify({ ...file, schemaVersion: 99 }));
  box.repo.approve('other', JSON.stringify({ ...file, id: 'other', name: 'Other shop', schemaVersion: 99 }));
  const { page } = await openApp();
  const message = page.getByText('The approved version needs the latest version of the Product Agent app. Ask your coding agent to install it.');
  await message.waitFor();
  await page.getByRole('button', button('Pull')).click();
  await page.getByRole('alert').filter({ has: message }).waitFor();
  assert.deepEqual([await message.count(), store().entities.opp1.title], [1, 'Mine']);
  await page.getByRole('button', button('Dismiss')).click();

  await page.getByRole('button', { name: /^Product line Shop/i }).click();
  await page.getByRole('button', button('Open shared product line')).click();
  await page.getByLabel('Repo link').fill(box.url);
  await page.getByRole('button', button('Find product lines')).click();
  await page.getByText('Other shop').click();
  await message.waitFor();
  assert.deepEqual(Object.keys(JSON.parse(box.storeText())), ['shop']);
});

test('a pull shows the approved version without a reload', async () => {
  start(nothing, title('bo', 'Theirs'));
  const { page, events, errors } = await openApp();
  await page.getByRole('button', button('Pull')).click();
  await page.getByText('Theirs').first().waitFor();
  assert.equal(store().entities.bo.title, 'Theirs');
  assert.deepEqual(events.filter((e) => e.name.startsWith('ProductLine')).map((e) => e.name), ['ProductLinePulled']);
  assert.deepEqual(errors, []);
});

test('a pull that clashes changes nothing and offers a prompt', async () => {
  start(title('opp1', 'Mine'), title('opp1', 'Theirs'));
  const { page, copied } = await openApp({ theme: 'light' });
  await page.getByRole('button', button('Pull')).click();
  await page.getByText('1 clash to settle').waitFor();
  assert.equal(store().entities.opp1.title, 'Mine');
  await page.getByRole('button', button('Copy prompt')).click();
  await page.getByRole('button', button('Finish pull')).waitFor();
  assert.match((await copied())!, /Mine[\s\S]*Theirs/);
});
