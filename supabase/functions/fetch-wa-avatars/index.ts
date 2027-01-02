import { leadWhatsAppNumber } from '../_shared/leadWhatsApp.ts';
// Read-only WhatsApp profile-photo synchronization. Messaging remains on the
// existing official/personal channels; this function never sends a message.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { requireCaller, canAccessWorkspace } from '../_shared/authz.ts';
import { z } from 'npm:zod@3';
import {
  fetchGreenAvatarDetailed,
  resolveGreenCreds,
  safeGreenBase,
  type GreenCreds,
} from "../_shared/greenApiCreds.ts";
import {
  avatarConnectionDiagnostic,
  AVATAR_SAVE_FAILED_REASON,
  INVALID_WHATSAPP_PHONE_REASON,
  normalizeWhatsAppDigits,
  type WaAvatarDiagnostic,
} from '../_shared/waAvatarDiagnostics.ts';
import { reportDeployed } from "../_shared/deployMark.ts";
import { safeFetch, readCapped } from "../_shared/safeFetch.ts";
import { avatarRequestFetch, boundedAvatarMap, withAvatarDeadline } from '../_shared/avatarRequestBudget.ts';

reportDeployed("fetch-wa-avatars", "2027-01-02a");

/** WhatsApp's photo links are signed and expire within days (the oe= parameter, a hex unix time). */
const TEMP_AVATAR_HOSTS = ['pps.whatsapp.net', 'mmg.whatsapp.net'];
function isTempAvatar(url: string | null | undefined): boolean {
  try { return !!url && TEMP_AVATAR_HOSTS.includes(new URL(url).hostname); } catch { return false; }
}
function tempAvatarExpired(url: string): boolean {
  const oe = new URL(url).searchParams.get('oe');
  const at = oe ? parseInt(oe, 16) : NaN;
  return !Number.isFinite(at) || at * 1000 < Date.now() + 60 * 60 * 1000;
}

/** Copies a photo into our own storage, so it never expires; null when the image cannot be read. */
async function storeAvatar(admin: any, ownerId: string, leadId: string, url: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const image = await safeFetch(url, { httpsOnly: true, timeoutMs: 8000, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000) });
    const contentType = image.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[contentType];
    if (!image.ok || !extension) { await image.body?.cancel(); return null; }
    const bytes = await readCapped(image, 3_000_000);
    if (!bytes.length) return null;
    const path = `lead-avatars/${ownerId}/${leadId}-${Date.now()}.${extension}`;
    const { error } = await admin.storage.from('media-library').upload(path, bytes, { contentType, upsert: false });
    if (error) return null;
    return admin.storage.from('media-library').getPublicUrl(path).data.publicUrl ?? null;
  } catch {
    return null;
  }
}

const json = (payload: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

type LeadRow = {
  id: string;
  full_name: string | null;
  phone_number: string | null;
  preferences: Record<string, unknown> | null;
  profile_picture_url?: string | null;
};

const summary = (results: WaAvatarDiagnostic[]) => ({
  scanned: results.length,
  updated: results.filter(result => result.status === 'updated').length,
  skipped: results.filter(result => result.status === 'invalid_phone').length,
  failed: results.filter(result => !['updated', 'invalid_phone'].includes(result.status)).length,
  errors: results.filter(result => !['updated', 'invalid_phone'].includes(result.status)),
  reasons: [...new Set(results.map(result => result.reason))],
  results,
});

const unsupported = (reason: string, results: WaAvatarDiagnostic[] = []) =>
  json({
    success: true,
    supported: false,
    provider: "green-api",
    ...summary(results),
    reason,
  });

/** Return a precise connection state without exposing instance IDs or tokens. */
async function authorizedCreds(admin: any, ownerId: string, fetcher: typeof fetch = fetch): Promise<{ creds: GreenCreds | null; reason: 'credentials_missing' | 'unauthorized' | 'rate_limited' }> {
  let found = false;
  const seen = new Set<string>();
  // Scanner credentials stay separate and are never used for avatar lookups.
  const candidates = [await resolveGreenCreds(admin, ownerId), await resolveGreenCreds(admin, null)];
  for (const creds of candidates) {
    if (!creds) continue;
    if (seen.has(creds.instance_id)) continue;
    seen.add(creds.instance_id);
    found = true;
    try {
      const res = await fetcher(`${safeGreenBase(creds.api_url)}/waInstance${creds.instance_id}/getStateInstance/${creds.token}`, { signal: AbortSignal.timeout(8000) });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || data?.stateInstance !== 'authorized') console.warn('[fetch-wa-avatars] getStateInstance', { source: creds.source, http: res.status, state: data?.stateInstance ?? null });
      if (res.status === 429) return { creds: null, reason: 'rate_limited' };
      if (res.ok && data?.stateInstance === 'authorized') return { creds, reason: 'unauthorized' };
    } catch { /* try the platform fallback */ }
  }
  return { creds: null, reason: found ? 'unauthorized' : 'credentials_missing' };
}

