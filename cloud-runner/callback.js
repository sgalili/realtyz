// Browser job callbacks share one module-level mapping, including incremental scans.
export const CALLBACK_ACTIONS = Object.freeze({ group_fetch: 'fetch_result', group_join: 'join_result', inbox_sync: 'inbox_result', messenger_send: 'send_result', comments_sync: 'comments_result', comment_reply: 'send_result', fb_group_post: 'report' });
export async function reportJob(job, result, { secret, origin, request = fetch }) {
  if (!job.report_url) throw new Error('missing_callback');
  const callback = new URL(job.report_url);
  if (!origin || callback.origin !== new URL(origin).origin || !['/functions/v1/fb-session-vault', '/functions/v1/fb-group-manager', '/functions/v1/cloud-group-poster', '/functions/v1/cloud-social-inbox'].includes(callback.pathname)) throw new Error('invalid_callback');
  if (!secret) throw new Error('missing_worker_secret');
  const response = await request(callback.href, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-worker-secret': secret }, body: JSON.stringify({ ...result, action: CALLBACK_ACTIONS[job.job_type] ?? 'report', job_id: job.job_id, ...(job.dispatch_token ? { dispatch_token: job.dispatch_token } : {}) }), signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`callback_http_${response.status}`);
  const body = await response.json();
  if (body.error || body.success === false || body.ok === false) throw new Error('callback_not_persisted');
  return true;
}
// Retry delivery of the same result only. Never rerun the browser action/post.
export async function reportJobWithRetry(job, result, options, pause = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await reportJob(job, result, options); }
    catch (error) {
      if (attempt === 2 || /invalid_callback|missing_callback|missing_worker_secret|callback_http_4/.test(String(error?.message))) throw error;
      await pause(1000 * 2 ** attempt);
    }
  }
  return false;
}