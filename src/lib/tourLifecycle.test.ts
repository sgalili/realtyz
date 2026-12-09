import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const db = new PGlite();
const owner = '00000000-0000-0000-0000-000000000001';
const lead = '00000000-0000-0000-0000-000000000002';

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE TABLE leads(
      id uuid PRIMARY KEY,
      workspace_owner_id uuid,
      preferences jsonb DEFAULT '{}',
      phone_number text,
      email text,
      notes text,
      last_interaction_at timestamptz
    );
    CREATE TABLE property_tours(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id uuid NOT NULL,
      listing_id uuid,
      client_name text NOT NULL,
      client_phone text NOT NULL,
      client_email text,
      scheduled_at timestamptz NOT NULL,
      timezone text NOT NULL DEFAULT 'Asia/Jerusalem',
      property_title text,
      property_address text,
      notes text,
      status text NOT NULL DEFAULT 'pending',
      whatsapp_sent_at timestamptz,
      metadata jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE scheduled_items(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      workspace_owner_id uuid,
      title text NOT NULL,
      content text NOT NULL,
      item_type text NOT NULL DEFAULT 'task',
      channel text NOT NULL DEFAULT 'internal',
      status text NOT NULL DEFAULT 'pending',
      scheduled_for timestamptz NOT NULL,
      metadata jsonb NOT NULL DEFAULT '{}'
    );
    CREATE TABLE interaction_activity_log(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      workspace_owner_id uuid,
      thread_key text NOT NULL,
      platform text NOT NULL DEFAULT 'internal',
      action_type text NOT NULL,
      actor_type text NOT NULL DEFAULT 'system',
      actor_label text,
      content text NOT NULL,
      metadata jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE closing_documents(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      lead_id uuid,
      listing_id uuid,
      workspace_owner_id uuid,
      template_key text,
      status text,
      sent_at timestamptz,
      signed_at timestamptz,
      fields jsonb DEFAULT '{}'
    );
    CREATE TABLE calendar_calls(table_name text, record_id uuid);
    CREATE FUNCTION enqueue_calendar_autosync(_table text, _record_id uuid)
      RETURNS void LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO calendar_calls VALUES(_table, _record_id); END
    $$;
  `);
  await db.exec(readFileSync('drizzle/migrations/0441_tour_lifecycle_workflow.sql', 'utf8'));
  await db.exec(readFileSync('drizzle/migrations/0443_backfill_and_synchronize_property_tours.sql', 'utf8'));
  await db.exec(readFileSync('drizzle/migrations/0445_link_tour_agreements_and_client_summaries.sql', 'utf8'));
  await db.exec(`
    CREATE TRIGGER trg_property_tours_calendar_sync AFTER INSERT OR UPDATE ON property_tours
      FOR EACH ROW EXECUTE FUNCTION on_property_tour_calendar_sync();
    CREATE TRIGGER trg_scheduled_items_calendar_sync AFTER INSERT OR UPDATE ON scheduled_items
      FOR EACH ROW EXECUTE FUNCTION on_scheduled_item_calendar_sync();
  `);
}, 30000);

beforeEach(async () => {
  await db.exec('TRUNCATE leads, property_tours, scheduled_items, interaction_activity_log, closing_documents, calendar_calls;');
  await db.query('INSERT INTO leads(id, workspace_owner_id, phone_number) VALUES($1, $2, $3)', [lead, owner, '0501234567']);
});

afterAll(async () => { await db.close(); });

async function createTour(start = '2027-01-10T10:00:00+02:00') {
  const { rows } = await db.query<{ id: string }>(`
    INSERT INTO property_tours(owner_id, lead_id, client_name, client_phone, scheduled_at, property_address, metadata)
    VALUES($1, $2, 'נועה אזרזר', '0501234567', $3, 'רבי עקיבא 26, ההסתדרות 77', '{"source":"broker_ui"}')
    RETURNING id
  `, [owner, lead, start]);
  return rows[0]!.id;
}

describe('tour lifecycle database rules', () => {
  it('creates exactly one before task and one feedback task with concrete times', async () => {
    const tourId = await createTour();
    const { rows } = await db.query<{ action_type: string; scheduled_for: Date; calendar_sync: boolean }>(`
      SELECT metadata->>'action_type' action_type, scheduled_for,
        (metadata->>'calendar_sync')::boolean calendar_sync
      FROM scheduled_items WHERE metadata->>'tour_id'=$1 ORDER BY scheduled_for
    `, [tourId]);
    expect(rows.map((row) => row.action_type)).toEqual(['tour_reminder', 'tour_feedback']);
    expect(rows.map((row) => row.scheduled_for.toISOString())).toEqual([
      '2027-01-10T07:00:00.000Z',
      '2027-01-10T09:15:00.000Z',
    ]);
    expect(rows.every((row) => row.calendar_sync === false)).toBe(true);
  });

  it('does not enqueue internal reminder tasks to Google Calendar', async () => {
    await createTour();
    const { rows } = await db.query<{ table_name: string }>('SELECT table_name FROM calendar_calls');
    expect(rows.map((row) => row.table_name)).toEqual(['property_tours']);
  });

  it('moves both tasks when the tour moves without creating duplicates', async () => {
    const tourId = await createTour();
    await db.query("UPDATE property_tours SET scheduled_at='2027-01-11T11:00:00+02:00', ends_at='2027-01-11T11:45:00+02:00' WHERE id=$1", [tourId]);
    const { rows } = await db.query<{ scheduled_for: Date }>('SELECT scheduled_for FROM scheduled_items WHERE metadata->>\'tour_id\'=$1 ORDER BY scheduled_for', [tourId]);
    expect(rows.map((row) => row.scheduled_for.toISOString())).toEqual([
      '2027-01-11T08:00:00.000Z',
      '2027-01-11T10:15:00.000Z',
    ]);
  });

  it('cancels both internal tasks and records cancellation in the timeline', async () => {
    const tourId = await createTour();
    await db.query("UPDATE property_tours SET status='cancelled' WHERE id=$1", [tourId]);
    const tasks = await db.query<{ status: string }>('SELECT status FROM scheduled_items WHERE metadata->>\'tour_id\'=$1', [tourId]);
    const timeline = await db.query<{ action_type: string }>('SELECT action_type FROM interaction_activity_log WHERE metadata->>\'tour_id\'=$1 ORDER BY created_at DESC LIMIT 1', [tourId]);
    expect(tasks.rows.map((row) => row.status)).toEqual(['cancelled', 'cancelled']);
    expect(timeline.rows[0]?.action_type).toBe('tour_cancelled');
  });

  it('writes the client summary only after the structured tour exists', async () => {
    await createTour();
    const { rows } = await db.query<{ notes: string }>('SELECT notes FROM leads WHERE id=$1', [lead]);
    expect(rows[0]?.notes).toBe('תיאום סיור: רבי עקיבא 26, ההסתדרות 77, 10/01/2027 10:00');
  });

  it('advances only the exact tour linked to a sent agreement', async () => {
    const first = await createTour();
    const second = await createTour('2027-01-12T10:00:00+02:00');
    await db.query(`
      INSERT INTO closing_documents(lead_id, workspace_owner_id, template_key, status, sent_at, fields)
      VALUES($1, $2, 'tour_agreement', 'sent', now(), jsonb_build_object('tour_id', $3::uuid))
    `, [lead, owner, second]);
    const { rows } = await db.query<{ id: string; lifecycle_stage: string }>('SELECT id, lifecycle_stage FROM property_tours ORDER BY scheduled_at');
    expect(rows.find((row) => row.id === first)?.lifecycle_stage).toBe('scheduled');
    expect(rows.find((row) => row.id === second)?.lifecycle_stage).toBe('agreement_sent');
  });

  it('advances the linked tour to agreement signed', async () => {
    const tourId = await createTour();
    await db.query(`
      INSERT INTO closing_documents(lead_id, workspace_owner_id, template_key, status, signed_at, fields)
      VALUES($1, $2, 'tour_agreement', 'signed', now(), jsonb_build_object('tour_id', $3::uuid))
    `, [lead, owner, tourId]);
    const { rows } = await db.query<{ lifecycle_stage: string }>('SELECT lifecycle_stage FROM property_tours WHERE id=$1', [tourId]);
    expect(rows[0]?.lifecycle_stage).toBe('agreement_signed');
  });

  it('does not mark invite sent merely because an invitation was delivered', async () => {
    const tourId = await createTour();
    await db.query('UPDATE property_tours SET whatsapp_sent_at=now() WHERE id=$1', [tourId]);
    const { rows } = await db.query<{ lifecycle_stage: string }>('SELECT lifecycle_stage FROM property_tours WHERE id=$1', [tourId]);
    expect(rows[0]?.lifecycle_stage).toBe('scheduled');
  });
});
