import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { routeOwnerCommand } from './wa-companion-router.ts';

// Minimal stub: any query chain resolves to "nothing found".
const chain: any = new Proxy(function () {}, {
  get: (_t, prop) => (prop === 'then' ? (resolve: any) => resolve({ data: null }) : chain),
  apply: () => chain,
});
const admin: any = new Proxy(function () {}, {
  get: (_t, prop) => (prop === 'from' ? () => chain : chain),
  apply: () => chain,
});

const ctx = (text: string) => ({
  admin,
  supabaseUrl: 'https://example.supabase.co',
  serviceKey: 'service',
  senderPhone: '972546811841',
  ownerUserId: '8f66ac1a-070a-4485-ac3b-07697d6c4b9e',
  text,
});

Deno.test('the requested introduction answers instantly without the AI path', async () => {
  const r = await routeOwnerCommand(ctx('היי, כאן שי. אשמח לשמוע עוד על TORAFF'));
  assertEquals(r.handled, true);
  if (r.handled) {
    assertEquals(r.action, 'about_toraaff');
    assertEquals(r.reply.includes('ריטה'), true);
    assertEquals(r.reply.includes('TORAFF'), true);
  }
});

Deno.test('plain curiosity about TORAFF answers instantly', async () => {
  for (const text of ['אשמח לשמוע עוד', 'מה זה TORAFF', 'איך זה עובד']) {
    const r = await routeOwnerCommand(ctx(text));
    assertEquals(r.handled, true, text);
    if (r.handled) assertEquals(r.action, 'about_toraaff', text);
  }
});

Deno.test('real commands are never swallowed by the curiosity answer', async () => {
  for (const text of ['תכין פוסט על רחוב ביאליק 3', 'תגובה ללקוח האחרון', 'אשמח לשמוע עוד על רחוב ביאליק 3 תכין פוסט']) {
    const r = await routeOwnerCommand(ctx(text));
    if (r.handled) assertEquals(r.action !== 'about_toraaff', true, text);
  }
});
