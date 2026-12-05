import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../supabase/functions/_shared/visitorWaResponses.ts', () => ({ createResponsesCall: vi.fn(() => { throw new Error('welcome must not wait for AI'); }) }));
// Deno-only receiver is loaded at runtime so its npm: imports do not enter app typechecking.
const handlerModule = '../../supabase/functions/_shared/visitorWaHandler.ts';
const { handleVisitorWhatsApp } = await import(handlerModule);
afterEach(() => vi.unstubAllGlobals());

describe('immediate invitation reply', () => {
  it('sends the invitation greeting directly through the official sender and persists acceptance', async () => {
    const patches: unknown[] = [];
    const query = { update: (value: unknown) => { patches.push(value); return query; }, eq: () => query,
      then: (resolve: (value: unknown) => void) => resolve({ error: null }) };
    const admin = { rpc: vi.fn(async(name:string)=>({data:name==='claim_rita_ordered_send'?{claimed:true}:name==='get_public_platform_settings'?[{platform_mode:'brokers_only'}]:'claimed',error:null})), from: vi.fn((table: string) => {
      if (!['visitor_whatsapp_messages','rita_ordered_whatsapp_sends'].includes(table)) throw new Error('must not read tenant data');
      return query;
    }) };
    vi.stubGlobal('Deno', { env: { get: () => 'test-only' } });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, message_id: 'accepted-1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await handleVisitorWhatsApp(admin, { phone: '972500000000', text: 'היי, כאן שי. אשמח לשמוע עוד על TORAFF', messageId: 'incoming-1', officialPhoneNumberId: '123456789' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(request?.body))).toMatchObject({ force_official: true, official_phone_number_id: '123456789', visitor_reply_message_id: 'incoming-1' });
    expect(JSON.parse(String(request?.body))['message']).not.toMatch(/https?:|נשלח|בעוד רגע/);
    expect(patches).toContainEqual(expect.objectContaining({ state: 'sent' }));
  });
  it('deduplicates repeated deliveries before any send', async () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    await handleVisitorWhatsApp({ rpc: async () => ({ data: 'duplicate', error: null }) }, { phone: '972500000000', text: 'היי, כאן שי. אשמח לשמוע עוד על TORAFF', messageId: 'incoming-1' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});