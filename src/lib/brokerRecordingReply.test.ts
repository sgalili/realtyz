import { afterEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ admin: {} as unknown, steps: [] as string[] }));
vi.mock('@tanstack/react-start', () => ({
  createServerOnlyFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
    return chain;
  },
}));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/integrations/supabase/client.server', () => ({ get supabaseAdmin() { return state.admin; } }));
vi.mock('./brokerOutreach.server', () => ({
  handleInviteSimulationReply: async () => ({ handled: false }),
  outreachEvent: async (_admin: unknown, _broker: string, kind: string) => { state.steps.push(kind); },
  sendSignedInBrokerAck: async () => { state.steps.push('ack'); },
  sendBrokerVoice: async () => { state.steps.push('voice'); return { sent: true }; },
  sendBrokerCallOffer: async () => { state.steps.push('call-offer'); },
}));
vi.mock('./brokerRitaContext.server', () => ({ loadBrokerRitaContext: async () => ({ gender: 'male' }) }));
import { handleBrokerOutreachReply, handleBrokerOutreachEmailReply } from './brokerOutreach.functions';
afterEach(() => { state.steps = []; });

function setup() {
  const rpc = vi.fn(async (name: string) => ({ data: name === 'get_public_platform_settings' ? [{ platform_mode: 'brokers_only' }] : {}, error: null }));
  state.admin = { rpc, from: (table: string) => {
    const q: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order', 'limit', 'in', 'update']) q[method] = () => q;
    const result = () => ({ data: table === 'profiles' ? [{id:'broker'}] : table === 'broker_whatsapp_contacts' ? [{ broker_id: 'broker', workspace_owner_id: 'broker' }]
      : table === 'broker_outreach_journeys' ? { broker_id: 'broker', enabled: true, outreach_channel: 'whatsapp', outreach_message_id: 'invitation', created_by: 'sender', voice_status: 'pending', first_otp_login_at: null }
      : table === 'broker_outreach_events' ? { id: 'opening-event', detail: { message_id: 'opening-text' } } : null, error: null });
    q['maybeSingle'] = async () => table==='broker_whatsapp_contacts'?{data:{whatsapp_phone:'972500000034'},error:null}:result(); q['then'] = (resolve: (value: unknown) => void) => resolve(result());
    return q;
  } };
  return rpc;
}

describe('real invited-broker recording choice', () => {
  it('cancels non-responder reminders on an email question even before classification',async()=>{
    const rpc=setup();
    await handleBrokerOutreachEmailReply({email:'broker@example.test',messageId:'email-question',text:'איך זה עובד?'});
    expect(rpc).toHaveBeenCalledWith('note_broker_outreach_inbound',{_phone:'972500000034',_message:'email:email-question'});
  });
  it('recognizes yes quoted on the long opening and acknowledges before generating voice, without repeating the opening', async () => {
    setup();
    expect(await handleBrokerOutreachReply({ phone: '972500000034', messageId: 'voice-yes', replyTo: 'opening-text', text: 'כן' })).toEqual({ handled: true });
    expect(state.steps).toEqual(['voice_requested', 'ack', 'voice']);
  });
  it('offers a call instead of marking a recording refusal as unsubscribe or sending audio', async () => {
    const rpc = setup();
    await handleBrokerOutreachReply({ phone: '972500000034', messageId: 'voice-no', replyTo: 'opening-text', text: 'לא מעוניין שתשלחי לי הודעה מוקלטת' });
    expect(state.steps).toEqual(['voice_declined', 'call-offer']);
    expect(rpc.mock.calls.some(call => call[0] === 'record_broker_outreach_reply')).toBe(false);
  });
  it('does not treat a reply quoting an unrelated message as recording consent', async () => {
    setup();
    expect(await handleBrokerOutreachReply({ phone: '972500000034', messageId: 'unrelated', replyTo: 'other-message', text: 'כן' })).toEqual({ handled: false });
    expect(state.steps).toEqual([]);
  });
});