import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireMonitoringRunning } from './monitoringActivity.server';

const own = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_user::text $$;
  CREATE FUNCTION public.ws_current_access(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1=auth.uid() $$;
  CREATE TABLE public.workspace_whatsapp_settings(workspace_owner_id uuid, green_api_instance_id text, qr_status text);
  CREATE TABLE public.personal_whatsapp_campaign_limits(instance_id text PRIMARY KEY,workspace_owner_id uuid,paused boolean DEFAULT false,pause_reason text);
  CREATE TABLE public.fb_monitor_runs(workspace_owner_id uuid,status text);
  CREATE TABLE public.fb_monitor_outbox(workspace_owner_id uuid,status text);
  CREATE TABLE public.wa_group_monitor_findings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_owner_id uuid,status text,sender_chat_id text);`);
  for (const file of ['0434_monitoring_activity_control.sql', '0435_monitoring_pause_preserve_safety.sql', '0436_wa_monitor_conversation_consent.sql', '0437_wa_monitor_serialized_replies.sql']) await db.exec(await readFile(`drizzle/migrations/${file}`, 'utf8'));
}, 30000);
beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE public.monitoring_activity_controls,public.workspace_whatsapp_settings,public.personal_whatsapp_campaign_limits,public.fb_monitor_runs,public.fb_monitor_outbox,public.wa_group_monitor_findings CASCADE;
  SELECT set_config('test.user','${own}',false);
  INSERT INTO public.workspace_whatsapp_settings VALUES('${own}','123','connected');`);
});
afterAll(async () => { await db.close(); });
const pause = () => db.query('SELECT public.control_monitoring_activity($1,true,false)', [own]);
describe('monitoring activity consent and isolation', () => {
  it('persists pause and blocks Facebook scans and sends', async () => {
    await pause();
    const state = await db.query<{ paused: boolean }>('SELECT paused FROM public.monitoring_activity_controls WHERE workspace_owner_id=$1', [own]);
    expect(state.rows[0]?.paused).toBe(true);
    await expect(db.query("INSERT INTO public.fb_monitor_runs VALUES($1,'queued')", [own])).rejects.toThrow('מושהים');
    await expect(db.query("INSERT INTO public.fb_monitor_outbox VALUES($1,'sending')", [own])).rejects.toThrow('מושהים');
  });
  it('pauses personal sending without disconnecting the account', async () => {
    await pause();
    const result = await db.query<{ paused: boolean; qr_status: string }>('SELECT l.paused,s.qr_status FROM public.personal_whatsapp_campaign_limits l JOIN public.workspace_whatsapp_settings s USING(workspace_owner_id)');
    expect(result.rows[0]?.paused).toBe(true);
    expect(result.rows[0]?.qr_status).toBe('connected');
  });
  it('requires explicit confirmation to resume', async () => {
    await pause();
    await expect(db.query('SELECT public.control_monitoring_activity($1,false,false)', [own])).rejects.toThrow('אישור מפורש');
    await db.query('SELECT public.control_monitoring_activity($1,false,true)', [own]);
    const result = await db.query<{ paused: boolean }>('SELECT paused FROM public.personal_whatsapp_campaign_limits');
    expect(result.rows[0]?.paused).toBe(false);
  });
  it('preserves uncertainty safety stops during pause and resume', async () => {
    await db.query("INSERT INTO public.personal_whatsapp_campaign_limits VALUES('123',$1,true,'uncertain_delivery_review')", [own]);
    await pause();
    await db.query('SELECT public.control_monitoring_activity($1,false,true)', [own]);
    const result = await db.query<{ paused: boolean; pause_reason: string }>('SELECT paused,pause_reason FROM public.personal_whatsapp_campaign_limits');
    expect(result.rows[0]?.paused).toBe(true);
    expect(result.rows[0]?.pause_reason).toBe('uncertain_delivery_review');
  });
  it('blocks automatic continuation after conversation completion', async () => {
    const finding = await db.query<{ id: string }>("INSERT INTO public.wa_group_monitor_findings(workspace_owner_id,sender_chat_id) VALUES($1,'972501234567@c.us') RETURNING id", [own]);
    const conversation = await db.query<{ id: string }>("INSERT INTO public.wa_monitor_conversations(workspace_owner_id,finding_id,instance_id,sender_chat_id,consent_by,status) VALUES($1,$2,'123','972501234567@c.us',$1,'active') RETURNING id", [own, finding.rows[0]?.id]);
    const id = conversation.rows[0]?.id;
    await db.query("UPDATE public.wa_monitor_conversations SET status='closed',closed_at=now() WHERE id=$1", [id]);
    await expect(db.query("INSERT INTO public.wa_monitor_conversation_turns(workspace_owner_id,conversation_id,external_id,content,status) VALUES($1,$2,'new','שלום','sending')", [own, id])).rejects.toThrow('השיחה הסתיימה');
  });
  it('serializes replies and prevents a second send while one is uncertain', async () => {
    const finding = await db.query<{ id: string }>("INSERT INTO public.wa_group_monitor_findings(workspace_owner_id,sender_chat_id) VALUES($1,'972501234567@c.us') RETURNING id", [own]);
    const conversation = await db.query<{ id: string }>("INSERT INTO public.wa_monitor_conversations(workspace_owner_id,finding_id,instance_id,sender_chat_id,consent_by,status) VALUES($1,$2,'123','972501234567@c.us',$1,'active') RETURNING id", [own, finding.rows[0]?.id]);
    const id = conversation.rows[0]?.id;
    await db.query("INSERT INTO public.wa_monitor_conversation_turns(workspace_owner_id,conversation_id,external_id,content,status) VALUES($1,$2,'a','שלום','uncertain')", [own,id]);
    await expect(db.query("INSERT INTO public.wa_monitor_conversation_turns(workspace_owner_id,conversation_id,external_id,content,status) VALUES($1,$2,'b','שלום','sending')", [own,id])).rejects.toThrow();
    const result = await db.query<{ count: number }>('SELECT count(*)::int as count FROM public.wa_monitor_conversation_turns');
    expect(result.rows[0]?.count).toBe(1);
  });
  it('denies cross workspace changes and reads', async () => {
    await expect(db.query('SELECT public.control_monitoring_activity($1,true,false)', [other])).rejects.toThrow('אין הרשאה');
    await expect(db.query('SELECT public.monitoring_activity_paused($1)', [other])).rejects.toThrow('אין הרשאה');
  });
  it('allows confirmed callbacks to finish without permitting new dispatches', async () => {
    await db.query("INSERT INTO public.fb_monitor_outbox VALUES($1,'sending')", [own]);
    await pause();
    await db.query("UPDATE public.fb_monitor_outbox SET status='sent' WHERE workspace_owner_id=$1", [own]);
    const result = await db.query<{ status: string }>('SELECT status FROM public.fb_monitor_outbox');
    expect(result.rows[0]?.status).toBe('sent');
  });
});
describe('server activity guard', () => {
  it('fails closed before work when the pause cannot be verified', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'unavailable' } });
    await expect(requireMonitoringRunning({ rpc } as unknown as SupabaseClient<Database>, own)).rejects.toThrow('לא ניתן לבדוק');
    expect(rpc).toHaveBeenCalledWith('monitoring_activity_paused', { _ws: own });
  });
});
