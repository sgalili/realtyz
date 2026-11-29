import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readRitaPlatformMode, useBrokerMessaging } from './ritaBrokerMessaging.ts';

Deno.test('broker-only mode selects broker messaging even without a broker tag', () => {
  assertEquals(useBrokerMessaging('brokers_only', false), true);
});

Deno.test('broker invite context keeps broker messaging in marketplace mode', () => {
  assertEquals(useBrokerMessaging('full_marketplace', true), true);
});

Deno.test('unrelated marketplace visitors retain marketplace messaging', () => {
  assertEquals(useBrokerMessaging('full_marketplace', false), false);
});

Deno.test('public settings select the persisted mode, not caller-supplied roles', async () => {
  const calls: string[] = [];
  const mode = await readRitaPlatformMode({ rpc: async name => {
    calls.push(name);
    return { data: [{ platform_mode: 'full_marketplace' }], error: null };
  } });
  assertEquals(calls, ['get_public_platform_settings']);
  assertEquals(mode, 'full_marketplace');
});

Deno.test('failed mode reads default to broker presentation', async () => {
  const mode = await readRitaPlatformMode({ rpc: async () => ({ data: null, error: { code: 'timeout' } }) });
  assertEquals(mode, 'brokers_only');
});