import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let db: PGlite;
const owner = '00000000-0000-0000-0000-000000000044';
const other = '00000000-0000-0000-0000-000000000045';
const lead = '00000000-0000-0000-0000-000000000046';

const candidate = (fieldKey: string, value: unknown) => ({
  fieldKey,
  value,
  sourceType: 'activity',
  sourceLabel: 'פעילות WhatsApp',
  sourceId: 'activity-1',
  sourceChannel: 'whatsapp',
  sourceAt: '2026-12-07T10:00:00Z',
  evidence: `${fieldKey}: ${String(value)}`,
});

async function apply(uid: string, candidates: unknown[]) {
  await db.exec('RESET ROLE');
  await db.query(`SELECT set_config('test.uid',$1,false)`, [uid]);
  await db.exec('SET ROLE authenticated');
  const result = await db.query<{ apply_lead_history_enrichment: { applied: unknown[]; skipped: unknown[] } }>(
    'SELECT public.apply_lead_history_enrichment($1,$2::jsonb)',
    [lead, JSON.stringify(candidates)],
  );
  return result.rows[0]!.apply_lead_history_enrichment;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE FUNCTION public.can_access_workspace_owner(_owner uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT _owner=auth.uid() $$;
    CREATE TABLE public.leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_owner_id uuid,city text,address text,preferences jsonb);
    GRANT USAGE ON SCHEMA public,auth TO authenticated;
    GRANT SELECT ON public.leads TO authenticated;
  `);
  await db.exec(readFileSync('drizzle/migrations/0425_lead_history_field_enrichment.sql', 'utf8'));
}, 30_000);

beforeEach(async () => {
  await db.exec('RESET ROLE');
  await db.exec('DELETE FROM public.lead_field_enrichments; DELETE FROM public.leads;');
  await db.query(
    `INSERT INTO public.leads(id,workspace_owner_id,city,address,preferences) VALUES($1,$2,NULL,'רחוב קיים 7','{"manual":"keep","budget_max":2000000}')`,
    [lead, owner],
  );
});

afterAll(async () => {
  await db.close();
});

describe('atomic lead history enrichment', () => {
  it('fills only empty fields and preserves existing native and preference values', async () => {
    const result = await apply(owner, [
      candidate('city', 'הרצליה'),
      candidate('address', 'רחוב חדש 9'),
      candidate('budget_max', 4_000_000),
      candidate('rooms', 4),
    ]);
    expect(result.applied).toHaveLength(2);
    expect(result.skipped).toEqual(expect.arrayContaining([
      expect.objectContaining({ fieldKey: 'address', reason: 'occupied' }),
      expect.objectContaining({ fieldKey: 'budget_max', reason: 'occupied' }),
    ]));
    const row = (await db.query<{ city: string; address: string; preferences: Record<string, unknown> }>('SELECT city,address,preferences FROM public.leads')).rows[0]!;
    expect(row).toEqual({ city: 'הרצליה', address: 'רחוב קיים 7', preferences: { manual: 'keep', budget_max: 2_000_000, rooms: 4 } });
    const provenance = await db.query<{ field_key: string; verification_status: string; evidence: string }>('SELECT field_key,verification_status,evidence FROM public.lead_field_enrichments ORDER BY field_key');
    expect(provenance.rows).toEqual([
      { field_key: 'city', verification_status: 'pending', evidence: 'city: הרצליה' },
      { field_key: 'rooms', verification_status: 'pending', evidence: 'rooms: 4' },
    ]);
  });

  it('is idempotent on rerun and never creates duplicate provenance', async () => {
    await apply(owner, [candidate('city', 'הרצליה')]);
    const second = await apply(owner, [candidate('city', 'רעננה')]);
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual([{ fieldKey: 'city', reason: 'occupied' }]);
    expect((await db.query('SELECT city FROM public.leads')).rows[0]).toEqual({ city: 'הרצליה' });
    expect((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM public.lead_field_enrichments')).rows[0]?.count).toBe(1);
  });

  it('rejects another workspace and unsupported target fields', async () => {
    await expect(apply(other, [candidate('city', 'רעננה')])).rejects.toThrow('Forbidden');
    const result = await apply(owner, [candidate('email', 'private@example.com')]);
    expect(result).toEqual({ applied: [], skipped: [{ fieldKey: 'email', reason: 'invalid' }] });
    expect((await db.query('SELECT city FROM public.leads')).rows[0]).toEqual({ city: null });
  });

  it('allows only an authorized user to mark extracted evidence as manually verified', async () => {
    await apply(owner, [candidate('city', 'הרצליה')]);
    const id = (await db.query<{ id: string }>('SELECT id FROM public.lead_field_enrichments')).rows[0]!.id;
    await db.exec('RESET ROLE');
    await db.query(`SELECT set_config('test.uid',$1,false)`, [other]);
    await db.exec('SET ROLE authenticated');
    await expect(db.query('SELECT public.verify_lead_field_enrichment($1)', [id])).rejects.toThrow('Forbidden');
    await db.exec('RESET ROLE');
    await db.query(`SELECT set_config('test.uid',$1,false)`, [owner]);
    await db.exec('SET ROLE authenticated');
    expect((await db.query<{ verify_lead_field_enrichment: boolean }>('SELECT public.verify_lead_field_enrichment($1)', [id])).rows[0]?.verify_lead_field_enrichment).toBe(true);
    expect((await db.query('SELECT verification_status FROM public.lead_field_enrichments')).rows[0]).toEqual({ verification_status: 'verified' });
  });
});
