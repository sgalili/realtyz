import { expect, it } from 'vitest';
import { handleGroupFetchRequest, saveGroupFetchCallback, savePostCallback } from '../../supabase/functions/_shared/cloudCallbacks';
import { reportJob, reportJobWithRetry } from '../../cloud-runner/callback.js';

type Row = Record<string, any>;
function fixture() {
  const tables: Record<string, Row[]> = {
    fb_group_fetch_jobs: [{ id: 'scan', workspace_owner_id: 'ws', query: '__members__', status: 'processing', groups: [] }],
    messenger_page_bindings: [{ owner_id: 'ws', page_id: '10' }, { owner_id: 'ws', page_id: '20' }],
    fb_user_groups: [],
    campaign_activity_queue: [{ id: 'post', runner: 'cloud', activity_type: 'fb_group_post', status: 'processing' }, { id: 'legacy', runner: 'extension', activity_type: 'fb_group_post', status: 'pending', last_error: 'manual_review_required' }],
  };
  const outcomes: Row[] = [];
  let insertFailure: ((row: Row) => string | null) | null = null;
  const admin = {
    from(table: string) {
      const filters: [string, unknown][] = [];
      let patch: Row | null = null;
      let insert: Row | null = null;
      const run = () => {
        const rows = tables[table] ?? [];
        if (insert) {
          const failure = insertFailure?.(insert);
          if (failure) return { data: null, error: { message: failure } };
          rows.push({ id: `saved-${rows.length}`, ...insert });
          return { data: [insert], error: null };
        }
        const data = rows.filter(row => filters.every(([key, value]) => row[key] === value));
        if (patch) for (const row of data) Object.assign(row, patch);
        return { data, error: null };
      };
      const query: any = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
        is: (key: string, value: unknown) => { filters.push([key, value]); return query; },
        update: (value: Row) => { patch = value; return query; },
        insert: (value: Row) => { insert = value; return query; },
        limit: () => query,
        maybeSingle: async () => { const result = run(); return { data: result.data?.[0] ?? null, error: result.error }; },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
      };
      return query;
    },
    rpc: async (_: string, args: Row) => { outcomes.push(args); return { error: null }; },
  };
  return { tables, admin, outcomes, failInsert: () => { insertFailure = () => 'save_failed'; }, failInsertFor: (groupId: string, message = 'save_failed') => { insertFailure = row => row['group_id'] === groupId ? message : null; }, recoverInsert: () => { insertFailure = null; } };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
