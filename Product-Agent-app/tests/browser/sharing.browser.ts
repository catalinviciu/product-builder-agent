/** The main steps of sharing a product line, on screen. The rules behind them are in the other tests. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app';
import { box, links, nothing, start, store, title } from '../pull-steps';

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
