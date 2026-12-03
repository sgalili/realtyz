import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleInviteSimulationReply } from './brokerOutreach.server';

const outbound = vi.hoisted(() => vi.fn(async (_input: {rawInput:{phone_number:string}}) => ({ conversation_id: 'real-call' })));
vi.mock('./ritaVoiceOutbound.server', () => ({ startRitaOutboundCall: outbound }));
vi.mock('./brokerRitaContext.server', () => ({ loadBrokerRitaContext: async () => ({ firstName: 'שי', gender: 'male', draftCount: 2, propertyContext: '' }) }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

function setup(incomplete = false, failLink = false) {
  const run = { user_id: 'admin', armed_at: new Date().toISOString(), voice_status: 'armed', voice_message_id: null as string | null };
  const sends = new Map<string, Record<string, unknown>>();
  const steps: string[] = [];
  const admin = {
    rpc: vi.fn(async (name: string, input: Record<string, unknown>) => {
      if (name === 'claim_rita_ordered_send') {
        const flow = String(input['_flow'])+':'+String(input['_step']);
        const row = sends.get(flow);
        if (row) return { data: { ...row, claimed: false }, error: null };
        sends.set(flow, { status: 'sending' });
        return { data: { claimed: true }, error: null };
      }
      return { data: 'claimed', error: null };
    }),
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const q: Record<string, unknown> = {};let pending:Record<string,unknown>|null=null;
      for (const method of ['select', 'gt', 'gte', 'order', 'limit', 'in']) q[method] = () => q;
      q['eq'] = (key: string, value: unknown) => { filters[key] = value; return q; };
      q['update'] = (values: Record<string, unknown>) => {
        pending=values;
        return q;
      };
      q['insert'] = async () => ({ error: null });
      const result = (single: boolean) => {
        if(pending){
          if(table==='invite_simulation_runs')Object.assign(run,pending);
          if(table==='rita_ordered_whatsapp_sends')Object.assign(sends.get(String(filters['flow_key'])+':'+String(filters['step']))??{},pending);
        }
        let data: unknown = null;
        if (table === 'profiles') data = single ? { id: 'admin', full_name: 'שי גלילי', phone: '972500000034', gender: 'male' } : [{ id: 'admin', full_name: 'שי גלילי', gender: 'male' }];
        if (table === 'user_roles') data = [{ user_id: 'admin' }];
        if (table === 'invite_simulation_runs') data = single ? run : ['armed','sending','accepted'].includes(run.voice_status) ? [run] : [];
        if (table === 'visitor_whatsapp_messages') data = [{ message_id: 'inbound' }];
        if (table === 'wa_providers') data = [{ config: { display_phone_number: '972537983832', phone_number_id: 'official', access_token: 'test', api_version: 'v25.0' } }];
        if (table === 'rita_ordered_whatsapp_sends') data = single ? sends.get(String(filters['flow_key'])+':'+String(filters['step'])) ?? null : [{ flow_key: 'already-opened' }];
        return { data, error: null };
      };
      q['single'] = q['maybeSingle'] = async () => result(true);
      q['then'] = (resolve: (value: unknown) => void) => resolve(result(false));
      return q;
    },
    storage: { from: () => ({
      upload: async () => ({ error: null }),
      createSignedUrl: async () => ({ data: { signedUrl: 'https://storage.example/storage/v1/object/sign/ivr-audio/admin/demo.mp3' }, error: null }),
      download: async () => ({ data: new Blob([new Uint8Array(2048)], { type: 'audio/mpeg' }), error: null }),
    }) },
  };
  vi.stubEnv('SUPABASE_URL', 'https://storage.example'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test'); vi.stubEnv('ELEVENLABS_API_KEY', 'test');
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/media')) { steps.push('upload'); return Response.json({ id: 'durable-media' }); }
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    if (url.includes('/with-timestamps')) {
      steps.push('generate');
      return Response.json({ audio_base64: btoa('a'.repeat(320000)), alignment: { characters: Array.from(incomplete ? 'שלום' : String(body['text'])), character_end_times_seconds: [20] } });
    }
    if (body['type'] === 'audio') {
      expect(body['audio']).toEqual({ id: 'durable-media' }); steps.push('audio');
      return Response.json({ messages: [{ id: 'voice-id' }] });
    }
    if(failLink&&body['cta_url'])return Response.json({error:'link rejected'},{status:400});
    steps.push('text');
    return Response.json({ success: true, message_id: `text-${steps.length}` });
  }));
  const reply = (messageId: string, text: string) => handleInviteSimulationReply(admin as never, { phone: '972500000034', messageId, text });
  return { reply, run, steps };
}

describe('Super Admin login-link choice → audio and link → separate call consent', () => {
  it('sends immediate text, complete audio, then a call offer; only a second yes dispatches the call', async () => {
    const { reply, steps } = setup();
    await reply('link-consent-yes', 'כן');
    expect(steps).toEqual(['text', 'generate', 'upload', 'audio', 'text']);
    expect(outbound).not.toHaveBeenCalled();
    await reply('call-yes', 'כן');
    expect(outbound).toHaveBeenCalledTimes(1);
    expect(outbound.mock.calls[0]?.[0]?.rawInput.phone_number).toBe('972500000034');
  });
  it('does not generate audio or send a link after refusal; a later affirmative still requires a separate call yes', async () => {
    const { reply, steps, run } = setup();
    await reply('link-no', 'לא מעוניין בקישור');
    expect(steps).toEqual(['text']); expect(run.voice_message_id).toBeNull(); expect(outbound).not.toHaveBeenCalled();
    await reply('link-yes', 'כן');
    expect(steps).toEqual(['text', 'text', 'generate', 'upload', 'audio', 'text']); expect(outbound).not.toHaveBeenCalled();
    await reply('call-yes', 'כן');
    expect(outbound).toHaveBeenCalledTimes(1);
  });
  it('never offers a call or uploads an audio file whose final sentence is missing', async () => {
    const { reply, steps, run } = setup(true);
    await reply('link-consent-yes', 'כן');
    expect(steps).toEqual(['text', 'generate']); expect(run.voice_status).toBe('armed');
    expect(outbound).not.toHaveBeenCalled();
  });
  it('never resends accepted audio when the following link needs review', async () => {
    const { reply, steps, run } = setup(false,true);
    await reply('link-yes', 'כן');
    expect(steps).toEqual(['text', 'generate', 'upload', 'audio']);
    expect(run.voice_status).toBe('needs_review');
    expect(run.voice_message_id).toBe('voice-id');
    expect(await reply('repeat-yes', 'כן')).toEqual({handled:false});
    expect(steps).toEqual(['text', 'generate', 'upload', 'audio']);
    expect(outbound).not.toHaveBeenCalled();
  });
  it('answers a question without replaying the opening or assuming audio consent', async () => {
    const { reply, steps } = setup();
    await reply('question', 'איך זה עובד?'); expect(steps).toEqual(['text']); expect(outbound).not.toHaveBeenCalled();
  });
});