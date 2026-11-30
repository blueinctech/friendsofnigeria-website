/**
 * Cloudflare Turnstile verification (src/lib/server/turnstile.ts), with a fake Cloudflare.
 *   npm test
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { turnstileEnabled, verifyTurnstile } from '../src/lib/server/turnstile.ts';

const fake = (reply: unknown, seen: URLSearchParams[] = []) =>
  (async (_url: string, init: { body: URLSearchParams }) => {
    seen.push(init.body);
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply));
  }) as unknown as typeof fetch;

afterEach(() => {
  delete process.env.TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
});
const configure = () => {
  process.env.TURNSTILE_SITE_KEY = 'site';
  process.env.TURNSTILE_SECRET_KEY = 'secret';
};

test('without keys, Turnstile is off and every submission passes', async () => {
  assert.equal(turnstileEnabled(), false);
  assert.deepEqual(await verifyTurnstile(undefined, null, fake({ success: false })), { ok: true });
});

test('a missing token is refused without calling Cloudflare', async () => {
  configure();
  const seen: URLSearchParams[] = [];
  const r = await verifyTurnstile('', '1.2.3.4', fake({ success: true }, seen));
  assert.equal(r.ok, false);
  assert.equal(seen.length, 0);
});

test('a valid token passes, sending the secret and visitor IP', async () => {
  configure();
  const seen: URLSearchParams[] = [];
  assert.deepEqual(await verifyTurnstile('tok', '1.2.3.4', fake({ success: true }, seen)), { ok: true });
  assert.equal(seen[0].get('secret'), 'secret');
  assert.equal(seen[0].get('response'), 'tok');
  assert.equal(seen[0].get('remoteip'), '1.2.3.4');
});

test('an invalid token or a Cloudflare outage is refused', async () => {
  configure();
  assert.equal((await verifyTurnstile('tok', null, fake({ success: false, 'error-codes': ['invalid-input-response'] }))).ok, false);
  assert.equal((await verifyTurnstile('tok', null, fake(new Error('down')))).ok, false);
});
