import { afterEach, describe, expect, it, vi } from 'vitest';
const processCall=vi.hoisted(()=>vi.fn(async()=>({received:true})));
const sendSummary=vi.hoisted(()=>vi.fn(async()=>true));
vi.mock('./ritaVoiceWebhook.server',()=>({processVerifiedRitaPostCall:processCall}));
vi.mock('./brokerOutreach.server',()=>({sendBrokerPostCall:sendSummary}));
import { runBrokerOutreachRecovery } from './brokerOutreachRecovery.server';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.clearAllMocks();});
function setup(kind='post_call',eligible=true){
  const updates:Record<string,unknown>[]=[];
  const job={job_key:'job',kind,context_id:'context',workspace_owner_id:'broker',attempts:1};
  const admin={rpc:async(name:string)=>({data:name==='claim_broker_outreach_recovery_jobs'?[job]:eligible,error:null}),from:(table:string)=>{
    const q:Record<string,unknown>={};for(const method of ['select','eq'])q[method]=()=>q;
    q['update']=(value:Record<string,unknown>)=>{updates.push(value);return q;};
    q['single']=async()=>({data:table==='rita_call_contexts'?{id:'context',workspace_owner_id:'broker',conversation_id:'conversation',status:'queued',source_context:{}}:table==='rita_voice_runtime'?{agent_id:'agent'}:{broker_nonresponse_template_name:null},error:null});
    q['then']=(resolve:(value:unknown)=>void)=>resolve({error:null});return q;
  }};
  return {admin:admin as never,updates};
}
describe('post-call fallback and blocked reminders',()=>{
  it('checks the stored provider call and completes a missing signed webhook without guessing identity',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({conversation_id:'conversation',agent_id:'agent',status:'done',metadata:{call_duration_secs:30},transcript:[]})));
    const {admin}=setup();await runBrokerOutreachRecovery(admin);
    expect(processCall).toHaveBeenCalledWith(admin,expect.objectContaining({type:'post_call_transcription',data:expect.objectContaining({conversation_id:'conversation'})}),'agent');
  });
  it('does not report a call completed while the provider is still processing it',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');vi.stubGlobal('fetch',vi.fn(async()=>Response.json({conversation_id:'conversation',agent_id:'agent',status:'processing'})));
    const {admin,updates}=setup();await runBrokerOutreachRecovery(admin);
    expect(processCall).not.toHaveBeenCalled();expect(updates[0]?.['status']).toBe('pending');
  });
  it('does not send summary messages for a different provider call',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');vi.stubGlobal('fetch',vi.fn(async()=>Response.json({conversation_id:'other',agent_id:'agent',status:'done'})));
    const {admin,updates}=setup();await runBrokerOutreachRecovery(admin);
    expect(processCall).not.toHaveBeenCalled();expect(updates[0]?.['last_error']).toBe('Provider call identity mismatch');
  });
  it('blocks all automatic reminder sends when no approved template is configured',async()=>{
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    const {admin,updates}=setup('nonresponse_24h');await runBrokerOutreachRecovery(admin);
    expect(fetch).not.toHaveBeenCalled();expect(updates[0]?.['status']).toBe('blocked_template');
  });
  it('cancels an engaged recipient instead of performing any provider checks or sends',async()=>{
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    const {admin,updates}=setup('nonresponse_24h',false);await runBrokerOutreachRecovery(admin);
    expect(fetch).not.toHaveBeenCalled();expect(updates[0]?.['status']).toBe('cancelled');
  });
});