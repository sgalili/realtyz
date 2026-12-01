import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
const broker='00000000-0000-0000-0000-000000000034';
const sender='00000000-0000-0000-0000-000000000035';
const key=`nonresponse:${broker}:invitation`;
let db:PGlite;
beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT coalesce(nullif(current_setting('test.role',true),''),'service_role') $$;
    CREATE TABLE auth.users(id uuid,last_sign_in_at timestamptz);
    CREATE TABLE public.profiles(id uuid PRIMARY KEY);
    CREATE TABLE public.platform_system_settings(id boolean PRIMARY KEY,platform_mode text);
    INSERT INTO public.platform_system_settings VALUES(true,'brokers_only');
    CREATE TABLE public.admin_broker_onboarding(user_id uuid PRIMARY KEY,created_by uuid,first_login_at timestamptz,invitation_clicked_at timestamptz,invitation_message_id text,invited_at timestamptz);
    CREATE TABLE public.broker_whatsapp_contacts(broker_id uuid,workspace_owner_id uuid,whatsapp_phone text);
    CREATE TABLE public.broker_invitation_sends(broker_id uuid,message_id text,status text);
    CREATE TABLE public.user_roles(user_id uuid,role text);
    CREATE TABLE public.demo_view_accounts(user_id uuid);
    CREATE TABLE public.broker_outreach_journeys(broker_id uuid,interested_at timestamptz,opted_out_at timestamptz,enabled boolean);
    CREATE TABLE public.visitor_whatsapp_messages(phone text,created_at timestamptz);
    CREATE TABLE public.broker_outreach_events(broker_id uuid,created_at timestamptz,kind text);
    CREATE TABLE public.rita_call_contexts(id uuid PRIMARY KEY,workspace_owner_id uuid,conversation_id text,dynamic_variables jsonb,created_at timestamptz,status text);`);
  for(const name of ['0363_broker_outreach_recovery_jobs','0364_broker_recovery_blocked_reminders_and_indexes','0365_broker_reminder_engagement_guard','0366_broker_reminder_template_name_validation'])await db.exec(readFileSync(`drizzle/migrations/${name}.sql`,'utf8'));
},30000);
beforeEach(async()=>{
  await db.exec(`SELECT set_config('test.role','service_role',false); DELETE FROM public.broker_outreach_recovery_jobs; DELETE FROM public.admin_broker_onboarding; DELETE FROM public.broker_whatsapp_contacts; DELETE FROM public.broker_invitation_sends; DELETE FROM public.user_roles; DELETE FROM public.visitor_whatsapp_messages; DELETE FROM public.broker_outreach_events; DELETE FROM public.broker_outreach_journeys; DELETE FROM auth.users; DELETE FROM public.profiles;
    UPDATE public.platform_system_settings SET platform_mode='brokers_only',broker_nonresponse_template_name=NULL;
    INSERT INTO public.profiles VALUES('${broker}'),('${sender}');
    INSERT INTO public.user_roles VALUES('${sender}','super_admin');
    INSERT INTO public.broker_whatsapp_contacts VALUES('${broker}','${broker}','972500000034');
    INSERT INTO public.admin_broker_onboarding(user_id,created_by) VALUES('${broker}','${sender}');
    INSERT INTO public.broker_invitation_sends VALUES('${broker}','invitation','accepted');`);
});
afterAll(async()=>{await db.close();});
async function value(sql:string){return (await db.query<{value:unknown}>(sql)).rows[0]?.value;}
async function invite(){await db.exec(`UPDATE public.admin_broker_onboarding SET invited_at=now(),invitation_message_id='invitation' WHERE user_id='${broker}'`);}
async function eligible(){return value(`SELECT public.broker_nonresponse_job_eligible('${key}') AS value`);}

describe('one-time 24-hour non-responder reminder',()=>{
  it('uses exactly 24 hours after the invitation and remains blocked without a configured template',async()=>{
    await invite();
    expect(await value('SELECT extract(epoch FROM due_at-invitation_at)::integer AS value FROM public.broker_outreach_recovery_jobs')).toBe(86400);
    expect(await value('SELECT status AS value FROM public.broker_outreach_recovery_jobs')).toBe('blocked_template');
    expect((await db.query('SELECT * FROM public.claim_broker_outreach_recovery_jobs(2)')).rows).toHaveLength(0);
  });
  it('does not claim the reminder before its 24-hour deadline even with a template configured',async()=>{
    await db.exec("UPDATE public.platform_system_settings SET broker_nonresponse_template_name='approved_reminder'");await invite();
    expect((await db.query('SELECT * FROM public.claim_broker_outreach_recovery_jobs(2)')).rows).toHaveLength(0);
  });
  it('cancels the reminder on any inbound message, including an unrecognized question',async()=>{
    await invite();await db.exec("SELECT public.note_broker_outreach_inbound('972500000034','any-question')");
    expect(await eligible()).toBe(false);expect(await value('SELECT status AS value FROM public.broker_outreach_recovery_jobs')).toBe('cancelled');
  });
  it('rechecks stored inbound evidence if routing or cancellation failed',async()=>{
    await invite();await db.exec("INSERT INTO public.visitor_whatsapp_messages VALUES('972500000034',now())");
    expect(await eligible()).toBe(false);
  });
  it('excludes anyone who already engaged with the invitation',async()=>{
    await invite();await db.exec(`INSERT INTO public.broker_outreach_journeys VALUES('${broker}',now(),NULL,true)`);
    expect(await eligible()).toBe(false);
  });
  it('never reminds someone who opted out',async()=>{
    await invite();await db.exec(`INSERT INTO public.broker_outreach_journeys VALUES('${broker}',NULL,now(),false)`);
    expect(await eligible()).toBe(false);
  });
  it('excludes rehearsal or non-outreach accounts without an accepted invitation',async()=>{
    await invite();
    await db.exec('DELETE FROM public.admin_broker_onboarding');
    expect(await eligible()).toBe(false);
    expect((await db.query('SELECT * FROM public.claim_broker_outreach_recovery_jobs(2)')).rows).toHaveLength(0);
  });
  it('never reminds someone who already signed in',async()=>{
    await invite();await db.exec(`INSERT INTO auth.users VALUES('${broker}',now())`);
    expect(await eligible()).toBe(false);
  });
  it('counts clicking the personal invitation as engagement',async()=>{
    await invite();await db.exec('UPDATE public.admin_broker_onboarding SET invitation_clicked_at=now()');
    expect(await eligible()).toBe(false);
  });
  it('never switches to a changed or unrelated WhatsApp number',async()=>{
    await invite();await db.exec("UPDATE public.broker_whatsapp_contacts SET whatsapp_phone='972500000099'");
    expect(await eligible()).toBe(false);
  });
  it('deduplicates an accepted invitation and keeps the reminder queue service-only',async()=>{
    await invite();await invite();expect(await value('SELECT count(*)::integer AS value FROM public.broker_outreach_recovery_jobs')).toBe(1);
    expect(await value("SELECT has_table_privilege('authenticated','public.broker_outreach_recovery_jobs','SELECT') AS value")).toBe(false);
    await db.exec("SELECT set_config('test.role','authenticated',false)");
    await expect(db.query('SELECT * FROM public.claim_broker_outreach_recovery_jobs(2)')).rejects.toThrow('forbidden');
  });
});