it('persists incremental memberships from both Pages and personal profile before acknowledging final completion', async () => {
  const f = fixture();
  const group = (id: string, page: string | null) => ({ group_id: id, group_name: `Group ${id}`, page_id: page, is_member: true });
  const first = await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'processing', groups: [group('111', '10'), group('222', '20'), group('333', null), group('444', 'foreign')] }, json);
  expect(first.status).toBe(200);
  expect(f.tables['fb_user_groups']?.map(row => [row['group_id'], row['page_id']])).toEqual([['fb:111', '10'], ['fb:222', '20'], ['fb:333', null]]);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['status']).toBe('processing');
  await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'completed', groups: [group('111', '10')] }, json);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['status']).toBe('completed');
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['groups']).toHaveLength(3);
  expect(f.tables['fb_user_groups']).toHaveLength(3);
});
it('retains already-saved memberships and reports a later save failure', async () => {
  const f = fixture();
  await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'processing', groups: [{ group_id: '111', group_name: 'One', is_member: true }] }, json);
  f.failInsert();
  const response = await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'processing', groups: [{ group_id: '222', group_name: 'Two', is_member: true }] }, json);
  expect(response.status).toBe(500);
  expect(f.tables['fb_user_groups']).toHaveLength(1);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['groups']).toHaveLength(1);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['status']).toBe('processing');
  f.recoverInsert();
  const retry = await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'completed', groups: [{ group_id: '222', group_name: 'Two', is_member: true }] }, json);
  expect(retry.status).toBe(200);
  expect(f.tables['fb_user_groups']).toHaveLength(2);
});
it('saves all 32 discovered groups when duplicates, empty activity titles and long names are present', async () => {
  const f = fixture();
  f.tables['fb_user_groups']?.push({ id: 'existing-2', workspace_owner_id: 'ws', group_id: 'fb:2', group_name: 'Existing name', page_id: '10', is_blocked: false });
  const groups = Array.from({ length: 32 }, (_, index) => ({
    group_id: String(index + 1),
    group_name: `Group ${index + 1}`,
    is_member: true,
    page_id: null,
  }));
  groups[1]!['group_name'] = 'Last active 2 hours ago';
  groups[2]!['group_name'] = 'א'.repeat(240);
  groups[3]!['group_name'] = 'פעיל לאחרונה לפני שעה';
  const response = await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'processing', groups }, json);
  expect(response.status).toBe(200);
  expect(f.tables['fb_user_groups']).toHaveLength(32);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['groups']).toHaveLength(32);
  expect(f.tables['fb_user_groups']?.find(row => row['group_id'] === 'fb:2')).toMatchObject({ id: 'existing-2', page_id: '10', group_name: 'קבוצה 2' });
  expect(f.tables['fb_user_groups']?.find(row => row['group_id'] === 'fb:3')?.['group_name']).toHaveLength(200);
  expect(f.tables['fb_user_groups']?.find(row => row['group_id'] === 'fb:4')?.['group_name']).toBe('קבוצה 4');
  expect(f.tables['fb_user_groups']?.every(row => !/^Last active|^פעילה? לאחרונה/i.test(row['group_name']))).toBe(true);
});
it('treats the database group_already_saved guard as idempotent and saves the rest of the batch', async () => {
  const f = fixture();
  f.failInsertFor('fb:2', 'group_already_saved');
  const groups = [1, 2, 3].map(id => ({ group_id: String(id), group_name: `Group ${id}`, is_member: true }));
  const response = await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'processing', groups }, json);
  expect(response.status).toBe(200);
  expect(f.tables['fb_user_groups']?.map(row => row['group_id'])).toEqual(['fb:1', 'fb:3']);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['groups']).toHaveLength(3);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['error']).toBeNull();
});
it('continues after an individual save failure and preserves the remaining groups for retry', async () => {
  const f = fixture();
  f.failInsertFor('fb:2');
  const groups = [1, 2, 3].map(id => ({ group_id: String(id), group_name: `Group ${id}`, is_member: true }));
  const partial = await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'processing', groups }, json);
  expect(partial.status).toBe(500);
  expect(f.tables['fb_user_groups']?.map(row => row['group_id'])).toEqual(['fb:1', 'fb:3']);
  expect(f.tables['fb_group_fetch_jobs']?.[0]).toMatchObject({ status: 'processing' });
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['groups']).toHaveLength(2);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['error']).toContain('1 קבוצות לא נשמרו');
  f.recoverInsert();
  const retry = await saveGroupFetchCallback(f.admin, { job_id: 'scan', status: 'completed', groups }, json);
  expect(retry.status).toBe(200);
  expect(f.tables['fb_user_groups']?.map(row => row['group_id'])).toEqual(['fb:1', 'fb:3', 'fb:2']);
  expect(f.tables['fb_group_fetch_jobs']?.[0]).toMatchObject({ status: 'completed', error: null });
});
it('persists completed cloud posts and never modifies or replays a legacy extension-pending post', async () => {
  const f = fixture();
  await savePostCallback(f.admin, { job_id: 'post', status: 'completed', post_url: 'https://www.facebook.com/groups/111/posts/222' }, json);
  expect(f.tables['campaign_activity_queue']?.[0]?.['status']).toBe('completed');
  expect(f.tables['campaign_activity_queue']?.[0]?.['publication_status']).toBe('published');
  expect(f.tables['campaign_activity_queue']?.[0]?.['runner_note']).toContain('/posts/222');
  expect(f.outcomes).toEqual([{ _job: 'post', _ok: true, _error: null }]);
  await savePostCallback(f.admin, { job_id: 'legacy', status: 'completed' }, json);
  expect(f.tables['campaign_activity_queue']?.[1]).toMatchObject({ runner: 'extension', status: 'pending', last_error: 'manual_review_required' });
  expect(f.outcomes).toHaveLength(1);
});
it('ignores duplicate completion without double-recording an outcome', async () => {
  const f = fixture();
  await savePostCallback(f.admin, { job_id: 'post', status: 'completed' }, json);
  await savePostCallback(f.admin, { job_id: 'post', status: 'completed' }, json);
  expect(f.outcomes).toHaveLength(1);
});
it('persists a runner failure as failed rather than time-bank waiting or publication', async () => {
  const f = fixture();
  const response = await savePostCallback(f.admin, { job_id: 'post', status: 'failed', error: 'cloud_task_failed' }, json);
  expect(response.status).toBe(200);
  expect(f.tables['campaign_activity_queue']?.[0]).toMatchObject({ status: 'failed', publication_status: 'failed', last_error: 'cloud_task_failed', completed_at: null });
  expect(f.outcomes).toEqual([{ _job: 'post', _ok: false, _error: 'cloud_task_failed' }]);
});

