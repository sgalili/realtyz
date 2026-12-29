import { maintainPersonalWaTrials } from '../_shared/personalWaTrialRuntime.ts';
// TORAFF — Scheduled Post Dispatcher (JIT lazy-generator for recurring campaigns)
//
// Called by pg_cron every minute. Finds `campaign_logs` rows that were inserted
// as lightweight placeholders (status='scheduled', needs_regeneration=true) and
// whose `sent_at` is imminent. For each, it lazily generates the AI content
// (via generate-content) and dispatches it through meta-publish NOW. This lets
// the client insert hundreds of series slots instantly without pre-generating
// content or burning tokens up-front.
//
// Concurrency: rows are locked via `locked_at` + `locked_by` (SELECT ... FOR UPDATE
// SKIP LOCKED via a small RPC-style claim update) so parallel dispatcher runs
// never fire the same slot twice.

import { requireCaller } from "../_shared/authz.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { enforceSingleEmojis, ensureLeadingEmojiBullets, EMOJI_BULLET_LAW, RICH_TEMPLATE_CONTRACT } from "../_shared/emoji.ts";
import { reportDeployed } from '../_shared/deployMark.ts';
import { backfillWaMedia, syncPersonalWhatsApp } from '../_shared/personalWaSync.ts';
import { inviteCandidatePool, israelMoment, israelNow, spacedTimes } from '../_shared/brokerInviteSchedule.ts';
import { inMotzeiShabbatWindow } from '../_shared/motzeiShabbat.ts';
import { runStallFollowups, runStallRetro } from '../_shared/ritaStallFollowup.ts';
import { runRitaCallbacks } from '../_shared/ritaCallback.ts';
import { ensureMandatoryComment } from "../_shared/mandatoryComment.ts";

// HARD posting window: nothing is ever published before 09:00 or after 21:00.
const WINDOW_START_MIN = 9 * 60;
const WINDOW_END_MIN = 21 * 60;

/** True when a moment falls inside the allowed 09:00-21:00 window. */
function insideWindow(d: Date): boolean {
  const min = d.getHours() * 60 + d.getMinutes();
  return min >= WINDOW_START_MIN && min <= WINDOW_END_MIN;
}

