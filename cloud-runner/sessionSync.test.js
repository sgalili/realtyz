import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncGoLoginSession } from './sessionSync.js';

test('reads the linked GoLogin profile and disconnects without closing its browser', async () => {
  let disconnected = false;
  let closedPage = false;
  const page = { goto: async () => {}, url: () => 'https://www.facebook.com/', cookies: async () => [{ name: 'c_user', value: 'fixture-user' }, { name: 'xs', value: 'fixture-session' }], close: async () => { closedPage = true; } };
  const result = await syncGoLoginSession({ profile_id: '123456789012345678901234', gologin_token: 'test-only-token' }, async options => {
    assert.equal(new URL(options.browserWSEndpoint).searchParams.get('profile'), '123456789012345678901234');
    return { newPage: async () => page, disconnect: () => { disconnected = true; } };
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.verified, true);
  assert.equal(closedPage, true);
  assert.equal(disconnected, true);
});

test('checkpoint or login never activates a session even with old auth cookies', async () => {
  const result = await syncGoLoginSession({ profile_id: '123456789012345678901234', gologin_token: 'test-only-token' }, async () => ({
    newPage: async () => ({ goto: async () => {}, url: () => 'https://www.facebook.com/checkpoint/', cookies: async () => [{ name: 'c_user', value: 'old' }, { name: 'xs', value: 'old' }], close: async () => {} }), disconnect() {},
  }));
  assert.equal(result.body.verified, false);
  assert.equal(result.body.error, 'facebook_sign_in_required');
});

test('underlying provider errors never leak tokens or endpoints', async () => {
  const result = await syncGoLoginSession({ profile_id: '123456789012345678901234', gologin_token: 'test-only-token' }, async () => { throw new Error('private-provider-details'); });
  assert.deepEqual(result, { status: 503, body: { error: 'gologin_live_sync_unavailable' } });
});