import { expect, it } from 'vitest';
import { saveGroupFetchCallback, savePostCallback } from '../../supabase/functions/_shared/cloudCallbacks';

type Row = Record<string, any>;
function fixture() {
  const tables: Record<string, Row[]> = {
    fb_group_fetch_jobs: [{ id: 'scan', workspace_owner_id: 'ws', query: '__members__', status: 'processing', groups: [] }],
    messenger_page_bindings: [{ owner_id: 'ws', page_id: '10' }, { owner_id: 'ws', page_id: '20' }],
    fb_user_groups: [],
    campaign_activity_queue: [{ id: 'post', runner: 'cloud', activity_type: 'fb_group_post', status: 'processing' }, { id: 'legacy', runner: 'extension', activity_type: 'fb_group_post', status: 'pending', last_error: 'manual_review_required' }],
  };
  const outcomes: Row[] = [];
  let failInsert = false;
  const admin = {
    from(table: string) {
      const filters: [string, unknown][] = [];
      let patch: Row | null = null;
      let insert: Row | null = null;
      const run = () => {
        const rows = tables[table] ?? [];
        if (insert) {
          if (failInsert) return { data: null, error: { message: 'save_failed' } };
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
        maybeSingle: async () => { const result = run(); return { data: result.data?.[0] ?? null, error: result.error }; },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
      };
      return query;
    },
    rpc: async (_: string, args: Row) => { outcomes.push(args); return { error: null }; },
  };
  return { tables, admin, outcomes, failInsert: () => { failInsert = true; } };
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
  expect(f.tables['fb_group_fetch_jobs']?.[0]?.['status']).toBe('failed');
});
it('persists completed cloud posts and never modifies or replays a legacy extension-pending post', async () => {
  const f = fixture();
  await savePostCallback(f.admin, { job_id: 'post', status: 'completed', post_url: 'https://www.facebook.com/groups/111/posts/222' }, json);
  expect(f.tables['campaign_activity_queue']?.[0]?.['status']).toBe('completed');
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
