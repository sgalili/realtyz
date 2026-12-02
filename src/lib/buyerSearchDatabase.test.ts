import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll,beforeAll,beforeEach,describe,expect,it } from 'vitest';
let db:PGlite;
const owner='00000000-0000-0000-0000-000000000034';
const other='00000000-0000-0000-0000-000000000035';
const lead='00000000-0000-0000-0000-000000000036';
beforeAll(async () => {
  db=new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA net;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE FUNCTION public.ws_current_access(_ws uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT _ws=auth.uid() $$;
    CREATE FUNCTION public.get_public_platform_settings() RETURNS TABLE(platform_mode text) LANGUAGE sql AS $$ SELECT coalesce(nullif(current_setting('test.mode',true),''),'brokers_only') $$;
    CREATE FUNCTION public.internal_call_headers() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
    CREATE TABLE public.dispatches(body jsonb);
    CREATE FUNCTION net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) RETURNS bigint LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.dispatches VALUES(body); RETURN 1; END $$;
    CREATE TABLE public.leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_owner_id uuid,full_name text,is_demo boolean DEFAULT false,preferences jsonb,city text,neighborhood text,address text,deal_type text);
    ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA public,auth TO authenticated;
    GRANT SELECT ON public.leads TO authenticated;
    CREATE POLICY lead_owner ON public.leads FOR SELECT TO authenticated USING(workspace_owner_id=auth.uid());`);
  await db.exec(readFileSync('drizzle/migrations/0374_buyer_sourcing_jobs.sql','utf8'));
  await db.exec(readFileSync('drizzle/migrations/0375_buyer_search_eligibility_and_lead_access.sql','utf8'));
},30000);
beforeEach(async () => { await db.exec(`DELETE FROM public.leads; DELETE FROM public.dispatches; SELECT set_config('test.mode','brokers_only',false);`); });
afterAll(async () => { await db.close(); });
async function create(kind:string | null='buyer',isDemo=false) {
  await db.query(`INSERT INTO public.leads(id,workspace_owner_id,full_name,preferences,city,neighborhood,deal_type,is_demo) VALUES($1,$2,'דנה כהן',$3::jsonb,'הרצליה','מרכז','sale',$4)`,[lead,owner,JSON.stringify({...(kind ? {lead_kind:kind} : {}),budget_max:2850000,rooms:4.5,parking:true}),isDemo]);
}
async function jobs() { return (await db.query<{id:string;status:string;criteria:Record<string,unknown>}>('SELECT id,status,criteria FROM public.buyer_search_jobs ORDER BY created_at,id')).rows; }
describe('durable broker buyer search jobs',() => {
  it('new buyer immediately queues one search with the complete saved parameters',async () => {
    await create(); const rows=await jobs(); expect(rows).toHaveLength(1); expect(rows[0]?.status).toBe('queued'); expect(rows[0]?.criteria).toMatchObject({city:'הרצליה',neighborhood:'מרכז',budget_max:2850000,rooms:4.5,parking:true,deal_type:'sale'});
    expect((await db.query<{count:number}>('SELECT count(*)::int AS count FROM public.dispatches')).rows[0]?.count).toBe(1);
  });
  it.each(['seller','renter','broker',null])('does not search for a nonbuyer %s',async kind => { await create(kind); expect(await jobs()).toHaveLength(0); });
  it('does not create jobs in full marketplace or demo mode',async () => {
    await db.exec(`SELECT set_config('test.mode','full_marketplace',false)`); await create(); expect(await jobs()).toHaveLength(0);
    await db.exec(`DELETE FROM public.leads; SELECT set_config('test.mode','brokers_only',false)`); await create('buyer',true); expect(await jobs()).toHaveLength(0);
  });
  it('only one worker can claim a job; closing a UI cannot cancel that claim',async () => {
    await create(); const id=(await jobs())[0]?.id; if (!id) throw new Error('missing job');
    const first=await db.query('SELECT * FROM public.claim_buyer_search($1)',[id]); const second=await db.query('SELECT * FROM public.claim_buyer_search($1)',[id]);
    expect(first.rows).toHaveLength(1); expect(second.rows).toHaveLength(0); expect((await jobs())[0]?.status).toBe('searching');
    await db.exec('SET ROLE authenticated');
    await expect(db.query('UPDATE public.buyer_search_jobs SET status=$1 WHERE id=$2',['cancelled',id])).rejects.toThrow('permission denied');
    await db.exec('RESET ROLE'); expect((await jobs())[0]?.status).toBe('searching');
  });
  it('changed buyer criteria cancel the old run and queue a new exact snapshot',async () => {
    await create(); await db.query(`UPDATE public.leads SET preferences=preferences || '{"budget_max":3000000}' WHERE id=$1`,[lead]);
    const rows=await jobs(); expect(rows).toHaveLength(2); expect(rows.filter(row => row.status==='cancelled')).toHaveLength(1); expect(rows.find(row=>row.status==='queued')?.criteria['budget_max']).toBe(3000000);
  });
  it('unrelated updates do not requeue searches',async () => {
    await create(); await db.query('UPDATE public.leads SET full_name=$1 WHERE id=$2',['דנה לוי',lead]); expect(await jobs()).toHaveLength(1);
  });
  it('other workspaces cannot read search criteria or client identity',async () => {
    await create(); await db.query(`SELECT set_config('test.uid',$1,false)`,[other]); await db.exec('SET ROLE authenticated');
    expect((await db.query('SELECT * FROM public.buyer_search_jobs')).rows).toHaveLength(0);
    await db.exec('RESET ROLE'); await db.query(`SELECT set_config('test.uid',$1,false)`,[owner]); await db.exec('SET ROLE authenticated');
    expect((await db.query('SELECT * FROM public.buyer_search_jobs')).rows).toHaveLength(1); await db.exec('RESET ROLE');
  });
});