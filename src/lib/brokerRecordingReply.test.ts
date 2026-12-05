import { afterEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ admin: {} as unknown, steps: [] as string[], failPreparation: false, events: [] as {kind:string;detail:unknown}[] }));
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
  outreachEvent: async (_admin: unknown, _broker: string, kind: string, detail:unknown) => { state.steps.push(kind); state.events.push({kind,detail}); },
  sendSignedInBrokerAck: async (_admin:unknown,input:{kind?:string}) => {
    state.steps.push(`ack:${input.kind??'unknown'}`);
    if(state.failPreparation)throw new Error('outreach_send_uncertain: WhatsApp התקבלה ללא מזהה הודעה');
    return 'preparation-id';
  },
  sendBrokerVoice: async () => { state.steps.push('voice'); return { sent: true }; },
}));
vi.mock('./brokerRitaContext.server', () => ({ loadBrokerRitaContext: async () => ({ gender: 'male' }) }));
import { handleBrokerOutreachReply, handleBrokerOutreachEmailReply, completeInviteSimulation } from './brokerOutreach.functions';
afterEach(() => { state.steps = []; state.failPreparation = false; state.events=[]; });

function setup() {
  const rpc = vi.fn(async (name: string) => ({ data: name === 'get_public_platform_settings' ? [{ platform_mode: 'brokers_only' }] : {}, error: null }));
  state.admin = { rpc, from: (table: string) => {
    const q: Record<string, unknown> = {};const filters:Record<string,unknown>={};
    for (const method of ['select', 'order', 'limit', 'update']) q[method] = () => q;
    q['eq']=(column:string,value:unknown)=>{filters[column]=value;return q;};
    q['in']=(column:string,value:unknown)=>{filters[column]=value;return q;};
    const result = () => ({ data: table === 'profiles' ? [{id:'broker'}] : table === 'broker_whatsapp_contacts' ? [{ broker_id: 'broker', workspace_owner_id: 'broker' }]
      : table === 'broker_outreach_journeys' ? { broker_id: 'broker', enabled: true, outreach_channel: 'whatsapp', outreach_message_id: 'invitation', created_by: 'sender', voice_status: 'pending', first_otp_login_at: null }
      : table === 'broker_outreach_events' ? (Array.isArray(filters['kind'])?(filters['kind'].includes('initial_reply_accepted')?{id:'opening-event',kind:'initial_reply_accepted',detail:{message_id:'opening-text',inbound_message_id:'first-yes',permission_version:2}}:state.events.at(-1)??null):null) : null, error: null });
    q['maybeSingle'] = async () => table==='broker_whatsapp_contacts'?{data:{whatsapp_phone:'972500000034'},error:null}:result(); q['then'] = (resolve: (value: unknown) => void) => resolve(result());
    return q;
  } };
  return rpc;
}

describe('real invited-broker login-link choice', () => {
  it('never lets login or a manual completion call replace affirmative WhatsApp consent',async()=>{
    state.admin={};
    const result=await completeInviteSimulation({context:{userId:'admin',supabase:{rpc:async()=>({data:true,error:null})}}} as never);
    expect(result).toMatchObject({simulated:false,status:'link_consent_required',voice:'consent_required'});
    expect(state.steps).toEqual([]);
  });
  it('cancels non-responder reminders on an email question even before classification',async()=>{
    const rpc=setup();
    await handleBrokerOutreachEmailReply({email:'broker@example.test',messageId:'email-question',text:'איך זה עובד?'});
    expect(rpc).toHaveBeenCalledWith('note_broker_outreach_inbound',{_phone:'972500000034',_message:'email:email-question'});
  });
  it('recognizes yes quoted on the long opening and acknowledges before generating voice, without repeating the opening', async () => {
    setup();
    expect(await handleBrokerOutreachReply({ phone: '972500000034', messageId: 'voice-yes', replyTo: 'opening-text', text: 'כן' })).toEqual({ handled: true });
    expect(state.steps).toEqual(['login_link_requested', 'ack:link_pending', 'login_link_preparation_sent', 'voice']);
  });
  it('logs a preparation failure and does not start audio after an uncertain WhatsApp result', async () => {
    setup();state.failPreparation=true;
    await expect(handleBrokerOutreachReply({ phone: '972500000034', messageId: 'voice-yes-no-id', replyTo: 'opening-text', text: 'כן' })).rejects.toThrow('outreach_send_uncertain');
    expect(state.steps).toEqual(['login_link_requested', 'ack:link_pending', 'login_link_preparation_failed']);
  });
  it('acknowledges a link refusal without sending audio, a link or a call offer', async () => {
    const rpc = setup();
    await handleBrokerOutreachReply({ phone: '972500000034', messageId: 'voice-no', replyTo: 'opening-text', text: 'לא מעוניין שתשלחי לי הודעה מוקלטת' });
    expect(state.steps).toEqual(['login_link_declined', 'ack:link_declined']);
    expect(rpc.mock.calls.some(call => call[0] === 'record_broker_outreach_reply')).toBe(false);
  });
  it('asks the link question again for a question without starting audio', async () => {
    setup();
    expect(await handleBrokerOutreachReply({ phone: '972500000034', messageId: 'link-question', replyTo: 'opening-text', text: 'מה הקישור עושה?' })).toEqual({ handled: true });
    expect(state.steps).toEqual(['ack:link_question']);
  });
  it('does not treat a reply quoting an unrelated message as login-link consent', async () => {
    setup();
    expect(await handleBrokerOutreachReply({ phone: '972500000034', messageId: 'unrelated', replyTo: 'other-message', text: 'כן' })).toEqual({ handled: false });
    expect(state.steps).toEqual([]);
  });
});