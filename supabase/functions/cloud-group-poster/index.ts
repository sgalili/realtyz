// cloud-group-poster
// Cloud publishing worker bridge for Facebook group posts. Runs on a cron tick,
// claims due queue rows whose runner is 'cloud', and hands each job to a
// headless-browser worker (CLOUD_BROWSER_WORKER_URL) together with the
// decrypted Facebook session cookies. The user's laptop can be off.
//
// Modes:
//   POST {}                              -> dispatch tick (cron / owner triggered)
//   POST { action: "report", ... }        -> worker callback with the result
//        headers: x-worker-secret: CLOUD_WORKER_SHARED_SECRET
//        body: { job_id, status: "completed" | "failed", error?, post_url? }

import { requireCaller, safeEqual, canAccessWorkspace } from "../_shared/authz.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { decryptSession } from "../_shared/sessionCrypto.ts";
import { anonymousSocialText, socialPrivacyIdentities } from '../_shared/socialIdentityPrivacy.ts';
import { savePostCallback } from "../_shared/cloudCallbacks.ts";
import { publishedPostText } from '../_shared/promotionalFooter.ts';
import { goLoginToken } from '../_shared/gologin.ts';

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ENC_KEY = Deno.env.get("FB_SESSION_ENC_KEY") ?? "";
const WORKER_URL = Deno.env.get("CLOUD_BROWSER_WORKER_URL") ?? "";
const WORKER_SECRET = Deno.env.get("CLOUD_WORKER_SHARED_SECRET") ?? "";

