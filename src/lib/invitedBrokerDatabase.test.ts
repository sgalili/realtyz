import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const broker='00000000-0000-0000-0000-000000000034';
const adminId='00000000-0000-0000-0000-000000000001';
const resetId='00000000-0000-0000-0000-000000000035';
let db:PGlite;
beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS 'SELECT ''service_role''::text';
    CREATE TABLE public.profiles(id uuid,full_name text,gender text);
    CREATE TABLE public.listings(id uuid PRIMARY KEY,workspace_owner_id uuid,address text);
    CREATE TABLE auth.users(id uuid,last_sign_in_at timestamptz);
    CREATE TABLE public.import_invitation_followups(user_id uuid PRIMARY KEY,channel text,due_at timestamptz,message text,status text,cron_job_id bigint);
    CREATE FUNCTION public.schedule_import_invitation_followup(_user uuid,_due timestamptz,_message text) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.import_invitation_followups(user_id,channel,due_at,message,status) VALUES(_user,'whatsapp',_due,_message,'scheduled') ON CONFLICT(user_id) DO UPDATE SET due_at=EXCLUDED.due_at,message=EXCLUDED.message,status='scheduled' $$;
    CREATE FUNCTION public.prepare_invited_broker_reply(text) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
    CREATE FUNCTION public.record_broker_outreach_reply(uuid,text,text,text) RETURNS void LANGUAGE sql AS 'SELECT';
    CREATE TABLE public.platform_system_settings(id boolean PRIMARY KEY,platform_mode text);
    INSERT INTO public.platform_system_settings VALUES(true,'brokers_only');
    CREATE TABLE public.admin_broker_onboarding(user_id uuid,created_by uuid,first_login_at timestamptz,invited_at timestamptz,email_invited_at timestamptz,invitation_message_id text,email_message_id text,imported_license_number text);
    CREATE TABLE public.broker_whatsapp_contacts(broker_id uuid,workspace_owner_id uuid,whatsapp_phone text);
    CREATE TABLE public.demo_view_accounts(user_id uuid);
    CREATE TABLE public.user_roles(user_id uuid,role text);
    CREATE TABLE public.notifications(user_id uuid,event_type text,title text,body text,deep_link text,channel text,delivered boolean);
    CREATE TABLE public.broker_outreach_journeys(broker_id uuid PRIMARY KEY,workspace_owner_id uuid,created_by uuid,enabled boolean DEFAULT false,message_consent_at timestamptz,call_consent_at timestamptz,consent_note text,stage text DEFAULT 'prepared',outreach_message_id text,outreach_channel text,interested_at timestamptz,opted_out_at timestamptz,otp_verified_at timestamptz,otp_verified_phone text,first_otp_login_at timestamptz,call_due_at timestamptz,call_status text DEFAULT 'not_scheduled',cancel_requested_at timestamptz,call_provider_id text,voice_status text DEFAULT 'not_requested',voice_message_id text,last_error text,updated_at timestamptz,call_provider text);
    CREATE TABLE public.broker_outreach_events(broker_id uuid,workspace_owner_id uuid,event_key text UNIQUE,kind text,detail jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
    CREATE TABLE public.rita_whatsapp_status_inbox(delivery_id text PRIMARY KEY,payload jsonb,received_at timestamptz DEFAULT now());
    CREATE FUNCTION public.reconcile_rita_whatsapp_statuses() RETURNS integer LANGUAGE sql AS 'SELECT 0';`);
  for(const name of ['0341_invited_broker_voice_demo','0342_invited_broker_email_entry_evidence','0343_invited_broker_voice_delivery','0344_invited_broker_logged_in_reply','0345_invited_broker_email_whatsapp_handoff','0347_broker_reply_live_signature_alignment'])await db.exec(readFileSync(`drizzle/migrations/${name}.sql`,'utf8'));
  await db.exec(readFileSync('drizzle/migrations/0355_rita_ordered_whatsapp_sends.sql','utf8'));
  await db.exec(readFileSync('drizzle/migrations/0361_broker_alternative_demo_consent.sql','utf8'));
  await db.exec(`CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE FUNCTION public.has_role(_uid uuid,_role text) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role=_role) $$;
    ALTER TABLE public.admin_broker_onboarding ADD COLUMN invitation_link_token uuid DEFAULT gen_random_uuid(), ADD COLUMN first_invitation_at timestamptz, ADD COLUMN first_invitation_channel text, ADD COLUMN invitation_clicked_at timestamptz, ADD COLUMN contact_status text, ADD COLUMN contact_completed_at timestamptz, ADD COLUMN contact_completed_by uuid, ADD COLUMN license_verified_at timestamptz;
    ALTER TABLE public.import_invitation_followups ADD COLUMN queued_at timestamptz, ADD COLUMN last_error text, ADD COLUMN sent_at timestamptz, ADD COLUMN provider_message_id text;
    CREATE TABLE public.broker_invite_queue(broker_id uuid,status text,updated_at timestamptz);
    CREATE TABLE public.broker_invitation_sends(broker_id uuid,status text,created_at timestamptz DEFAULT now(),message_id text);
    CREATE TABLE public.broker_outreach_recovery_jobs(workspace_owner_id uuid,status text,last_error text,updated_at timestamptz);
    CREATE TABLE public.visitor_whatsapp_sessions(phone text PRIMARY KEY);
    CREATE TABLE public.visitor_whatsapp_messages(message_id text PRIMARY KEY,phone text REFERENCES public.visitor_whatsapp_sessions(phone));
    CREATE TABLE public.audit_logs(actor_id uuid,action text,target_table text,target_id text,details jsonb);`);
  await db.exec(readFileSync('drizzle/migrations/0369_broker_invitation_restart.sql','utf8'));
  await db.exec(readFileSync('drizzle/migrations/0370_broker_restart_uuid_and_followup_state.sql','utf8'));
  await db.exec(readFileSync('drizzle/migrations/0371_broker_restart_active_recovery_guard.sql','utf8'));
  await db.exec(readFileSync('drizzle/migrations/0372_broker_invitation_restart_without_license_gate.sql','utf8'));
  await db.exec(readFileSync('drizzle/migrations/0373_broker_restart_preserve_visitor_history.sql','utf8'));
},30000);
beforeEach(async()=>{
  await db.exec(`SET test.uid=''; DELETE FROM public.listings; DELETE FROM public.visitor_whatsapp_messages; DELETE FROM public.profiles; DELETE FROM public.demo_view_accounts; DELETE FROM public.audit_logs; DELETE FROM public.visitor_whatsapp_sessions; DELETE FROM public.broker_invite_queue; DELETE FROM public.broker_invitation_sends; DELETE FROM public.broker_outreach_recovery_jobs; UPDATE public.platform_system_settings SET platform_mode='brokers_only'; DELETE FROM public.rita_ordered_whatsapp_sends; DELETE FROM public.broker_outreach_events; DELETE FROM public.broker_outreach_journeys; DELETE FROM public.broker_whatsapp_contacts; DELETE FROM public.admin_broker_onboarding; DELETE FROM public.rita_whatsapp_status_inbox; DELETE FROM public.import_invitation_followups; DELETE FROM public.user_roles; DELETE FROM auth.users;
    INSERT INTO public.broker_whatsapp_contacts VALUES('${broker}','${broker}','972500000034');
    INSERT INTO public.admin_broker_onboarding(user_id,created_by,email_invited_at,email_message_id,imported_license_number) VALUES('${broker}','${broker}',now(),'email-invite','123');`);
});
afterAll(async()=>{await db.close();});
async function value(sql:string){return (await db.query<{value:unknown}>(sql)).rows[0]?.value;}
async function offer(){
  await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value");
  await db.exec("UPDATE public.broker_outreach_journeys SET voice_status='accepted',voice_message_id='voice',interested_at=now()");
}
async function consent(phone='972500000034',reply='voice',text='כן'){
  return value(`SELECT public.accept_invited_broker_demo('${broker}','${phone}','yes-message','${text}','${reply}') AS value`);
}
async function status(delivery:string,state:string,time='1795910400'){
  const payload=JSON.stringify({entry:[{changes:[{value:{statuses:[{id:'voice',status:state,timestamp:time}]}}]}]});
  return value(`SELECT public.record_rita_whatsapp_status('${delivery}','${payload}'::jsonb) AS value`);
}

describe('durable invited-broker consent and delivery',()=>{
  async function alternativeOffer() {
    await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value");
    await db.exec(`UPDATE public.broker_outreach_journeys SET interested_at=now(),voice_status='pending';
      INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind) VALUES('${broker}','${broker}','recording-refusal','voice_declined');
      INSERT INTO public.rita_ordered_whatsapp_sends(flow_key,step,workspace_owner_id,phone,status,provider_message_id) VALUES('broker-call-offer:${broker}:email-invite','text','${broker}','972500000034','accepted','alternative-offer');`);
  }
  it('permits an alternative call only after recording refusal, a sent call offer and a separate yes',async()=>{
    await alternativeOffer();
    expect(await consent('972500000034','alternative-offer','לא')).toBe(false);
    expect(await consent('972500000034','alternative-offer')).toBe(true);
    expect(await value(`SELECT public.claim_rita_broker_demo('${broker}') AS value`)).toMatchObject({call_phone:'972500000034',voice_message_id:null});
    expect(await value(`SELECT public.claim_rita_broker_demo('${broker}') AS value`)).toBeNull();
  });
  it('rejects an alternative call when the offer was not accepted by WhatsApp',async()=>{
    await alternativeOffer();await db.exec("UPDATE public.rita_ordered_whatsapp_sends SET status='needs_review'");
    expect(await consent('972500000034','alternative-offer')).toBe(false);
  });
  it('keeps alternative call consent scoped to the exact saved personal number and offer',async()=>{
    await alternativeOffer();
    expect(await consent('972500000099','alternative-offer')).toBe(false);
    expect(await consent('972500000034','unrelated')).toBe(false);
  });
  it('never overrides an unsubscribe to send an alternative call',async()=>{
    await alternativeOffer();await db.exec('UPDATE public.broker_outreach_journeys SET opted_out_at=now()');
    expect(await consent('972500000034','alternative-offer')).toBe(false);
  });
  it('requires saved invitation evidence before enrolling an imported contact',async()=>{
    await db.exec('UPDATE public.admin_broker_onboarding SET email_invited_at=NULL,email_message_id=NULL');
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value")).toBeNull();
  });
  it('accepts an email-invited broker on their exact saved WhatsApp number without login',async()=>{
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value")).toMatchObject({broker_id:broker,first_otp_login_at:null,otp_verified_phone:null});
  });
  it('never treats first interest before the voice offer as call consent',async()=>{
    await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value");
    expect(await consent()).toBe(false);
  });
  it.each(['כן','תתקשרי','יאללה','בטח'])('accepts %s only with the saved post-voice consent context',async text=>{
    expect(await consent('972500000034','voice',text)).toBe(false);
    await offer();expect(await consent('972500000034','voice',text)).toBe(true);
  });
  it('claims an accepted pre-login demo once without setting OTP or first login',async()=>{
    await offer();expect(await consent()).toBe(true);
    expect(await value(`SELECT public.claim_rita_broker_demo('${broker}') AS value`)).toMatchObject({call_phone:'972500000034',otp_verified_phone:null,first_otp_login_at:null,stage:'invited_demo'});
    expect(await value(`SELECT public.claim_rita_broker_demo('${broker}') AS value`)).toBeNull();
    expect(await consent()).toBe(false);
  });
  it('rejects a different recipient, an unrelated quote or an information request',async()=>{
    await offer();expect(await consent('972500000099')).toBe(false);expect(await consent('972500000034','other')).toBe(false);expect(await consent('972500000034','voice','שלחי פרטים')).toBe(false);
  });
  it('accepts a reply to the saved access link tied to the voice offer',async()=>{
    await offer();await db.exec(`INSERT INTO public.broker_outreach_events VALUES('${broker}','${broker}','link','login_link_accepted','{"message_id":"link-message","voice_message_id":"voice"}',now())`);
    expect(await consent('972500000034','link-message')).toBe(true);
  });
  it('allows a logged-in invited broker in broker-only mode, still requiring post-audio consent',async()=>{
    await db.exec('UPDATE public.admin_broker_onboarding SET first_login_at=now()');
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value")).toMatchObject({broker_id:broker,otp_verified_phone:null});
    expect(await consent()).toBe(false);
    await offer();expect(await consent()).toBe(true);
    expect(await value(`SELECT public.claim_rita_broker_demo('${broker}') AS value`)).toMatchObject({call_phone:'972500000034'});
  });
  it('preserves full-marketplace exclusion for already logged-in invitation accounts',async()=>{
    await db.exec("UPDATE public.platform_system_settings SET platform_mode='full_marketplace'; UPDATE public.admin_broker_onboarding SET first_login_at=now()");
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value")).toBeNull();
  });
  it('hands an untouched email journey to its exact saved personal WhatsApp reply',async()=>{
    await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value");
    await db.exec("UPDATE public.broker_outreach_journeys SET outreach_channel='email'");
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','wa-reply') AS value")).toMatchObject({outreach_channel:'whatsapp',outreach_message_id:'email-invite'});
  });
  it('never restarts a voice that was already sent or an opted-out email journey',async()=>{
    await offer();await db.exec("UPDATE public.broker_outreach_journeys SET outreach_channel='email'");
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','wa-reply') AS value")).toMatchObject({outreach_channel:'email',voice_status:'accepted'});
    await db.exec('UPDATE public.broker_outreach_journeys SET opted_out_at=now()');
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','another-reply') AS value")).toBeNull();
  });
  it('reconciles an early callback once the voice message id is saved',async()=>{
    await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value");
    expect(await status('early','delivered')).toBe(0);
    await db.exec("UPDATE public.broker_outreach_journeys SET voice_status='accepted',voice_message_id='voice'");
    expect(await value('SELECT public.reconcile_broker_voice_statuses() AS value')).toBe(1);
    expect(await value('SELECT voice_status AS value FROM public.broker_outreach_journeys')).toBe('delivered');
  });
  it('preserves delivery order and deduplicates status receipts with provider time',async()=>{
    await offer();expect(await status('delivered','delivered')).toBe(1);expect(await status('delivered','delivered')).toBe(0);await status('older','sent','1795910390');
    expect(await value('SELECT voice_status AS value FROM public.broker_outreach_journeys')).toBe('delivered');
    expect(await value("SELECT detail->>'provider_timestamp' AS value FROM public.broker_outreach_events WHERE event_key='voice-status:delivered:voice:delivered'")).toBe('1795910400');
  });
  it('allows a legitimately invited Super Admin test account without changing roles',async()=>{
    await db.exec(`INSERT INTO public.user_roles VALUES('${broker}','super_admin')`);
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','super-admin-reply') AS value")).toMatchObject({broker_id:broker});
    expect(await value(`SELECT role AS value FROM public.user_roles WHERE user_id='${broker}'`)).toBe('super_admin');
  });
  it('schedules one 60-second WhatsApp nudge after a positive reply',async()=>{
    await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value");
    expect(await value(`SELECT public.record_broker_outreach_reply('${broker}','positive-1','positive','אשמח','email-invite') AS value`)).toMatchObject({broker_id:broker});
    const due=Number(await value("SELECT round(extract(epoch FROM due_at-now())) AS value FROM public.import_invitation_followups"));
    expect(due).toBeGreaterThanOrEqual(55);expect(due).toBeLessThanOrEqual(65);
    expect(await value("SELECT status AS value FROM public.import_invitation_followups")).toBe('scheduled');
    await value(`SELECT public.record_broker_outreach_reply('${broker}','positive-1','positive','אשמח','email-invite') AS value`);
    expect(await value("SELECT count(*) AS value FROM public.broker_outreach_events WHERE event_key='whatsapp:positive-1'")).toBe(1);
  });
  it('cancels a pending nudge on opt-out',async()=>{
    await value("SELECT public.prepare_invited_broker_reply('972500000034','incoming') AS value");
    await value(`SELECT public.record_broker_outreach_reply('${broker}','positive-2','positive','אשמח','email-invite') AS value`);
    await db.exec("UPDATE public.broker_outreach_journeys SET enabled=true,opted_out_at=NULL,outreach_message_id='email-invite'");
    await value(`SELECT public.record_broker_outreach_reply('${broker}','optout-1','opt_out','הסרה','email-invite') AS value`);
    expect(await value("SELECT status AS value FROM public.import_invitation_followups")).toBe('cancelled');
  });
  it('keeps all invitation consent and phone lookup functions service-only',async()=>{
    for(const fn of ['prepare_invited_broker_reply(text,text)','accept_invited_broker_demo(uuid,text,text,text,text)','invited_broker_call_phone(uuid)'])expect(await value(`SELECT has_function_privilege('authenticated','public.${fn}','EXECUTE') AS value`)).toBe(false);
  });
});

async function restartFixture() {
  await db.exec(`SET test.uid='${adminId}'; INSERT INTO public.user_roles VALUES('${adminId}','super_admin'),('${broker}','agent');
    INSERT INTO public.profiles VALUES('${broker}','דנה כהן','female');
    INSERT INTO auth.users VALUES('${broker}','2026-12-01T17:07:00Z');
    UPDATE public.admin_broker_onboarding SET created_by='${adminId}',first_login_at=now(),invited_at=now(),invitation_message_id='old-invitation',first_invitation_at=now(),first_invitation_channel='whatsapp',invitation_clicked_at=now(),license_verified_at='2026-12-01T17:07:00Z';
    INSERT INTO public.broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,message_consent_at,call_consent_at,stage,outreach_message_id,outreach_channel,interested_at,otp_verified_at,otp_verified_phone,first_otp_login_at,voice_status,voice_message_id,call_status,call_provider_id) VALUES('${broker}','${broker}','${adminId}',true,now(),now(),'first_login','old-invitation','whatsapp',now(),now(),'972500000034',now(),'accepted','old-voice','completed','old-call');
    INSERT INTO public.broker_outreach_events VALUES('${broker}','${broker}','old-opening','initial_reply_accepted','{"message_id":"old-opening"}',now()-interval '1 day');
    INSERT INTO public.broker_invitation_sends(broker_id,status,message_id) VALUES('${broker}','accepted','old-invitation');
    INSERT INTO public.broker_invite_queue VALUES('${broker}','queued',now());
    INSERT INTO public.broker_outreach_recovery_jobs VALUES('${broker}','pending',NULL,now());
    INSERT INTO public.visitor_whatsapp_sessions VALUES('972500000034'),('972500000099');
    INSERT INTO public.visitor_whatsapp_messages VALUES('old-visitor-message','972500000034');
    INSERT INTO public.import_invitation_followups(user_id,channel,due_at,status,message,sent_at,provider_message_id) VALUES('${broker}','whatsapp',now(),'sent','old-followup',now(),'old-followup-id');`);
}
async function restartJourney() { return value(`SELECT public.restart_broker_invitation('${broker}','${resetId}') AS value`); }

describe('explicit Super Admin invitation restart', () => {
  it('preserves all nine existing property records during invitation restart', async () => {
    await restartFixture();
    await db.exec(`INSERT INTO public.listings SELECT gen_random_uuid(),'${broker}', 'Property ' || n FROM generate_series(1,9) n`);
    const before = (await db.query('SELECT * FROM public.listings ORDER BY id')).rows;
    expect(before).toHaveLength(9);
    await restartJourney();
    expect((await db.query('SELECT * FROM public.listings ORDER BY id')).rows).toEqual(before);
  });
  it('clears invitation, reply, voice, OTP-progress, call-consent and call progress while retaining the real identity and history', async () => {
    await restartFixture();
    expect(await restartJourney()).toMatchObject({ restarted: true });
    const journey=(await db.query<Record<string,unknown>>('SELECT * FROM public.broker_outreach_journeys')).rows[0];
    expect(journey).toMatchObject({ enabled:true,stage:'prepared',first_otp_login_at:null,otp_verified_at:null,otp_verified_phone:null,interested_at:null,outreach_message_id:null,outreach_channel:null,voice_status:'not_requested',voice_message_id:null,call_status:'not_scheduled',call_consent_at:null,call_due_at:null,call_provider_id:null,last_error:null });
    expect(journey?.['message_consent_at']).not.toBeNull();
    expect(await value('SELECT first_login_at AS value FROM public.admin_broker_onboarding')).toBeNull();
    expect(await value('SELECT invitation_message_id AS value FROM public.admin_broker_onboarding')).toBeNull();
    expect(await value('SELECT invitation_link_token::text AS value FROM public.admin_broker_onboarding')).toBe(resetId);
    expect(await value('SELECT full_name AS value FROM public.profiles')).toBe('דנה כהן');
    expect(await value('SELECT gender AS value FROM public.profiles')).toBe('female');
    expect(await value('SELECT count(*) AS value FROM auth.users WHERE last_sign_in_at=\'2026-12-01T17:07:00Z\'')).toBe(1);
    expect(await value('SELECT count(*) AS value FROM public.admin_broker_onboarding WHERE license_verified_at=\'2026-12-01T17:07:00Z\'')).toBe(1);
    expect(await value('SELECT count(*) AS value FROM public.broker_invitation_sends')).toBe(1);
    expect(await value('SELECT count(*) AS value FROM public.broker_outreach_events')).toBe(1);
    expect(await value('SELECT status AS value FROM public.broker_invite_queue')).toBe('returned');
    expect(await value('SELECT status AS value FROM public.broker_outreach_recovery_jobs')).toBe('cancelled');
    expect(await value('SELECT provider_message_id AS value FROM public.import_invitation_followups')).toBeNull();
    expect(await value("SELECT details->'previous_followup'->>'provider_message_id' AS value FROM public.audit_logs")).toBe('old-followup-id');
    expect(await value("SELECT count(*) AS value FROM public.visitor_whatsapp_sessions")).toBe(2);
    expect(await value("SELECT count(*) AS value FROM public.visitor_whatsapp_messages WHERE phone='972500000034'")).toBe(1);
  });
  it('makes an accepted new invitation enter the initial WhatsApp flow instead of reviving prior voice/call progress', async () => {
    await restartFixture();await restartJourney();
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','before-new-invite') AS value")).toBeNull();
    await db.exec("UPDATE public.admin_broker_onboarding SET invited_at=now(),invitation_message_id='new-invitation'");
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','new-yes') AS value")).toMatchObject({ outreach_message_id:'new-invitation',outreach_channel:'whatsapp',first_otp_login_at:null,voice_status:'not_requested',call_status:'not_scheduled' });
    expect(await consent('972500000034','old-voice')).toBe(false);
  });
  it('does not reset progress twice on a repeated reset request', async () => {
    await restartFixture();await restartJourney();
    await db.exec("UPDATE public.broker_outreach_journeys SET voice_status='pending'");
    expect(await restartJourney()).toMatchObject({ restarted:true,duplicate:true });
    expect(await value('SELECT voice_status AS value FROM public.broker_outreach_journeys')).toBe('pending');
    expect(await value('SELECT count(*) AS value FROM public.audit_logs')).toBe(1);
  });
  it('rejects non-Super-Admin callers and does not expose anonymous restart access', async () => {
    await restartFixture();await db.exec(`SET test.uid='${broker}'`);
    await expect(restartJourney()).rejects.toThrow('forbidden');
    expect(await value("SELECT has_function_privilege('anon','public.restart_broker_invitation(uuid,uuid)','EXECUTE') AS value")).toBe(false);
  });
  it('never removes an opt-out to start a new invitation', async () => {
    await restartFixture();await db.exec('UPDATE public.broker_outreach_journeys SET opted_out_at=now()');
    await expect(restartJourney()).rejects.toThrow('recipient_opted_out');
  });
  it.each(['generating','sending','needs_review'])('blocks restart while recording work is %s', async status => {
    await restartFixture();await db.exec(`UPDATE public.broker_outreach_journeys SET voice_status='${status}'`);
    await expect(restartJourney()).rejects.toThrow('outgoing_work_requires_review');
  });
  it('continues without a license, broker role, saved WhatsApp or broker-only mode', async () => {
    await restartFixture();
    await db.exec(`DELETE FROM public.user_roles WHERE user_id='${broker}';
      DELETE FROM public.broker_whatsapp_contacts WHERE broker_id='${broker}';
      UPDATE public.admin_broker_onboarding SET imported_license_number=NULL;
      UPDATE public.platform_system_settings SET platform_mode='full_marketplace'`);
    expect(await restartJourney()).toMatchObject({ restarted:true });
    expect(await value(`SELECT count(*) AS value FROM public.user_roles WHERE user_id='${broker}'`)).toBe(0);
    expect(await value('SELECT imported_license_number AS value FROM public.admin_broker_onboarding')).toBeNull();
    expect(await value('SELECT invitation_link_token::text AS value FROM public.admin_broker_onboarding')).toBe(resetId);
  });
  it('routes a fresh reply after a license-free and role-less restart', async () => {
    await restartFixture();
    await db.exec(`DELETE FROM public.user_roles WHERE user_id='${broker}';
      UPDATE public.admin_broker_onboarding SET imported_license_number=NULL;
      UPDATE public.platform_system_settings SET platform_mode='full_marketplace'`);
    await restartJourney();
    await db.exec("UPDATE public.admin_broker_onboarding SET invited_at=now(),invitation_message_id='new-invitation'");
    expect(await value("SELECT public.prepare_invited_broker_reply('972500000034','new-yes') AS value")).toMatchObject({ outreach_message_id:'new-invitation',voice_status:'not_requested',call_status:'not_scheduled' });
  });
  it('does not reset during an active post-call delivery', async () => {
    await restartFixture();await db.exec("UPDATE public.broker_outreach_recovery_jobs SET status='processing'");
    await expect(restartJourney()).rejects.toThrow('outgoing_work_requires_review');
  });
});