/** Moves a moment to a random time inside the next allowed window. */
function moveIntoWindow(d: Date): Date {
  const out = new Date(d);
  const min = out.getHours() * 60 + out.getMinutes();
  if (min > WINDOW_END_MIN) out.setDate(out.getDate() + 1);
  const target = WINDOW_START_MIN + Math.floor(Math.random() * 90);
  out.setHours(Math.floor(target / 60), target % 60, Math.floor(Math.random() * 60), 0);
  return out;
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
reportDeployed('scheduled-post-dispatcher', '2026-12-29d');

const FIRE_WINDOW_MS = 3 * 60_000; // fire slots whose sent_at is within +/- 3 min of now
const MAX_PER_RUN = 10;             // per-run cap to protect rate limits
const LOCK_TIMEOUT_MS = 5 * 60_000; // release orphaned locks after 5 min
const READY_WINDOW = 1;              // only ONE future version of a series is ever queued
// A property in any of these states stops its whole campaign series.
const STOPPED_LISTING_STATUSES = ["hold", "sold", "rented", "disabled", "discarded"];

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const OFFICIAL_WA_NUMBER = "972537983832";
const OFFICIAL_WA_URL = `https://wa.me/${OFFICIAL_WA_NUMBER}`;

/** Every first comment must carry exactly one official WhatsApp link. */
function ensureWaLink(text: string | null | undefined): string {
  const base = String(text ?? "").trim();
  if (/wa\.me\/\d+|realtyz\.co\.il\/r\//i.test(base)) return base;
  const cta = `דברו איתי בוואטסאפ: ${OFFICIAL_WA_URL}`;
  return base ? `${base}\n\n${cta}` : cta;
}

/** Top the slot up to 10 random photos of its property. */
async function ensureMedia(admin: any, row: any): Promise<string[]> {
  const own = (Array.isArray(row.media_urls) ? row.media_urls : []).filter(
    (u: unknown) => typeof u === "string" && u.trim(),
  ) as string[];
  if (own.length >= 10 || !row.listing_id) return own.slice(0, 10);
  try {
    const { data } = await admin.rpc("listing_photo_pool", { _listing_id: row.listing_id });
    const pool = (Array.isArray(data) ? data : []).filter((u: unknown) => typeof u === "string" && u);
    const shuffled = pool.sort(() => Math.random() - 0.5);
    return Array.from(new Set([...own, ...shuffled])).slice(0, 10);
  } catch {
    return own;
  }
}

async function invokeMetaPublish(row: any, body: string): Promise<{ ok: boolean; error?: string }> {

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/meta-publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SERVICE}`,
        "x-impersonate-user": String(row.user_id ?? ""),
      },
      body: JSON.stringify({
        post: body,
        channels: [row.channel],
        campaign_name: row.campaign_name,
        media_urls: Array.isArray(row.media_urls) ? row.media_urls : [],
        workspace_owner_id: row.workspace_owner_id ?? row.user_id,
        group_ids: Array.isArray(row.group_ids) ? row.group_ids : [],
        target_profile_key: row.target_profile_key ?? null,
        target_account_ref: row.target_account_ref ?? null,
        first_comment: ensureMandatoryComment(row.first_comment),
        publish_to_page: (row?.provider_response ?? {})?.publish_to_page !== false,

        listing_id: row.listing_id ?? null,
        series_id: row.series_id ?? null,
        series_index: row.series_index ?? null,
        series_total: row.series_total ?? null,
      }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || payload?.success === false) {
      return { ok: false, error: payload?.message || payload?.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

async function regenerateBody(row: any): Promise<string> {
  const fallback = String(row.message_body ?? "").trim();
  if (!row.listing_id || !row.regen_prompt) return fallback;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/generate-content`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SERVICE}`,
        "x-impersonate-user": String(row.user_id ?? ""),
      },
      body: JSON.stringify({
        topic: "פוסט קידום נכס (וריאציה בסדרה מתוזמנת)",
        platform: row.channel,
        customInstructions: `${row.regen_prompt}\n\n${RICH_TEMPLATE_CONTRACT}\n\n${EMOJI_BULLET_LAW}`,
        selectedListingId: row.listing_id,
        listingFocusOnly: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    const next = data?.content || data?.text || data?.body;
    const clean = typeof next === "string" ? next.trim() : "";
    return ensureLeadingEmojiBullets(enforceSingleEmojis(clean || fallback));
  } catch {
    return fallback;
  }
}


/** Next occurrence date for a recurrence rule, starting from `from`. */
function nextOccurrence(from: Date, rule: any): Date | null {
  const pattern = String(rule?.pattern ?? "");
  const d = new Date(from);
  if (pattern === "daily") { d.setDate(d.getDate() + 1); return d; }
  if (pattern === "weekly") { d.setDate(d.getDate() + 7); return d; }
  if (pattern === "monthly") { d.setMonth(d.getMonth() + 1); return d; }
  if (pattern === "custom") {
    const days: number[] = Array.isArray(rule?.days) ? rule.days.map(Number) : [];
    if (days.length === 0) return null;
    for (let i = 1; i <= 14; i++) {
      const c = new Date(from);
      c.setDate(c.getDate() + i);
      if (days.includes(c.getDay())) return c;
    }
    return null;
  }
  return null;
}

/** Random minute inside the rule's daily window. */
function applyWindow(day: Date, rule: any): Date {
  const parse = (v: unknown, fallback: number) => {
    const m = String(v ?? "").match(/^(\d{1,2}):(\d{2})$/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
  };
  // Never allow a rule to push a post outside the hard 09:00-21:00 window.
  const startMin = Math.max(WINDOW_START_MIN, parse(rule?.win_start, WINDOW_START_MIN));
  const endMin = Math.min(WINDOW_END_MIN, Math.max(startMin + 30, parse(rule?.win_end, WINDOW_END_MIN)));
  const minute = startMin + Math.floor(Math.random() * Math.max(1, endMin - startMin));
  const out = new Date(day);
  out.setHours(Math.floor(minute / 60), minute % 60, Math.floor(Math.random() * 60), 0);
  return out;
}

/**
 * Creates the single next version of an endless series after a successful
 * publish. Bails out when the series already has a future slot, when there is
 * no recurrence rule, or when the property is no longer active.
 */
async function enqueueNextVersion(admin: any, row: any): Promise<void> {
  try {
    const rule = row.recurrence_rule;
    if (!rule || !row.series_id) return;

    const { count: futureCount } = await admin
      .from("campaign_logs")
      .select("id", { count: "exact", head: true })
      .eq("series_id", row.series_id)
      .eq("status", "scheduled")
      .gt("sent_at", new Date().toISOString());
    if ((futureCount ?? 0) >= READY_WINDOW) return;

    if (row.listing_id) {
      const { data: listing } = await admin
        .from("listings")
        .select("status")
        .eq("id", row.listing_id)
        .maybeSingle();
      if (listing && STOPPED_LISTING_STATUSES.includes(String(listing.status))) return;
    }

    const day = nextOccurrence(new Date(row.sent_at ?? Date.now()), rule);
    if (!day) return;
    const when = applyWindow(day, rule);
    if (when.getTime() <= Date.now()) return;

    const nextIndex = Number(row.series_index ?? 0) + 1;
    await admin.from("campaign_logs").insert({
      user_id: row.user_id,
      workspace_owner_id: row.workspace_owner_id ?? row.user_id,
      campaign_name: row.campaign_name,
      channel: row.channel,
      message_body: row.message_body,
      status: "scheduled",
      sent_at: when.toISOString(),
      source_account: "meta-placeholder",
      needs_regeneration: true,
      regen_prompt: row.regen_prompt,
      listing_id: row.listing_id ?? null,
      first_comment: ensureMandatoryComment(row.first_comment),
      media_urls: Array.isArray(row.media_urls) ? row.media_urls : [],
      group_ids: Array.isArray(row.group_ids) ? row.group_ids : [],
      target_profile_key: row.target_profile_key ?? null,
      target_account_ref: row.target_account_ref ?? null,
      provider_response: { publish_to_page: (row?.provider_response ?? {})?.publish_to_page !== false },
      series_id: row.series_id,
      series_index: nextIndex,
      series_total: nextIndex + 1,
      recurrence_rule: rule,
    });
  } catch (e) {
    console.error("[scheduled-post-dispatcher] enqueueNextVersion failed", e);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const __caller = await requireCaller(req, ["service", "cron"]);
  if (__caller instanceof Response) return __caller;

  const admin = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
  // On demand (internal callers only): fill in the files of one broker's personal WhatsApp chats now, and report.
  const __body = await req.clone().json().catch(() => null) as Record<string, unknown> | null;
  if (__body && typeof __body['wa_media_backfill'] === 'object' && __body['wa_media_backfill']) {
    const o = __body['wa_media_backfill'] as Record<string, unknown>;
    const owner = typeof o['owner'] === 'string' && /^[0-9a-f-]{36}$/.test(o['owner']) ? o['owner'] : undefined;
    const days = Math.min(7, Math.max(1, Number(o['days']) || 2));
    const result = await backfillWaMedia(admin, { owner, days, perInstance: 120, budgetMs: 120_000 });
    return new Response(JSON.stringify({ wa_media_backfill: result }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  try { await maintainPersonalWaTrials(admin, name => Deno.env.get(name)); } catch { console.error('[personal-wa-trials] maintenance temporarily unavailable'); }
  // Share the existing tick: no additional timer, and blocked reminders never enter the processor.
  const {count:brokerRecoveryDue,error:brokerRecoveryError}=await admin.from('broker_outreach_recovery_jobs').select('job_key',{count:'exact',head:true}).in('status',['pending','processing']).lte('due_at',new Date().toISOString());
  if(brokerRecoveryError)console.error('[broker-recovery-tick]',brokerRecoveryError.message);
  if(brokerRecoveryDue){
    try {
      const response=await fetch('https://toraff.co.il/api/public/broker-outreach/recovery',{method:'POST',headers:{Authorization:`Bearer ${SERVICE}`},signal:AbortSignal.timeout(50000)});
      if(!response.ok)console.error('[broker-recovery-tick]',response.status);
    }catch(error){console.error('[broker-recovery-tick]',error instanceof Error?error.message:'Recovery request failed');}
  }
  // Personal WhatsApp uses the existing tick, never a parallel timer or burst loop.
  const { count: personalWaDue } = await admin.from('campaign_activity_queue')
    .select('id', { count: 'exact', head: true }).not('wa_instance_id', 'is', null)
    .in('status', ['pending', 'processing']).lte('scheduled_for', new Date().toISOString());
  if (personalWaDue) {
    try {
      const response = await fetch('https://toraff.co.il/api/public/campaigns/personal-whatsapp-tick', {
        method: 'POST', headers: { Authorization: `Bearer ${SERVICE}` }, signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) console.error('[personal-wa-tick]', response.status);
    } catch { console.error('[personal-wa-tick] delivery review required'); }
  }
  // Matching rounds: during 09:00, 13:00 and 18:00 Israel time (each hour long), every 2 minutes, the app claims a few
  // due clients (each once per round, charged once a day), searches for them and leaves Rita's drafts for approval.
  // Reverse matching for new office properties runs once in each round; the attention report goes out at 19:00.
  {
    const ilHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false }).format(new Date()));
    const minute = new Date().getUTCMinutes();
    const call = async (mode: string) => {
      try {
        const response = await fetch(`https://toraff.co.il/api/public/buyer-search/daily${mode ? `?mode=${mode}` : ''}`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE}` }, signal: AbortSignal.timeout(110000) });
        if (!response.ok) console.error('[auto-match]', mode || 'round', response.status);
      } catch { console.error('[auto-match] tick failed', mode || 'round'); }
    };
    if ((ilHour === 9 || ilHour === 13 || ilHour === 18) && minute % 2 === 0) await call(minute === 30 ? 'reverse' : '');
    if (ilHour === 19 && minute === 5) await call('report');
  }
  // Rita follows up on conversations that stopped after her message (every 5 minutes; the claim enforces hours and spacing).
  // An agreed callback goes out on the minute it is due.
  try { await runRitaCallbacks(admin, 10); } catch { console.error('[rita-callback] tick failed'); }
  if (new Date().getUTCMinutes() % 5 === 0) { try { await runStallRetro(admin); await runStallFollowups(admin, 10); } catch { console.error('[rita-stall] tick failed'); } }
  // Reuse this existing minute tick; the follow-up becomes due after 60 seconds and is sent only once.
  const { data: followups, error: followupError } = await admin.from('import_invitation_followups')
    .select('user_id').eq('channel', 'whatsapp').in('status', ['scheduled', 'pending'])
    .lte('due_at', new Date().toISOString()).order('due_at', { ascending: true }).limit(25);
  if (followupError) console.error('[broker-followup-tick]', followupError.message);
  for (const followup of followups ?? []) {
    try {
      const response = await fetch('https://toraff.co.il/api/public/broker-outreach/followup', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE}` },
        body: JSON.stringify({ user_id: followup.user_id }), signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) console.error('[broker-followup-dispatch]', response.status);
    } catch (error) { console.error('[broker-followup-dispatch]', error instanceof Error ? error.message : 'Request failed'); }
  }
  // Quiet conversations with invited brokers: Rita writes the next step herself (every 15 minutes; the rules live in the app).
  if (new Date().getUTCMinutes() % 15 === 7) {
    try {
      const response = await fetch('https://toraff.co.il/api/public/broker-outreach/continue', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE}` }, body: '{}', signal: AbortSignal.timeout(110000) });
      if (!response.ok) console.error('[broker-continue-dispatch]', response.status);
    } catch (error) { console.error('[broker-continue-dispatch]', error instanceof Error ? error.message : 'Request failed'); }
  }
  // Undelivered invitation, re-checked in Yad2 with a new number: send the invitation again once, through the same
  // official invitation function and its checks, in the name of the Super Admin who sent the first one.
  const { data: resends, error: resendError } = await admin.rpc('claim_broker_wa_auto_resends', { _limit: 5 });
  if (resendError) console.error('[auto-resend-claim]', resendError.message);
  for (const r of (resends ?? []) as { id: string; broker_id: string; auto_actor: string | null }[]) {
    let ok = false; let err = '';
    try {
      if (!r.auto_actor) throw new Error('missing sender');
      const response = await fetch(`${SUPABASE_URL}/functions/v1/admin-broker-invitation`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE}`, apikey: SERVICE },
        body: JSON.stringify({ action: 'send', broker_id: r.broker_id, request_id: r.id, consent: true, demo: false, attachment_id: null, use_discovered_whatsapp: false, as_user: r.auto_actor, auto_sample: r.id }),
        signal: AbortSignal.timeout(40000),
      });
      const body = await response.json().catch(() => ({})) as { success?: boolean; status?: string; error?: string; reason?: string };
      ok = response.ok && body.success === true;
      if (!ok) err = String(body.error ?? body.reason ?? body.status ?? response.status).slice(0, 300);
    } catch (e) { err = e instanceof Error ? e.message.slice(0, 300) : 'failed'; }
    await admin.from('broker_wa_audit_samples').update({ auto_resend_status: ok ? 'sent' : 'failed', auto_resend_error: ok ? null : err, auto_resend_at: new Date().toISOString() }).eq('id', r.id).eq('auto_resend_status', 'sending');
  }
  // The invitation stack runs here every minute, whether or not any screen is open, until every queued item is sent.
  // Each item goes through the same official invitation functions and checks, in the name of the Super Admin who queued it.
  // Invitations go out only Sunday to Thursday, 09:00 to 10:59 Israel time; outside that window the queue simply waits.
  const ilParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', hour12: false }).formatToParts(new Date());
  const ilInviteHour = Number(ilParts.find(p => p.type === 'hour')?.value ?? 0) % 24;
  const ilInviteDay = ilParts.find(p => p.type === 'weekday')?.value ?? '';
  // The Super Admin's queue also runs on Saturday night, from one hour after Shabbat ends until midnight.
  // Every 5 minutes: the latest WhatsApp messages of every connected number are read again and tied to their clients,
  // so TORAFF stays current even when a webhook was missed and nobody pressed a scan.
  if (new Date().getUTCMinutes() % 5 === 0) {
    try { const r = await syncPersonalWhatsApp(admin, 15); if (r.added || r.linked) console.log('[wa-sync]', r); }
    catch (e) { console.error('[wa-sync]', e instanceof Error ? e.message : e); }
  }
  const inviteWindow = (['Sun', 'Mon', 'Tue', 'Wed', 'Thu'].includes(ilInviteDay) && ilInviteHour >= 9 && ilInviteHour < 11) || inMotzeiShabbatWindow(Date.now());
  // Recurring schedules (for example 100 a day between 15:00 and 18:00): once a day, the day's accounts join the line with equal gaps.
  try {
    const il = israelNow();
    const { data: schedules } = await admin.from('broker_invite_schedules' as never).select('id,channel,daily_count,start_minute,end_minute,weekdays,last_run_on,created_by').eq('active', true);
    for (const sc of (schedules ?? []) as { id: string; channel: 'whatsapp' | 'email'; daily_count: number; start_minute: number; end_minute: number; weekdays: number[]; last_run_on: string | null; created_by: string }[]) {
      if (sc.last_run_on === il.day || !sc.weekdays.includes(il.weekday) || il.minutes >= sc.end_minute - 5) continue;
      const { data: claimed } = await admin.from('broker_invite_schedules' as never).update({ last_run_on: il.day } as never).eq('id', sc.id).or(`last_run_on.is.null,last_run_on.neq.${il.day}`).select('id');
      if (!(claimed ?? []).length) continue;
      const ids = await inviteCandidatePool(admin, sc.channel, sc.daily_count);
      if (!ids?.length) continue;
      const start = new Date(Math.max(Date.now(), israelMoment(il.day, sc.start_minute).getTime()));
      const times = spacedTimes(start, israelMoment(il.day, sc.end_minute), ids.length);
      const batch_id = crypto.randomUUID();
      const { error: insertError } = await admin.from('broker_invite_queue').insert(ids.map((broker_id, i) => ({ broker_id, channel: sc.channel, batch_id, created_by: sc.created_by, send_after: times[i].toISOString() })) as never);
      if (insertError) console.error('[invite-schedule-insert]', insertError.message);
    }
  } catch (e) { console.error('[invite-schedule]', e instanceof Error ? e.message : e); }
  // Items with their own send time go out at that time, even outside the regular window.
  const { count: timedDue } = await admin.from('broker_invite_queue').select('id', { count: 'exact', head: true }).eq('status', 'queued').not('send_after' as never, 'is', null).lte('send_after' as never, new Date().toISOString());
  if (inviteWindow || (timedDue ?? 0) > 0) {
    const timedOnly = !inviteWindow;
    const { error: prepError } = await admin.rpc('prepare_broker_invite_queue' as never);
    if (prepError) console.error('[invite-queue-prepare]', prepError.message);
    const started = Date.now();
    const sendOne = async (fn: string, payload: Record<string, unknown>) => {
      const response = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE}`, apikey: SERVICE },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(40000),
      });
      return { response, body: await response.json().catch(() => ({})) as Record<string, any> };
    };
    const mark = (id: string, status: string, error: string | null) => admin.from('broker_invite_queue').update({ status, error, updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'sending');
    const { data: waItems, error: waClaimError } = await admin.rpc('claim_broker_invite_queue' as never, { _channel: 'whatsapp', _limit: 25, _timed_only: timedOnly } as never);
    if (waClaimError) console.error('[invite-queue-claim]', waClaimError.message);
    const waList = (waItems ?? []) as { id: string; broker_id: string; created_by: string }[];
    for (const [i, it] of waList.entries()) {
      // Time guard: whatever is left goes back to the line for the next minute.
      if (Date.now() - started > 100_000) { await admin.from('broker_invite_queue').update({ status: 'queued', updated_at: new Date().toISOString() }).in('id', waList.slice(i).map(x => x.id)).eq('status', 'sending'); break; }
      let status = 'failed'; let err: string | null = null;
      try {
        const { response, body } = await sendOne('admin-broker-invitation', { action: 'send', broker_id: it.broker_id, request_id: it.id, consent: true, demo: false, attachment_id: null, use_discovered_whatsapp: false, as_user: it.created_by, queue_item: it.id });
        if (response.ok && body.success === true) status = 'sent';
        else if (body.status === 'skipped' || body.status === 'duplicate') { status = body.status === 'duplicate' ? 'sent' : 'skipped'; err = String(body.error ?? body.reason ?? '').slice(0, 280) || null; }
        else err = String(body.error ?? body.reason ?? response.status).slice(0, 280);
        // Meta's pace or daily limit: back to the line and stop this minute; the next minute continues.
        if (status === 'failed' && /131048|130429|131056|rate|limit|throughput/i.test(err ?? '')) {
          await admin.from('broker_invite_queue').update({ status: 'queued', error: null, updated_at: new Date().toISOString() }).in('id', waList.slice(i).map(x => x.id)).eq('status', 'sending');
          break;
        }
      } catch (e) { err = e instanceof Error ? e.message.slice(0, 280) : 'failed'; }
      await mark(it.id, status, err);
    }
    const { data: mailItems, error: mailClaimError } = await admin.rpc('claim_broker_invite_queue' as never, { _channel: 'email', _limit: 10, _timed_only: timedOnly } as never);
    if (mailClaimError) console.error('[invite-queue-claim-email]', mailClaimError.message);
    for (const it of (mailItems ?? []) as { id: string; broker_id: string; created_by: string }[]) {
      let status = 'failed'; let err: string | null = null;
      try {
        const { body } = await sendOne('admin-broker-email-invitation', { action: 'send_batch', broker_id: it.broker_id, as_user: it.created_by, queue_item: it.id });
        const r = (body.results ?? [])[0] as { status?: string; error?: string } | undefined;
        status = r?.status === 'sent' ? 'sent' : r?.status === 'skipped' ? 'skipped' : 'failed'; err = r?.error ? String(r.error).slice(0, 280) : (body.error ? String(body.error).slice(0, 280) : null);
      } catch (e) { err = e instanceof Error ? e.message.slice(0, 280) : 'failed'; }
      await mark(it.id, status, err);
    }
  }
  // Reuse this existing minute tick; invitations never add a permanent timer.
  // Only newly queued ElevenLabs journeys qualify; historical provider IDs are not replayed.
  const { data: invitations, error: invitationError } = await admin.from('broker_outreach_journeys')
    .select('broker_id').eq('call_provider', 'elevenlabs').eq('call_status', 'pending')
    .is('call_provider_id', null).is('cancel_requested_at', null).lte('call_due_at', new Date().toISOString())
    .order('call_due_at', { ascending: true }).limit(5);
  if (invitationError) console.error('[rita-invitation-tick]', invitationError.message);
  await Promise.all((invitations ?? []).map(async invitation => {
    try {
      const response = await fetch('https://toraff.co.il/api/public/rita/broker-dispatch', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE}` },
        body: JSON.stringify({ broker_id: invitation.broker_id }), signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) console.error('[rita-invitation-dispatch]', response.status);
    } catch (error) { console.error('[rita-invitation-dispatch]', error instanceof Error ? error.message : 'Request failed'); }
  }));
  const workerId = `disp-${crypto.randomUUID().slice(0, 8)}-${Date.now()}`;
  const now = Date.now();

  // 1. Release orphaned locks (worker died mid-flight).
  await admin
    .from("campaign_logs")
    .update({ locked_at: null, locked_by: null })
    .eq("status", "scheduled")
    .lt("locked_at", new Date(now - LOCK_TIMEOUT_MS).toISOString());

  // 2. Find due placeholders.
  const dueBefore = new Date(now + FIRE_WINDOW_MS).toISOString();
  const { data: candidates, error: selErr } = await admin
    .from("campaign_logs")
    .select(
      "id, user_id, workspace_owner_id, campaign_name, channel, message_body, media_urls, group_ids, target_profile_key, target_account_ref, first_comment, listing_id, series_id, series_index, series_total, regen_prompt, sent_at, recurrence_rule, provider_response",
    )
    .eq("status", "scheduled")
    .eq("needs_regeneration", true)
    .eq("is_archived", false)
    .is("locked_at", null)
    .lte("sent_at", dueBefore)
    .order("sent_at", { ascending: true })
    .limit(MAX_PER_RUN);

  if (selErr) {
    console.error("[scheduled-post-dispatcher] select error", selErr);
    return json({ ok: false, error: selErr.message }, 500);
  }

  const results: Array<{ id: string; ok: boolean; error?: string }> = [];
  for (const row of candidates ?? []) {
    // HARD posting window: never publish before 09:00 or after 21:00. Slots
    // that drifted outside the window are pushed into the next window.
    const slotWhen = new Date(row.sent_at ?? Date.now());
    if (!insideWindow(slotWhen)) {
      const moved = moveIntoWindow(slotWhen);
      await admin
        .from("campaign_logs")
        .update({ sent_at: moved.toISOString(), locked_at: null, locked_by: null })
        .eq("id", row.id);
      results.push({ id: row.id, ok: false, error: "outside_posting_window_rescheduled" });
      continue;
    }
    // Hard stop: a property on hold / sold / rented / disabled must never post
    // again. Drop the slot (and any sibling future slot) instead of firing it.
    if (row.listing_id) {
      const { data: listing } = await admin
        .from("listings")
        .select("status")
        .eq("id", row.listing_id)
        .maybeSingle();
      if (listing && STOPPED_LISTING_STATUSES.includes(String(listing.status))) {
        await admin.rpc("cancel_future_listing_posts", { _listing_id: row.listing_id });
        results.push({ id: row.id, ok: false, error: `listing_${listing.status}` });
        continue;
      }
    }
    // Rolling-window rule: slot 0 may run immediately. Every later slot is
    // unlocked only after at least one earlier slot in the same series was
    // successfully sent. This prevents speculative AI generation for an
    // inactive series while keeping at most the next three versions eligible.
    if (row.series_id && Number(row.series_index ?? 0) > 0) {
      const { count: sentBefore } = await admin
        .from("campaign_logs")
        .select("id", { count: "exact", head: true })
        .eq("series_id", row.series_id)
        .eq("status", "sent")
        .lt("series_index", Number(row.series_index));
      if ((sentBefore ?? 0) < 1 || Number(row.series_index) > (sentBefore ?? 0) + READY_WINDOW) {
        results.push({ id: row.id, ok: false, error: "waiting_for_successful_previous_post" });
        continue;
      }
    }
    // Claim the row atomically — an UPDATE that only succeeds when the row
    // is still unlocked. Anyone else who reached this row already will fail
    // the WHERE clause and be skipped here.
    const { data: claimed, error: claimErr } = await admin
      .from("campaign_logs")
      .update({ locked_at: new Date().toISOString(), locked_by: workerId })
      .eq("id", row.id)
      .is("locked_at", null)
      .select("id")
      .maybeSingle();
    if (claimErr || !claimed) continue;

    const finalBody = await regenerateBody(row);
    // Guarantee up to 10 random property photos on every dispatched slot.
    row.media_urls = await ensureMedia(admin, row);
    const dispatch = await invokeMetaPublish(row, finalBody);


    if (dispatch.ok) {
      // meta-publish inserted its own row(s). Retire the placeholder so it
      // doesn't double-count on the calendar.
      await admin.from("campaign_logs").delete().eq("id", row.id);
      // Endless rolling repeat: now that this version went out, materialize the
      // NEXT single version. Never more than one future slot per series.
      await enqueueNextVersion(admin, row);
      results.push({ id: row.id, ok: true });
    } else {
      // Release the lock so the next run can retry, and stamp the error.
      await admin
        .from("campaign_logs")
        .update({
          locked_at: null,
          locked_by: null,
          failure_reason: dispatch.error?.slice(0, 500) ?? "dispatch_failed",
        })
        .eq("id", row.id);
      results.push({ id: row.id, ok: false, error: dispatch.error });
    }
  }

  return json({ ok: true, worker: workerId, considered: candidates?.length ?? 0, results });
});
