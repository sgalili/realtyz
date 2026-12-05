import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

const broker = '00000000-0000-0000-0000-000000000034';
const sender = '00000000-0000-0000-0000-000000000001';
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT coalesce(nullif(current_setting('test.role',true),''),'service_role') $$;
    CREATE TABLE admin_broker_onboarding(user_id uuid PRIMARY KEY,created_by uuid,first_login_at timestamptz,invited_at timestamptz,email_invited_at timestamptz,invitation_message_id text,email_message_id text,imported_license_number text,invitation_restart_at timestamptz);
    CREATE TABLE broker_whatsapp_contacts(broker_id uuid,workspace_owner_id uuid,whatsapp_phone text);
    CREATE TABLE platform_system_settings(id boolean,platform_mode text);
    CREATE TABLE demo_view_accounts(user_id uuid);
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE broker_invitation_emails(broker_id uuid,message_id text,created_by uuid,is_demo boolean,created_at timestamptz DEFAULT now(),status text DEFAULT 'sent');
    CREATE TABLE broker_outreach_journeys(broker_id uuid PRIMARY KEY,workspace_owner_id uuid,created_by uuid,enabled boolean,message_consent_at timestamptz,consent_note text,outreach_channel text,outreach_message_id text,run_started_at timestamptz,opted_out_at timestamptz,voice_status text DEFAULT 'not_requested');
    INSERT INTO platform_system_settings VALUES(true,'brokers_only');`);
  await db.exec(readFileSync('drizzle/migrations/0399_broker_email_first_whatsapp_handoff.sql', 'utf8'));
  await db.exec(readFileSync('drizzle/migrations/0400_preserve_broker_email_invitation_evidence.sql', 'utf8'));
  await db.exec(readFileSync('drizzle/migrations/0401_disambiguate_email_invitation_recovery.sql', 'utf8'));
  await db.exec(readFileSync('drizzle/migrations/0402_preserve_permission_on_email_whatsapp_handoff.sql', 'utf8'));
}, 30000);
beforeEach(async () => {
  await db.exec(`SET test.role='service_role'; DELETE FROM broker_outreach_journeys; DELETE FROM broker_whatsapp_contacts; DELETE FROM admin_broker_onboarding; DELETE FROM broker_invitation_emails; DELETE FROM user_roles; DELETE FROM demo_view_accounts;
    INSERT INTO admin_broker_onboarding(user_id,created_by,email_invited_at,email_message_id) VALUES('${broker}','${sender}',now(),'accepted-email');
    INSERT INTO broker_whatsapp_contacts VALUES('${broker}','${broker}','972522854638');
    INSERT INTO broker_invitation_emails(broker_id,message_id,created_by,is_demo) VALUES('${broker}','accepted-email','${sender}',false);
    INSERT INTO user_roles VALUES('${sender}','super_admin');`);
});
afterAll(async () => { await db.close(); });
async function prepare(phone = '972522854638') {
  const result = await db.query<{ journey: Record<string, unknown> | null }>('SELECT prepare_invited_broker_reply($1,$2) AS journey', [phone, 'genuine-inbound-id']);
  return result.rows[0]?.journey;
}
it('matches a manually added email-invited broker without an imported license to the official WhatsApp journey', async () => {
  expect(await prepare()).toMatchObject({ broker_id: broker, workspace_owner_id: broker, created_by: sender, enabled: true, outreach_channel: 'whatsapp', outreach_message_id: 'accepted-email' });
});
it('does not create a journey before successful email acceptance is recorded', async () => {
  await db.exec('DELETE FROM broker_invitation_emails');
  expect(await prepare()).toBeNull();
});
it('does not use an email accepted for a different broker', async () => {
  await db.exec(`UPDATE broker_invitation_emails SET broker_id='00000000-0000-0000-0000-000000000035'`);
  expect(await prepare()).toBeNull();
});
it('rejects an email from a sender without Super Admin authorization', async () => {
  await db.exec('DELETE FROM user_roles');
  expect(await prepare()).toBeNull();
});
it('rejects an unknown sender phone instead of matching names from the starter message', async () => {
  expect(await prepare('972500000099')).toBeNull();
});
it('rejects a shared number even when the other row has a mismatched workspace', async () => {
  await db.exec(`INSERT INTO broker_whatsapp_contacts VALUES('${sender}','${broker}','972522854638')`);
  expect(await prepare()).toBeNull();
});
it('does not revive an opted-out journey', async () => {
  await prepare();
  await db.exec('UPDATE broker_outreach_journeys SET opted_out_at=now()');
  expect(await prepare()).toBeNull();
});
it('does not revive a disabled journey', async () => {
  await prepare();
  await db.exec('UPDATE broker_outreach_journeys SET enabled=false');
  expect(await prepare()).toBeNull();
});
it('keeps retrying the same inbound on one journey without resetting its voice checkpoint', async () => {
  await prepare();
  await db.exec("UPDATE broker_outreach_journeys SET voice_status='accepted'");
  expect(await prepare()).toMatchObject({ voice_status: 'accepted', outreach_message_id: 'accepted-email' });
  expect((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM broker_outreach_journeys')).rows[0]?.count).toBe(1);
});
it('rejects browser callers', async () => {
  await db.exec("SET test.role='authenticated'");
  await expect(prepare()).rejects.toThrow('forbidden');
});
it('does not treat a view-only demo email as onboarding consent', async () => {
  await db.exec('UPDATE broker_invitation_emails SET is_demo=true');
  expect(await prepare()).toBeNull();
});
it('preserves the broker-only role boundary', async () => {
  await db.exec(`INSERT INTO user_roles VALUES('${broker}','developer')`);
  expect(await prepare()).toBeNull();
});
it('restores accepted email evidence cleared by restart without resetting the journey',async()=>{
  await db.exec(`UPDATE admin_broker_onboarding SET email_message_id=NULL,email_invited_at=NULL,invitation_restart_at=now();
    INSERT INTO broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,run_started_at) VALUES('${broker}','${broker}','${sender}',true,'2026-12-05T16:42:00Z');`);
  expect(await prepare()).toMatchObject({outreach_message_id:'accepted-email',outreach_channel:'whatsapp',voice_status:'not_requested'});
  expect((await db.query<{run:string}>('SELECT run_started_at::text AS run FROM broker_outreach_journeys')).rows[0]?.run).toContain('2026-12-05 16:42:00');
});
it('cannot restore a failed email as accepted invitation evidence',async()=>{
  await db.exec("UPDATE admin_broker_onboarding SET email_message_id=NULL,email_invited_at=NULL; UPDATE broker_invitation_emails SET status='failed'");
  expect(await prepare()).toBeNull();
});
it('email permission can continue on WhatsApp while keeping the same waiting checkpoint',async()=>{
  await db.exec(`INSERT INTO broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,outreach_channel,outreach_message_id,voice_status,run_started_at) VALUES('${broker}','${broker}','${sender}',true,'email','accepted-email','pending','2026-12-05T16:42:00Z');`);
  expect(await prepare()).toMatchObject({outreach_channel:'whatsapp',voice_status:'pending',outreach_message_id:'accepted-email'});
});