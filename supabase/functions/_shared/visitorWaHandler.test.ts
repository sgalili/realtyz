import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { handleVisitorWhatsApp, isVisitorWhatsApp } from './visitorWaHandler.ts';
import { VISITOR_WHATSAPP_INTRO } from './visitorWhatsAppPolicy.ts';
import { personalWaSetupReply, personalWaSetupRequest } from './personalWaOnboarding.ts';

Deno.test('new visitor introduction never reads tenant tables', async () => {
  const admin = { from: () => { throw new Error('must not query CRM'); } };
  assertEquals(await isVisitorWhatsApp(admin, '972500000000', VISITOR_WHATSAPP_INTRO), true);
});
Deno.test('property UUID bypasses public session without reading visitor history', async () => {
  const admin = { from: () => { throw new Error('must not query visitor history'); } };
  assertEquals(await isVisitorWhatsApp(admin, '972500000000', '12345678-1234-1234-1234-123456789abc'), false);
});
Deno.test('personal WhatsApp setup request enters the public Rita flow without tenant reads', async () => {
  const admin = { from: () => { throw new Error('must not query tenant data'); } };
  assertEquals(await isVisitorWhatsApp(admin, '972522854638', personalWaSetupRequest('0522854638')), true);
});
Deno.test('personal WhatsApp setup request gets an official deterministic Rita reply without AI', async () => {
  const originalFetch = globalThis.fetch;
  const sends: Array<Record<string, unknown>> = [];
  const admin = {
    rpc: async (name: string) => ({ data: name === 'get_public_platform_settings' ? [{ platform_mode: 'brokers_only' }] : 'claimed', error: null }),
    from: (table: string) => {
      assertEquals(table, 'visitor_whatsapp_messages');
      return { update: (_values: Record<string, unknown>) => {
        const chain = { eq: (_key: string, _value: unknown) => chain,
          then: (resolve: (value: unknown) => void) => resolve({ error: null }) };
        return chain;
      } };
    },
  };
  globalThis.fetch = async (_url, init) => {
    sends.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ success: true, message_id: 'personal-setup-reply' }), { status: 200 });
  };
  try {
    assertEquals(await handleVisitorWhatsApp(admin, { phone: '972522854638', text: personalWaSetupRequest('0522854638'), messageId: 'personal-setup-request', officialPhoneNumberId: 'official-test' }), true);
    assertEquals(sends.length, 1);
    assertEquals(sends[0]?.['message'], personalWaSetupReply());
    assertEquals(sends[0]?.['force_official'], true);
    assertEquals(sends[0]?.['visitor_reply_message_id'], 'personal-setup-request');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test('duplicate webhook claim cannot generate or send another reply', async () => {
  const admin = { rpc: async (name: string) => {
    assertEquals(name, 'claim_visitor_whatsapp_message'); return { data: 'duplicate', error: null };
  }, from: () => { throw new Error('duplicate must not call model/send'); } };
  assertEquals(await handleVisitorWhatsApp(admin, { phone: '972500000000', text: VISITOR_WHATSAPP_INTRO, messageId: 'test-message' }), true);
});

Deno.test('claimed broker-only introduction asks permission without a link or pitch and saves without AI', async () => {
  const originalFetch = globalThis.fetch;
  const sends: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];
  const admin = {
    rpc: async (name: string) => ({ data: name === 'claim_rita_ordered_send' ? {claimed:true} : name === 'get_public_platform_settings'
      ? [{ platform_mode: 'brokers_only' }] : 'claimed', error: null }),
    from: (table: string) => {
      if(!['visitor_whatsapp_messages','rita_ordered_whatsapp_sends'].includes(table))throw new Error('Unexpected table');
      return { update: (values: Record<string, unknown>) => {
        updates.push(values);
        const chain = { eq: (_key: string, _value: unknown) => chain,
          then: (resolve: (value: unknown) => void) => resolve({ error: null }) };
        return chain;
      } };
    },
  };
  globalThis.fetch = async (_url, init) => {
    sends.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ success: true, message_id:`id-${sends.length}` }), { status: 200 });
  };
  try {
    assertEquals(await handleVisitorWhatsApp(admin, { phone: '972500000000',
      text: VISITOR_WHATSAPP_INTRO, messageId: 'broker-intro-test', officialPhoneNumberId: 'official-test' }), true);
    assertEquals(sends.length, 1);
    assertEquals(sends[0]?.['image_url'], undefined);
    assertEquals(sends[0]?.['caption'], undefined);
    assertEquals(sends[0]?.['message'], 'האם תרצה שאשלח לך קישור להתחברות?');
    assertEquals(sends[0]?.['force_official'], true);
    assertEquals(sends[0]?.['visitor_reply_message_id'], 'broker-intro-test');
    assertEquals(sends[0]?.['official_phone_number_id'], 'official-test');
    assertEquals(updates[1]?.['state'], 'sent');
    assertEquals(updates[1]?.['reply'], sends[0]?.['message']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test('a plain hello from a new number gets Rita\'s Yad2 opening by first name', async () => {
  const originalFetch = globalThis.fetch;
  const sends: Array<Record<string, unknown>> = [];
  const claims: Array<Record<string, unknown>> = [];
  const admin = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'claim_visitor_whatsapp_message') claims.push(args);
      return { data: name === 'claim_rita_ordered_send' ? { claimed: true } : name === 'get_public_platform_settings' ? [{ platform_mode: 'brokers_only' }] : 'claimed', error: null };
    },
    from: (_table: string) => {
      const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: null, error: null }), update: () => chain,
        then: (resolve: (value: unknown) => void) => resolve({ error: null }) };
      return chain;
    },
  };
  globalThis.fetch = async (_url, init) => {
    sends.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ success: true, message_id: 'new-contact-reply' }), { status: 200 });
  };
  try {
    assertEquals(await handleVisitorWhatsApp(admin, { phone: '972537759408', name: 'יואב כהן', text: 'היי', messageId: 'new-contact', newContact: true }), true);
    assertEquals(claims[0]?.['_introduction'], true);
    assertEquals(sends.length, 1);
    assertEquals(sends[0]?.['message'], 'היי יואב, כאן ריטה מ־TORAFF 👋\n\nיש לך נכסים שמפורסמים כרגע ביד 2?');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
