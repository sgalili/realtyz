// Browser job callbacks share one module-level mapping, including incremental scans.
export const CALLBACK_ACTIONS = Object.freeze({ monitor_scan: 'monitor_result', group_fetch: 'fetch_result', group_join: 'join_result', inbox_sync: 'inbox_result', messenger_send: 'send_result', comments_sync: 'comments_result', comment_reply: 'send_result', fb_group_post: 'report' });
const SOCIAL_JOB_TYPES = new Set(['monitor_scan', 'inbox_sync', 'messenger_send', 'comments_sync', 'comment_reply']);
const GROUP_FIELDS = ['group_id', 'group_name', 'group_url', 'group_icon', 'member_count', 'posts_per_day', 'privacy', 'is_member', 'activity_text', 'page_id'];
export function callbackPayload(job, result) {
  if (!job.job_id) throw new Error('missing_job_id');
  if (job.job_type === 'group_fetch') {
    if (!['processing', 'completed', 'failed'].includes(result.status)) throw new Error('invalid_callback_status');
    if (result.groups !== undefined && !Array.isArray(result.groups)) throw new Error('invalid_callback_groups');
    // Never forward browser credentials or unrelated metadata to the connection API.
    return {
      action: 'fetch_result', job_id: job.job_id, status: result.status,
      groups: (result.groups ?? []).map(group => Object.fromEntries(GROUP_FIELDS.filter(key => group?.[key] !== undefined).map(key => [key, group[key]]))),
      ...(typeof result.error === 'string' ? { error: result.error } : {}),
    };
  }
  // Inbox/Messenger/comment callbacks are scoped by the workspace the dispatcher sent; without it the handler returns 400 missing_workspace.
  const workspaceScoped = SOCIAL_JOB_TYPES.has(job.job_type);
  if (workspaceScoped && !job.workspace_owner_id) throw new Error('missing_workspace');
  // fb-group-manager accepts at most 20 membership questions of up to 2,000 characters; longer lists would be rejected with 400.
  if (job.job_type === 'group_join' && Array.isArray(result.requirements)) result = { ...result, requirements: result.requirements.slice(0, 20).map(text => String(text).slice(0, 2000)) };
  return { ...result, action: CALLBACK_ACTIONS[job.job_type] ?? 'report', job_id: job.job_id, ...(workspaceScoped ? { workspace_owner_id: job.workspace_owner_id } : {}), ...(job.dispatch_token ? { dispatch_token: job.dispatch_token } : {}) };
}
export async function reportJob(job, result, { secret, origin, monitorOrigin, request = fetch, logger = console.error }) {
  if (!job.report_url) throw new Error('missing_callback');
  const callback = new URL(job.report_url);
  const monitorCallback=callback.pathname==='/api/public/facebook-monitor/callback';
  if (monitorCallback ? !monitorOrigin || callback.origin!==new URL(monitorOrigin).origin || !job.dispatch_token : !origin || callback.origin !== new URL(origin).origin || !['/functions/v1/fb-session-vault', '/functions/v1/fb-group-manager', '/functions/v1/cloud-group-poster', '/functions/v1/cloud-social-inbox'].includes(callback.pathname)) throw new Error('invalid_callback');
  if (!secret) throw new Error('missing_worker_secret');
  const response = await request(callback.href, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-worker-secret': secret }, body: JSON.stringify(callbackPayload(job, result)), signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    const rawBody = await response.text();
    // Full response diagnostics, never the request, shared secret, or callback URL.
    const responseBody = rawBody.split(secret).join('[redacted]');
    const code = `callback_http_${response.status}`;
    logger(code, { status: response.status, statusText: response.statusText, responseBody });
    throw new Error(`${code}: ${response.status} ${response.statusText}; ${responseBody}`);
  }
  const body = await response.json();
  if (body.error || body.success === false || body.ok === false) throw new Error('callback_not_persisted');
  return true;
}
// Retry delivery of the same result only. Never rerun the browser action/post.
export async function reportJobWithRetry(job, result, options, pause = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await reportJob(job, result, options); }
    catch (error) {
      if (attempt === 2 || /invalid_callback|missing_job_id|missing_workspace|missing_callback|missing_worker_secret|callback_http_4/.test(String(error?.message))) throw error;
      await pause(1000 * 2 ** attempt);
    }
  }
  return false;
}