function baseResult(row: LeadRow): Omit<WaAvatarDiagnostic, 'status' | 'reason'> {
  const rawPhone = leadWhatsAppNumber(row) || null;
  return {
    lead_id: row.id,
    full_name: row.full_name,
    phone: rawPhone,
    normalized_phone: normalizeWhatsAppDigits(rawPhone),
    checked_at: new Date().toISOString(),
  };
}

/** The workspace fence is applied by the caller query and repeated explicitly here. */
async function persistForOwner(admin: any, ownerId: string, row: LeadRow, result: WaAvatarDiagnostic, photoUrl?: string) {
  const preferences = {
    ...(row.preferences ?? {}),
    whatsapp_avatar: {
      status: result.status,
      reason: result.reason,
      normalized_phone: result.normalized_phone,
      checked_at: result.checked_at,
    },
  };
  const update: Record<string, unknown> = { preferences };
  if (photoUrl) update.profile_picture_url = photoUrl;
  return (await admin
    .from('leads')
    .update(update)
    .eq('id', row.id)
    .eq('workspace_owner_id', ownerId)
    .eq('phone_number', row.phone_number)).error;
}

async function syncLead(admin: any, ownerId: string, creds: GreenCreds, row: LeadRow, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<WaAvatarDiagnostic> {
  const base = baseResult(row);
  if (!base.normalized_phone) {
    const result: WaAvatarDiagnostic = { ...base, status: 'invalid_phone', reason: INVALID_WHATSAPP_PHONE_REASON };
    await persistForOwner(admin, ownerId, row, result);
    return result;
  }
  const lookup = await fetchGreenAvatarDetailed(creds, `${base.normalized_phone}@c.us`, fetcher);
  let result: WaAvatarDiagnostic = { ...base, status: lookup.status, reason: lookup.reason };
  // Our own copy of the photo; WhatsApp's link only as a stopgap when the copy fails (the sweep retries it).
  const stored = lookup.url ? await storeAvatar(admin, ownerId, row.id, lookup.url, signal) : null;
  const saveError = await persistForOwner(admin, ownerId, row, result, stored ?? lookup.url ?? undefined);
  if (saveError) {
    result = { ...base, status: 'save_failed', reason: AVATAR_SAVE_FAILED_REASON };
    await persistForOwner(admin, ownerId, row, result);
  }
  return result;
}

async function syncWithoutConnection(admin: any, ownerId: string, rows: LeadRow[], connectionReason: 'credentials_missing' | 'unauthorized') {
  const connection = avatarConnectionDiagnostic(connectionReason);
  const results: WaAvatarDiagnostic[] = [];
  for (const row of rows) {
    const base = baseResult(row);
    const result: WaAvatarDiagnostic = base.normalized_phone
      ? { ...base, ...connection }
      : { ...base, status: 'invalid_phone', reason: INVALID_WHATSAPP_PHONE_REASON };
    await persistForOwner(admin, ownerId, row, result);
    results.push(result);
  }
  return results;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Durable background sweep retained for the existing CRM avatar action. */
async function runJob(admin: any, creds: GreenCreds, jobId: string, force: boolean, ownerId: string) {
  const PAGE = 500;
  const MAX_CONTACTS = 10_000;
  let scanned = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const patch = (extra: Record<string, unknown> = {}) =>
    admin.from('wa_avatar_sync_jobs').update({ scanned, updated, skipped, failed, ...extra }).eq('id', jobId).then(() => {}, () => {});

  try {
    await admin.from('wa_avatar_sync_jobs').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', jobId);
    const candidates: LeadRow[] = [];
    for (let offset = 0; offset < MAX_CONTACTS; offset += PAGE) {
      let query = admin.from('leads').select('id, full_name, phone_number, preferences, profile_picture_url')
        .eq('workspace_owner_id', ownerId).not('phone_number', 'is', null)
        .order('created_at', { ascending: false }).range(offset, offset + PAGE - 1);
      if (!force) query = query.or(`profile_picture_url.is.null,${TEMP_AVATAR_HOSTS.map(h => `profile_picture_url.like.https://${h}/*`).join(',')}`);
      const { data: rows, error } = await query;
      if (error) throw new Error(error.message);
      const batch = (rows ?? []) as LeadRow[];
      candidates.push(...batch);
      if (batch.length < PAGE) break;
    }
    await patch({ total: candidates.length });
    for (const row of candidates) {
      const result = await syncLead(admin, ownerId, creds, row);
      scanned++;
      if (result.status === 'updated') updated++;
      else if (result.status === 'invalid_phone') skipped++;
      else failed++;
      await sleep(250);
      if (scanned % 10 === 0) await patch();
    }
    await patch({ status: 'done', finished_at: new Date().toISOString() });
  } catch (error) {
    await patch({ status: 'failed', last_error: error instanceof Error ? error.message : String(error), finished_at: new Date().toISOString() });
  }
}

async function handleRequest(req: Request, signal: AbortSignal) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const fetcher = avatarRequestFetch(signal);
  const stopAt = Date.now() + 18000;
  const caller = await requireCaller(req, ['user', 'service', 'cron'], fetcher);
  if (caller instanceof Response) return caller;
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  try {
    const parsed = z.object({ lead_ids: z.array(z.string().uuid()).max(200).optional(), owner_id: z.string().uuid().nullable().optional(), limit: z.number().int().min(1).max(10000).optional(), force: z.boolean().optional(), all: z.boolean().optional(), action: z.enum(['status', 'refresh_stale']).optional() }).strict().safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'invalid_avatar_request' }, 400);
    const body = parsed.data;
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return json({ error: 'backend_unavailable', reason: 'שירות שמירת התמונות אינו זמין.' }, 503);
    const admin = createClient(url, key, { global: { fetch: fetcher } });

    // Scheduled sweep: every client photo still on a temporary WhatsApp link is copied to our storage
    // (or fetched again when the link already expired). Read-only towards WhatsApp, never sends a message.
    if (body.action === 'refresh_stale') {
      if (caller.kind !== 'cron' && caller.kind !== 'service') return json({ error: 'forbidden' }, 403);
      const { data: stale } = await admin.from('leads').select('id, full_name, phone_number, preferences, profile_picture_url, workspace_owner_id')
        .or(TEMP_AVATAR_HOSTS.map(h => `profile_picture_url.like.https://${h}/*`).join(','))
        .not('workspace_owner_id', 'is', null).limit(Math.min(Number(body.limit) || 60, 200));
      const byOwner = new Map<string, (LeadRow & { workspace_owner_id: string })[]>();
      for (const row of (stale ?? []) as (LeadRow & { workspace_owner_id: string })[]) byOwner.set(row.workspace_owner_id, [...(byOwner.get(row.workspace_owner_id) ?? []), row]);
      let copied = 0, refetched = 0, cleared = 0;
      for (const [owner, rows] of byOwner) {
        if (Date.now() >= stopAt || signal.aborted) break;
        let creds: GreenCreds | null | undefined;
        for (const row of rows) {
          if (Date.now() >= stopAt || signal.aborted) break;
          const url = row.profile_picture_url!;
          const stored = tempAvatarExpired(url) ? null : await storeAvatar(admin, owner, row.id, url, signal);
          if (stored) {
            await admin.from('leads').update({ profile_picture_url: stored }).eq('id', row.id).eq('workspace_owner_id', owner).eq('profile_picture_url', url);
            copied++;
            continue;
          }
          if (creds === undefined) {
            const connection = await authorizedCreds(admin, owner, fetcher);
            if (connection.reason === 'rate_limited' && !connection.creds) break;
            creds = connection.creds;
          }
          if (creds) {
            const result = await syncLead(admin, owner, creds, row, fetcher, signal);
            if (result.status === 'rate_limited') break;
            if (result.status === 'updated') { refetched++; continue; }
          }
          // An expired link only shows a broken image: the initials show until a photo is found again.
          if (tempAvatarExpired(url)) {
            await admin.from('leads').update({ profile_picture_url: null }).eq('id', row.id).eq('workspace_owner_id', owner).eq('profile_picture_url', url);
            cleared++;
          }
          await sleep(250);
        }
      }
      return json({ success: true, scanned: (stale ?? []).length, copied, refetched, cleared });
    }

    let userId: string | null = null;
    const authHeader = req.headers.get('authorization') ?? '';
    const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (token) {
      const { data } = await admin.auth.getUser(token).catch(() => ({ data: { user: null } } as any));
      userId = (data as any)?.user?.id ?? null;
    }
    let ownerId: string | null = body.owner_id ?? null;
    if (!ownerId && userId) {
      const { data: prof } = await admin.from('profiles').select('active_workspace_owner_id, workspace_owner_id').eq('id', userId).maybeSingle();
      ownerId = (prof as any)?.active_workspace_owner_id ?? (prof as any)?.workspace_owner_id ?? userId;
    }
    if (!ownerId) return json({ error: 'workspace_required' }, 403);
    if (caller.kind === 'user' && !await canAccessWorkspace(caller.userId, ownerId, admin)) return json({ error: 'forbidden' }, 403);

    if (body.action === 'status') {
      const { data } = await admin.from('wa_avatar_sync_jobs').select('*').eq('workspace_owner_id', ownerId).order('created_at', { ascending: false }).limit(1);
      return json({ success: true, job: (data ?? [])[0] ?? null });
    }

    const force = body.force === true;
    if (body.all === true) {
      const { creds, reason } = await authorizedCreds(admin, ownerId, fetcher);
      if (!creds && reason === 'rate_limited') return unsupported('טעינת התמונות מוגבלת זמנית. ניתן לנסות שוב מאוחר יותר.');
      if (!creds) return unsupported(avatarConnectionDiagnostic(reason).reason);
      const { data: live } = await admin.from('wa_avatar_sync_jobs').select('*').eq('workspace_owner_id', ownerId).in('status', ['queued', 'running']).order('created_at', { ascending: false }).limit(1);
      const running = (live ?? [])[0] as any;
      if (running) return json({ success: true, supported: true, job: running, reused: true });
      let totalQuery = admin.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', ownerId).not('phone_number', 'is', null);
      if (!force) totalQuery = totalQuery.or(`profile_picture_url.is.null,${TEMP_AVATAR_HOSTS.map(h => `profile_picture_url.like.https://${h}/*`).join(',')}`);
      const { count } = await totalQuery;
      const { data: job, error: jobErr } = await admin.from('wa_avatar_sync_jobs').insert({ workspace_owner_id: ownerId, started_by: userId, status: 'queued', force_refresh: force, total: count ?? 0 }).select('*').maybeSingle();
      if (jobErr || !job) return json({ success: false, error: 'avatar_job_create_failed', reason: 'לא ניתן להתחיל סנכרון תמונות כעת.' }, 500);
      // Background work must not inherit the finished HTTP request's cancellation.
      const task = runJob(createClient(url, key), creds, (job as any).id, force, ownerId);
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(task);
      else task.catch(() => {});
      return json({ success: true, supported: true, job, queued: true });
    }

    const leadIds = Array.isArray(body.lead_ids) ? body.lead_ids : undefined;
    if (leadIds && !leadIds.length) return json({ success: true, supported: true, ...summary([]) });
    const limit = Math.min(Number(body.limit) || 50, 200);
    let query = admin.from('leads').select('id, full_name, phone_number, preferences, profile_picture_url')
      .eq('workspace_owner_id', ownerId).not('phone_number', 'is', null).limit(limit);
    if (leadIds) query = query.in('id', leadIds);
    if (!force) query = query.or(`profile_picture_url.is.null,${TEMP_AVATAR_HOSTS.map(h => `profile_picture_url.like.https://${h}/*`).join(',')}`);
    const { data, error } = await query;
    if (error) return json({ success: false, error: 'contacts_load_failed', reason: 'לא ניתן לטעון את רשימת אנשי הקשר לצורך סנכרון התמונות.' }, 500);
    const rows = (data ?? []) as LeadRow[];

    const { creds, reason: connectionReason } = await authorizedCreds(admin, ownerId, fetcher);
    if (!creds) {
      if (connectionReason === 'rate_limited') return unsupported('טעינת התמונות מוגבלת זמנית. ניתן לנסות שוב מאוחר יותר.');
      const results = await syncWithoutConnection(admin, ownerId, rows, connectionReason);
      return unsupported(avatarConnectionDiagnostic(connectionReason).reason, results);
    }

    const completed = await boundedAvatarMap(rows,
      row => syncLead(admin, ownerId!, creds, row, fetcher, signal),
      result => Date.now() >= stopAt || signal.aborted || result?.status === 'rate_limited');
    const results = rows.map((row, index): WaAvatarDiagnostic => completed[index] ?? {
      ...baseResult(row), status: 'network_error', reason: 'טעינת התמונה לא הושלמה. ניתן לנסות שוב מאוחר יותר.',
    });
    return json({ success: true, supported: true, partial: completed.filter(Boolean).length < rows.length, provider: 'green-api', credential_source: creds.source, ...summary(results) });
  } catch (error) {
    if (signal.aborted) return avatarTimeout();
    console.error('fetch-wa-avatars failed', error);
    return json({ success: false, error: 'avatar_sync_failed', reason: 'סנכרון התמונות נכשל לפני קבלת תוצאות מלאות. ניתן לנסות שוב.' }, 500);
  }
}

const avatarTimeout = () => json({ success: true, supported: false, partial: true, code: 'avatar_sync_timeout', reason: 'טעינת התמונות ארכה יותר מהצפוי. התמונות הקיימות נשמרו. ניתן לנסות שוב מאוחר יותר.', ...summary([]) });

Deno.serve(req => withAvatarDeadline(signal =>
    handleRequest(req, signal).catch(() => {
      console.warn('[fetch-wa-avatars] request failed', { timed_out: signal.aborted });
      return avatarTimeout();
    }), avatarTimeout));
