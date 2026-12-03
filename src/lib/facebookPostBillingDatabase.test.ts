import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const db = new PGlite();
const owner = '00000000-0000-0000-0000-000000000001';

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT coalesce(nullif(current_setting('test.role',true),''),'authenticated')$$;
    CREATE TABLE public.action_pricing(
      action_key text PRIMARY KEY,label_he text NOT NULL,unit_he text NOT NULL DEFAULT 'פעולה',
      price_agorot numeric NOT NULL DEFAULT 0 CHECK(price_agorot>=0),sort_order int NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now(),updated_by uuid
    );
    INSERT INTO public.action_pricing(action_key,label_he,unit_he,price_agorot,sort_order) VALUES
      ('social_post','ישן','פוסט',4,7),('group_post','ישן','פוסט',25,8);
    CREATE TABLE public.social_draft_batches(
      workspace_owner_id uuid NOT NULL,platform text NOT NULL CHECK(platform IN('facebook','instagram')),target_key text NOT NULL,
      drafts_used integer NOT NULL DEFAULT 0 CHECK(drafts_used>=0),pending_request uuid,pending_until timestamptz,
      PRIMARY KEY(workspace_owner_id,platform,target_key)
    );
    CREATE TABLE public.social_draft_requests(
      id uuid PRIMARY KEY,workspace_owner_id uuid NOT NULL,user_id uuid NOT NULL,platform text NOT NULL,target_key text NOT NULL,
      status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','completed','failed')),content text,created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.credit_wallets(user_id uuid PRIMARY KEY,balance_ils numeric NOT NULL);
    CREATE TABLE public.credit_transactions(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),wallet_id uuid,user_id uuid,amount_ils numeric,type text,reference_id uuid,note text
    );
    INSERT INTO public.credit_wallets VALUES('${owner}',10);
    CREATE FUNCTION public.current_workspace_owner() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.workspace',true),'')::uuid$$;
    CREATE FUNCTION public.can_access_workspace_owner(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $1=public.current_workspace_owner()$$;
    CREATE FUNCTION public.get_credits_per_ils() RETURNS numeric LANGUAGE sql AS $$SELECT 4::numeric$$;
    CREATE FUNCTION public.credits_to_ils(numeric) RETURNS numeric LANGUAGE sql AS $$SELECT coalesce($1,0)/public.get_credits_per_ils()$$;
    CREATE FUNCTION public.add_credit(uuid,numeric,text,uuid,text) RETURNS numeric LANGUAGE plpgsql AS $$
      DECLARE new_balance numeric;
      BEGIN
        INSERT INTO public.credit_transactions(wallet_id,user_id,amount_ils,type,reference_id,note) VALUES($1,$1,$2,$3,$4,$5);
        UPDATE public.credit_wallets SET balance_ils=balance_ils+$2 WHERE user_id=$1 RETURNING balance_ils INTO new_balance;
        RETURN new_balance;
      END
    $$;
  `);
  await db.exec(readFileSync('drizzle/migrations/0376_facebook_one_credit_group_post.sql', 'utf8'));
}, 30000);

beforeEach(async () => {
  await db.exec(`
    TRUNCATE public.social_draft_requests,public.social_draft_batches,public.credit_transactions;
    UPDATE public.credit_wallets SET balance_ils=10 WHERE user_id='${owner}';
    SET test.uid='${owner}';
    SET test.workspace='${owner}';
    SET test.role='service_role';
  `);
});

afterAll(async () => { await db.close(); });

async function begin(platform: 'facebook' | 'instagram', request: string, confirm = false) {
  const result = await db.query<{ result: Record<string, unknown> }>(
    'SELECT public.begin_social_draft($1,$2,$3,$4) AS result',
    [request, platform, 'workspace-post', confirm],
  );
  return result.rows[0]!.result;
}

async function finish(request: string, content = 'פוסט לדוגמה') {
  const result = await db.query<{ result: Record<string, unknown> }>(
    'SELECT public.finish_social_draft($1,$2) AS result',
    [request, content],
  );
  return result.rows[0]!.result;
}

async function generate(platform: 'facebook' | 'instagram') {
  const request = randomUUID();
  expect(await begin(platform, request)).toMatchObject({ reserved: true });
  return { request, result: await finish(request) };
}

describe('Facebook and Instagram draft billing', () => {
  it('sets Facebook to exactly 1 credit per post and makes group publishing included', async () => {
    const rows = await db.query<{ action_key: string; credits: string }>(
      "SELECT action_key,price_agorot*public.get_credits_per_ils()/100 AS credits FROM public.action_pricing WHERE action_key IN('social_post','instagram_post','group_post') ORDER BY action_key",
    );
    expect(rows.rows.map(row => ({ action_key: row.action_key, credits: Number(row.credits) }))).toEqual([
      { action_key: 'group_post', credits: 0 },
      { action_key: 'instagram_post', credits: 2 },
      { action_key: 'social_post', credits: 1 },
    ]);
  });

  it('charges exactly 1 credit for every Facebook post without a second publishing charge', async () => {
    const first = await generate('facebook');
    const second = await generate('facebook');
    expect(first.result).toMatchObject({ credits_charged: 1, group_publishing_included: true });
    expect(second.result).toMatchObject({ credits_charged: 1, group_publishing_included: true });
    const charges = await db.query<{ amount_ils: string; note: string }>('SELECT amount_ils,note FROM public.credit_transactions ORDER BY id');
    expect(charges.rows).toHaveLength(2);
    expect(charges.rows.every(row => Number(row.amount_ils) === -0.25 && row.note.startsWith('social_post|1|'))).toBe(true);
    expect(charges.rows.some(row => row.note.startsWith('group_post|'))).toBe(false);
    const wallet = await db.query<{ balance_ils: string }>('SELECT balance_ils FROM public.credit_wallets');
    expect(Number(wallet.rows[0]!.balance_ils)).toBe(9.5);
  });

  it('does not request a three-draft renewal confirmation for Facebook', async () => {
    await db.query("INSERT INTO public.social_draft_batches(workspace_owner_id,platform,target_key,drafts_used) VALUES($1,'facebook','workspace-post',3)", [owner]);
    const request = randomUUID();
    expect(await begin('facebook', request)).toMatchObject({ reserved: true });
    expect((await db.query('SELECT id FROM public.social_draft_requests')).rows).toHaveLength(1);
  });

  it('does not charge again when a completed Facebook request is read back', async () => {
    const { request } = await generate('facebook');
    expect(await finish(request, 'נוסח אחר')).toMatchObject({ cached: true });
    expect((await db.query('SELECT id FROM public.credit_transactions')).rows).toHaveLength(1);
  });

  it('blocks Facebook generation when the wallet lacks 1 credit', async () => {
    await db.query('UPDATE public.credit_wallets SET balance_ils=0.24');
    expect(await begin('facebook', randomUUID())).toEqual({ error: 'insufficient_credits' });
    expect((await db.query('SELECT id FROM public.social_draft_requests')).rows).toHaveLength(0);
    expect((await db.query('SELECT id FROM public.credit_transactions')).rows).toHaveLength(0);
  });

  it('keeps Instagram at 2 credits per three drafts and confirms the next batch', async () => {
    await generate('instagram');
    await generate('instagram');
    await generate('instagram');
    expect((await db.query<{ amount_ils: string }>('SELECT amount_ils FROM public.credit_transactions')).rows).toHaveLength(1);
    expect(Number((await db.query<{ amount_ils: string }>('SELECT amount_ils FROM public.credit_transactions')).rows[0]!.amount_ils)).toBe(-0.5);

    const fourth = randomUUID();
    expect(await begin('instagram', fourth)).toEqual({ confirmation_required: true, credits: 2 });
    expect((await db.query('SELECT id FROM public.credit_transactions')).rows).toHaveLength(1);
    expect(await begin('instagram', fourth, true)).toMatchObject({ reserved: true });
    expect(await finish(fourth)).toMatchObject({ credits_charged: 2 });
    expect((await db.query('SELECT id FROM public.credit_transactions')).rows).toHaveLength(2);
  });
});
