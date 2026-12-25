import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFromAnotherSite } from '../app/lib/other-sites';

const ask = (method: string, headers: Record<string, string>) =>
  isFromAnotherSite(new Request('http://localhost:3000/api/store', { method, headers: { host: 'localhost:3000', ...headers } }));

test('a page of another website can not change the data', () => {
  assert.equal(ask('POST', { origin: 'https://other.example', 'sec-fetch-site': 'cross-site' }), true);
  assert.equal(ask('POST', { origin: 'http://localhost:5000', 'sec-fetch-site': 'same-site' }), true);
  // Older browsers send only the origin, and a page in a sandbox sends "null"
  assert.equal(ask('POST', { origin: 'https://other.example' }), true);
  assert.equal(ask('POST', { origin: 'null' }), true);
});

test("the app's own page, coding agents and reads go through", () => {
  assert.equal(ask('POST', { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }), false);
  assert.equal(ask('POST', { origin: 'http://localhost:3000' }), false);
  assert.equal(ask('PATCH', {}), false);
  assert.equal(ask('GET', { origin: 'https://other.example', 'sec-fetch-site': 'cross-site' }), false);
});