const BATCH = 5;
const LEASE_MIN = 10;
const MAX_ATTEMPTS = 3;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

  /* ── worker callback ─────────────────────────────────────────────────── */
  if (body?.action === "report") {
    if (!WORKER_SECRET || !safeEqual(req.headers.get("x-worker-secret") ?? "", WORKER_SECRET)) return json({ error: "unauthorized" }, 401);
    return savePostCallback(admin, body, json);
  }
  const caller = await requireCaller(req, ["service", "cron", "user"]);
  if (caller instanceof Response) return caller;
  const jobId = typeof body.job_id === 'string' ? body.job_id : null;
  if (caller.kind === 'user') {
    if (!jobId) return json({ error: 'job_id_required' }, 400);
    const { data: job, error } = await admin.from('campaign_activity_queue').select('workspace_owner_id').eq('id', jobId).maybeSingle();
    if (error || !job || !await canAccessWorkspace(caller.userId, job.workspace_owner_id, admin)) return json({ error: 'forbidden' }, 403);
  }

  if (WORKER_SECRET && !jobId) {
    await fetch(`${SUPABASE_URL}/functions/v1/fb-group-manager`, { method:'POST', headers:{'Content-Type':'application/json','x-worker-secret':WORKER_SECRET}, body:JSON.stringify({action:'tick'}), signal:AbortSignal.timeout(20000) }).catch(() => {});
    // Messenger, comments and lead capture ride the same cron (self-throttled to every 10 min).
    await fetch(`${SUPABASE_URL}/functions/v1/cloud-social-inbox`, { method:'POST', headers:{'Content-Type':'application/json','x-worker-secret':WORKER_SECRET}, body:JSON.stringify({action:'tick'}), signal:AbortSignal.timeout(20000) }).catch(() => {});
  }

  /* ── dispatch tick ───────────────────────────────────────────────────── */
  // Re-evaluate due reservations and backlog with current daily capacity.
  // Uses the existing tick; no additional scheduler or provider requests.
  const { error: capacityError } = await admin.rpc('monitor_distribution_queue');
  if (capacityError) {
    console.error('[cloud-group-poster] distribution capacity check failed', { code: capacityError.code, message: capacityError.message });
    return json({ error: 'distribution_capacity_check_failed' }, 503);
  }
  const nowIso = new Date().toISOString();

  // Release expired leases so a crashed worker never strands a job.
  let expired = admin
    .from("campaign_activity_queue")
    .update({ status: "pending", claimed_by: null, claim_expires_at: null, last_error: "cloud_lease_expired" })
    .eq("runner", "cloud")
    .eq("status", "processing")
    .lt("claim_expires_at", nowIso);
  if (jobId) expired = expired.eq('id', jobId);
  await expired;

  let dueQuery = admin
    .from("campaign_activity_queue")
    .select("*")
    .eq("runner", "cloud")
    .eq("activity_type", "fb_group_post")
    .eq("status", "pending")
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(BATCH);
  if (jobId) dueQuery = dueQuery.eq('id', jobId);
  const { data: due, error } = await dueQuery;

  if (error) return json({ error: error.message }, 500);

  const results: any[] = [];
  const sessionCache = new Map<string, { cookies: string; user_agent: string | null; profile_id: string | null } | null>();
  // Lazily resolved once per tick; travels only to the trusted worker, never to a browser.
  let goLoginTokenValue: string | null | undefined;
  const goLogin = async () => {
    if (goLoginTokenValue === undefined) goLoginTokenValue = (await goLoginToken(admin).catch(() => ({ token: '' }))).token || null;
    return goLoginTokenValue;
  };

  async function sessionFor(ws: string) {
    if (sessionCache.has(ws)) return sessionCache.get(ws)!;
    const { data } = await admin
      .from("fb_cloud_sessions")
      .select("cookies_encrypted, user_agent, status, expires_at, remote_profile_id")
      .eq("workspace_owner_id", ws)
      .maybeSingle();
    let out: { cookies: string; user_agent: string | null; profile_id: string | null } | null = null;
    if (data?.cookies_encrypted && data.status === "active" && ENC_KEY) {
      const expired = data.expires_at ? new Date(data.expires_at).getTime() < Date.now() : false;
      if (!expired) {
        try {
          out = { cookies: await decryptSession(data.cookies_encrypted, ENC_KEY), user_agent: data.user_agent ?? null, profile_id: data.remote_profile_id ?? null };
        } catch { out = null; }
      }
    }
    sessionCache.set(ws, out);
    return out;
  }

  for (let row of due ?? []) {
    const ws = row.workspace_owner_id as string;
    if (row.last_error === 'manual_review_required' || row.payload?.manual_review_required) {
      results.push({ id: row.id, status: 'deferred', reason: 'manual_review_required' });
      continue;
    }

    if (!WORKER_URL) {
      await admin
        .from("campaign_activity_queue")
        .update({ last_error: "cloud_worker_not_configured", scheduled_for: new Date(Date.now() + 15 * 60_000).toISOString() })
        .eq("id", row.id)
        .eq("status", "pending");
      results.push({ id: row.id, status: "deferred", reason: "cloud_worker_not_configured" });
      continue;
    }

    const session = await sessionFor(ws);
    if (!session) {
      await admin
        .from("campaign_activity_queue")
        .update({
          status: "failed",
          publication_status: "failed",
          last_error: "אין חיבור פייסבוק שמור – התחברו מחדש בהגדרות הפרסום",
          processed_at: nowIso,
        })
        .eq("id", row.id)
        .eq("status", "pending");
      results.push({ id: row.id, status: "failed", reason: "missing_cloud_session" });
      continue;
    }

    const { data: ready, error: preflightError } = await admin.rpc('fb_claim_cloud_group_post', { _job: row.id });
    if (preflightError || !ready) {
      const { data: deferred } = await admin.from('campaign_activity_queue').select('last_error,scheduled_for').eq('id', row.id).maybeSingle();
      results.push({ id: row.id, status: 'deferred', reason: preflightError?.message ?? deferred?.last_error ?? 'group_not_ready', scheduled_for: deferred?.scheduled_for });
      continue;
    }
    const { data: prepared } = await admin.from('campaign_activity_queue').select('*').eq('id', row.id).eq('status', 'processing').maybeSingle();
    if (!prepared) continue;
    row = prepared;

    const payload = row.payload ?? {};
    const identities = await socialPrivacyIdentities(admin, ws, payload.listing_id ?? row.listing_id);
    try {
    const finalText = await publishedPostText(admin, ws, `group:${row.id}`, anonymousSocialText(payload.body ?? payload.text, identities));
    const jobBody = {
      job_id: row.id,
      workspace_owner_id: ws,
      group_url: payload.group_url ?? payload.groupUrl ?? row.target_ref ?? null,
      group_name: row.target_label ?? payload.group_name ?? null,
      text: finalText,
      images: Array.isArray(payload.images) ? payload.images : Array.isArray(payload.media_urls) ? payload.media_urls : [],
      first_comment: anonymousSocialText(payload.first_comment ?? payload.firstComment, identities) || null,
      session_cookies: session.cookies,
      user_agent: session.user_agent,
      page_id: payload.page_id ?? null,
      // Post inside the linked GoLogin profile (its proxy, fingerprint and live login).
      ...(session.profile_id && await goLogin() ? { gologin_profile_id: session.profile_id, gologin_token: await goLogin() } : {}),
      report_url: `${SUPABASE_URL}/functions/v1/cloud-group-poster`,
    };

      const res = await fetch(WORKER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-worker-secret": WORKER_SECRET },
        body: JSON.stringify(jobBody),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`worker_http_${res.status}`);
      results.push({ id: row.id, status: "dispatched" });
    } catch (e) {
      await admin.rpc("fb_record_post_attempt_outcome", { _job: row.id, _ok: false, _error: String((e as Error).message) });
      const attempts = row.cloud_attempts ?? 1;
      const giveUp = attempts >= MAX_ATTEMPTS;
      await admin
        .from("campaign_activity_queue")
        .update({
          status: giveUp ? "failed" : "pending",
          publication_status: giveUp ? "failed" : "pending_time_bank",
          claimed_by: null,
          claim_expires_at: null,
          scheduled_for: giveUp ? row.scheduled_for : new Date(Date.now() + 15 * 60_000).toISOString(),
          last_error: giveUp
            ? `הפרסום נכשל אחרי ${attempts} ניסיונות: ${String((e as Error).message)}`
            : `שגיאה זמנית: ${String((e as Error).message)}`,
        })
        .eq("id", row.id);
      results.push({ id: row.id, status: giveUp ? "failed" : "retry", error: String((e as Error).message) });
    }
  }

  // Execution log: one global heartbeat + one row per workspace touched.
  try {
    const byWs = new Map<string, { processed: number; dispatched: number; deferred: number; failed: number; reasons: Set<string> }>();
    for (const r of results) {
      const ws = (due ?? []).find((d: any) => d.id === r.id)?.workspace_owner_id;
      if (!ws) continue;
      const e = byWs.get(ws) ?? { processed: 0, dispatched: 0, deferred: 0, failed: 0, reasons: new Set<string>() };
      e.processed++;
      if (r.status === "dispatched") e.dispatched++;
      else if (r.status === "failed") e.failed++;
      else e.deferred++;
      if (r.reason) e.reasons.add(r.reason);
      byWs.set(ws, e);
    }
    const rows: any[] = [{ workspace_owner_id: null, processed: results.length, note: "tick" }];
    for (const [ws, e] of byWs) rows.push({
      workspace_owner_id: ws, processed: e.processed, dispatched: e.dispatched,
      deferred: e.deferred, failed: e.failed, note: [...e.reasons].join(",") || null,
    });
    await admin.from("cloud_poster_runs").insert(rows);
    await admin.from("cloud_poster_runs").delete().is("workspace_owner_id", null)
      .lt("ran_at", new Date(Date.now() - 2 * 86_400_000).toISOString());
  } catch { /* logging must never break dispatch */ }

  return json({ success: true, processed: results.length, results });
});
