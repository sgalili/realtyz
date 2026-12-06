import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const db = new PGlite();
const ws = '00000000-0000-0000-0000-000000000001';
const actor = '00000000-0000-0000-0000-000000000002';
const group = '00000000-0000-0000-0000-000000000003';
const job = '00000000-0000-0000-0000-000000000004';

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE fb_user_groups(id uuid PRIMARY KEY,workspace_owner_id uuid,group_id text,group_url text,group_name text,page_id text,is_blocked boolean DEFAULT false,is_selected boolean DEFAULT true,join_status text DEFAULT 'not_joined',pool_status text DEFAULT 'waiting',waiting_reason text,cooldown_until timestamptz,max_posts_per_day int DEFAULT 1,updated_at timestamptz DEFAULT now());
    CREATE TABLE campaign_activity_queue(id uuid PRIMARY KEY,workspace_owner_id uuid,created_by uuid,activity_type text DEFAULT 'fb_group_post',runner text DEFAULT 'cloud',status text DEFAULT 'pending',publication_status text NOT NULL DEFAULT 'pending_time_bank',scheduled_for timestamptz DEFAULT now(),target_ref text,target_label text,payload jsonb DEFAULT '{}',attempts int DEFAULT 0,cloud_attempts int DEFAULT 0,processed_at timestamptz,completed_at timestamptz,claim_expires_at timestamptz,last_error text,
      CONSTRAINT campaign_activity_queue_publication_status_check CHECK(publication_status IN ('pending_time_bank','ready_awaiting_whatsapp_auth','published')));
    CREATE TABLE messenger_page_bindings(owner_id uuid,page_id text,is_selected boolean);
    CREATE TABLE fb_account_post_attempts(workspace_owner_id uuid,job_id uuid,page_id text,attempted_at timestamptz DEFAULT now());
    CREATE FUNCTION fb_rebalance_group_pool(uuid) RETURNS void LANGUAGE sql AS $$SELECT$$;
    CREATE FUNCTION fb_group_key(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$SELECT regexp_replace(coalesce(substring($1 from 'groups/([A-Za-z0-9._-]+)'),$1),'^(fb:|ext:|manual:)','')$$;
  `);
  await db.exec(readFileSync('drizzle/migrations/0053_cloud_post_rotation_and_live_sessions.sql', 'utf8').split('CREATE OR REPLACE FUNCTION public.fb_group_session_wake')[0] ?? '');
  await db.exec(readFileSync('drizzle/migrations/0094_fb_per_page_post_capacity.sql', 'utf8').split('CREATE OR REPLACE FUNCTION public.get_fb_posting_capacity')[0] ?? '');
  await db.exec(readFileSync('drizzle/migrations/0410_facebook_due_queue_dispatch.sql', 'utf8'));
  await db.exec(readFileSync('drizzle/migrations/0411_facebook_queue_execution_status.sql', 'utf8'));
}, 30_000);

beforeEach(async () => {
  await db.exec('TRUNCATE user_roles,fb_user_groups,campaign_activity_queue,fb_account_post_attempts,messenger_page_bindings');
  await db.query(`INSERT INTO user_roles VALUES($1,'super_admin')`, [actor]);
  await db.query(`INSERT INTO fb_user_groups(id,workspace_owner_id,group_id,group_url,group_name,page_id) VALUES($1,$2,'manual:123','https://www.facebook.com/groups/123','Chosen group','page')`, [group, ws]);
  await db.query(`INSERT INTO campaign_activity_queue(id,workspace_owner_id,created_by,target_ref,scheduled_for,payload) VALUES($1,$2,$3,$4,now()-interval '8 minutes','{"e2e_test":true,"group_url":"https://www.facebook.com/groups/123"}')`, [job, ws, actor, group]);
});
afterAll(async () => { await db.close(); });
async function claim() {
  return (await db.query<{ claimed: boolean }>('SELECT fb_claim_cloud_group_post($1) claimed', [job])).rows[0]?.claimed;
}
async function row() {
  return (await db.query<{ status: string; publication_status: string; attempts: number; cloud_attempts: number; target_ref: string; scheduled_for: string; last_error: string | null }>('SELECT * FROM campaign_activity_queue WHERE id=$1', [job])).rows[0];
}

describe('due Facebook queue dispatch', () => {
  it('keeps a due time-bank reservation eligible across repeated monitor calls', async () => {
    const before = await row();
    await db.exec('SELECT monitor_distribution_queue(); SELECT monitor_distribution_queue();');
    expect((await row())?.scheduled_for).toEqual(before?.scheduled_for);
    expect(await claim()).toBe(true);
  });
  it('claims the exact Super Admin test once, counts one attempt, and does not invent membership', async () => {
    expect(await claim()).toBe(true);
    expect(await claim()).toBe(false);
    expect(await row()).toMatchObject({ status: 'processing', publication_status: 'dispatching', attempts: 1, cloud_attempts: 1, target_ref: 'manual:123' });
    expect((await db.query<{ join_status: string }>('SELECT join_status FROM fb_user_groups')).rows[0]?.join_status).toBe('not_joined');
    expect((await db.query('SELECT * FROM fb_account_post_attempts')).rows).toHaveLength(1);
  });
  it('does not dispatch a future reservation', async () => {
    await db.exec("UPDATE campaign_activity_queue SET scheduled_for=now()+interval '1 day'");
    expect(await claim()).toBe(false);
    expect((await row())?.attempts).toBe(0);
  });
  it('keeps the legacy manual-review post untouched', async () => {
    await db.exec("UPDATE campaign_activity_queue SET last_error='manual_review_required'");
    const before = await row();
    expect(await claim()).toBe(false);
    expect(await row()).toEqual(before);
  });
  it('rejects a test flag saved by a regular user', async () => {
    await db.exec('TRUNCATE user_roles');
    expect(await claim()).toBe(false);
    expect(await row()).toMatchObject({ status: 'failed', attempts: 0, last_error: 'super_admin_test_required' });
  });
  it('never rotates an unavailable test to another joined group', async () => {
    await db.exec('UPDATE fb_user_groups SET is_blocked=true');
    await db.query(`INSERT INTO fb_user_groups(id,workspace_owner_id,group_id,group_url,join_status,pool_status) VALUES(gen_random_uuid(),$1,'fb:456','https://www.facebook.com/groups/456','joined','active')`, [ws]);
    expect(await claim()).toBe(false);
    expect(await row()).toMatchObject({ target_ref: group, attempts: 0, last_error: 'test_group_unavailable' });
  });
  it('does not borrow a target from another workspace', async () => {
    await db.query('UPDATE fb_user_groups SET workspace_owner_id=$1', [actor]);
    expect(await claim()).toBe(false);
    expect((await row())?.last_error).toBe('test_group_unavailable');
  });
  it('preserves the 100-attempt account cap for tests', async () => {
    await db.query(`INSERT INTO fb_account_post_attempts(workspace_owner_id,page_id) SELECT $1,'other' FROM generate_series(1,100)`, [ws]);
    expect(await claim()).toBe(false);
    expect(await row()).toMatchObject({ attempts: 0, last_error: 'daily_account_cap' });
  });
  it('preserves the 35-attempt Page cap for tests', async () => {
    await db.exec("UPDATE campaign_activity_queue SET payload=payload||'{\"page_id\":\"page\"}'::jsonb");
    await db.query(`INSERT INTO fb_account_post_attempts(workspace_owner_id,page_id) SELECT $1,'page' FROM generate_series(1,35)`, [ws]);
    expect(await claim()).toBe(false);
    expect(await row()).toMatchObject({ attempts: 0, last_error: 'daily_page_cap' });
  });
  it('preserves account spacing instead of dispatching immediately after another post', async () => {
    await db.query(`INSERT INTO fb_account_post_attempts(workspace_owner_id,page_id) VALUES($1,'other')`, [ws]);
    expect(await claim()).toBe(false);
    expect(await row()).toMatchObject({ attempts: 0, last_error: 'account_spacing' });
  });
  it('keeps ordinary campaigns on verified membership checks', async () => {
    await db.exec("UPDATE campaign_activity_queue SET payload=payload-'e2e_test'");
    expect(await claim()).toBe(false);
    expect((await row())?.last_error).toBe('no_ready_cloud_group');
  });
  it('claims an ordinary due campaign with a verified active group', async () => {
    await db.exec("UPDATE campaign_activity_queue SET payload=payload-'e2e_test'; UPDATE fb_user_groups SET join_status='joined',pool_status='active'");
    expect(await claim()).toBe(true);
    expect(await row()).toMatchObject({ status: 'processing', publication_status: 'dispatching', attempts: 1 });
  });
});