it('persists the runner stage and reason instead of a generic failure', async () => {
  const f = fixture();
  const error = 'פתיחת תיבת הכתיבה · not_group_member: החשבון המחובר אינו חבר בקבוצה';
  await savePostCallback(f.admin, { job_id: 'post', status: 'failed', stage: 'composer', failure_code: 'not_group_member', error }, json);
  expect(f.tables['campaign_activity_queue']?.[0]).toMatchObject({ status: 'failed', last_error: error });
  expect(f.outcomes).toEqual([{ _job: 'post', _ok: false, _error: error }]);
});
it('marks a completed post that waits for group admin approval', async () => {
  const f = fixture();
  await savePostCallback(f.admin, { job_id: 'post', status: 'completed', pending_approval: true, post_url: 'https://www.facebook.com/groups/1' }, json);
  expect(f.tables['campaign_activity_queue']?.[0]).toMatchObject({ status: 'completed', runner_note: 'ממתין לאישור מנהלי הקבוצה · https://www.facebook.com/groups/1' });
});

const workerJob = { job_type: 'group_fetch', job_id: 'scan', report_url: 'https://callback.example/functions/v1/fb-session-vault' };
const member = (id: string, page: string | null) => ({ group_id: id, group_name: `Group ${id}`, page_id: page, is_member: true });
function callbackTransport(f: ReturnType<typeof fixture>, statuses: number[]) {
  const request: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    expect(req.headers.get('Content-Type')).toBe('application/json');
    expect(req.headers.has('Authorization')).toBe(false);
    const response = await handleGroupFetchRequest(f.admin, req, await req.json(), json, r => r.headers.get('x-worker-secret') === 'test-worker-secret');
    statuses.push(response.status);
    return response;
  };
  return { secret: 'test-worker-secret', origin: 'https://callback.example', request, logger: () => {} };
}
it('reportJob reaches the actual vault HTTP boundary, deduplicates physical groups and persists every identity result', async () => {
  const f = fixture();
  const statuses: number[] = [];
  const options = callbackTransport(f, statuses);
  await reportJob(workerJob, { status: 'processing', groups: [member('111', null), member('111', '10')] }, options);
  await reportJob(workerJob, { status: 'completed', groups: [member('111', null), member('111', '10'), member('222', '20'), member('333', '999')] }, options);
  await reportJob(workerJob, { status: 'completed', groups: [member('222', '20')] }, options);
  expect(statuses).toEqual([200, 200, 200]);
  expect(f.tables['fb_user_groups']?.map(row => [row['group_id'], row['page_id'], row['workspace_owner_id']])).toEqual([['fb:111', null, 'ws'], ['fb:222', '20', 'ws']]);
  expect(f.tables['fb_group_fetch_jobs']?.[0]).toMatchObject({ status: 'completed', error: null });
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['groups']).toHaveLength(3);
});
it('reportJob excludes unrelated browser credentials that the vault rejects with HTTP 400', async () => {
  const f = fixture();
  const statuses: number[] = [];
  await reportJob(workerJob, { status: 'completed', token: 'unrelated-test-metadata', groups: [{ ...member('111', null), cookies: 'not-a-group-field' }] }, callbackTransport(f, statuses));
  expect(statuses).toEqual([200]);
  expect(f.tables['fb_user_groups']).toHaveLength(1);
});
it('rejects invalid status, missing job ID, malformed groups and unauthorized callbacks before persistence', async () => {
  const f = fixture();
  const req = new Request(workerJob.report_url);
  for (const [body, code] of [
    [{ action: 'fetch_result', job_id: 'scan', status: 'done', groups: [] }, 'invalid_status'],
    [{ action: 'fetch_result', status: 'completed', groups: [] }, 'missing_job_id'],
    [{ action: 'fetch_result', job_id: 'scan', status: 'processing', groups: {} }, 'invalid_groups'],
  ] as const) {
    const response = await handleGroupFetchRequest(f.admin, req, body, json, () => true);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: code });
  }
  const denied = await handleGroupFetchRequest(f.admin, req, { action: 'fetch_result', job_id: 'scan', status: 'completed', groups: [member('111', null)] }, json, () => false);
  expect(denied.status).toBe(401);
  expect(f.tables['fb_user_groups']).toHaveLength(0);
});
it('retries a transient rejected batch without acknowledging lost groups or replaying the scan', async () => {
  const f = fixture();
  f.failInsert();
  const statuses: number[] = [];
  const pauses: number[] = [];
  await reportJobWithRetry(workerJob, { status: 'processing', groups: [member('111', null)] }, callbackTransport(f, statuses), async ms => { pauses.push(ms); f.recoverInsert(); });
  expect(statuses).toEqual([500, 200]);
  expect(pauses).toEqual([1000]);
  expect(f.tables['fb_user_groups']).toHaveLength(1);
});
it('persists recoverable final groups even when another Page scan fails', async () => {
  const f = fixture();
  const statuses: number[] = [];
  await reportJob(workerJob, { status: 'failed', groups: [member('111', null), member('222', '20')], error: 'Page 10 unavailable' }, callbackTransport(f, statuses));
  expect(statuses).toEqual([200]);
  expect(f.tables['fb_user_groups']).toHaveLength(2);
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['status']).toBe('failed');
});
