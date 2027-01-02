// fb-session-vault
// Stores / inspects / clears the workspace owner's encrypted Facebook session
// cookies so the cloud worker can publish to groups while the laptop is off.
//
// Login takes place only in Facebook's interface inside GoLogin. No client
// password or manual session-cookie uploads are supported.
//
// The raw cookie payload is encrypted with AES-GCM (FB_SESSION_ENC_KEY) before
// it touches the database and is NEVER returned to the client.

import { reportDeployed } from "../_shared/deployMark.ts";
import { attachIsraeliProxy as attachIsraeliProxy_, diagnoseGoLogin403, ensureToraffProfile, goLoginToken, toraffProfileName } from "../_shared/gologin.ts";
import { findSavedGoLoginProfile } from "../_shared/goLoginProfileRecovery.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { encryptSession, decryptSession } from "../_shared/sessionCrypto.ts";
import { acceptsFacebookConnectionRequest } from "../_shared/facebookConnectionPrivacy.ts";
import { handleGroupFetchRequest } from "../_shared/cloudCallbacks.ts";
import { safeEqual } from "../_shared/authz.ts";
import { pullGoLoginSession } from "../_shared/goLoginSessionSync.ts";
reportDeployed('fb-session-vault', '2027-01-02d');

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ENC_KEY = Deno.env.get("FB_SESSION_ENC_KEY") ?? "";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

async function groupScanCapability(workerUrl: string): Promise<"pages" | "supported" | "unsupported" | "unavailable"> {
  try {
    const response = await fetch(new URL("/capabilities", workerUrl), { signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) return "unavailable";
    try {
      const capabilities = await response.json();
      if (capabilities?.group_page_scan === true) return "pages";
      return capabilities?.group_fetch === true ? "supported" : "unsupported";
    } catch {
      return "unsupported";
    }
  } catch {
    return "unavailable";
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const action = String(body?.action ?? "status");
  // Worker results use their own authenticated, validated HTTP boundary.
  if (action === "fetch_result") {
    const workerSecret = Deno.env.get("CLOUD_WORKER_SHARED_SECRET") ?? "";
    return handleGroupFetchRequest(admin, req, body, json, (request) => !!workerSecret && safeEqual(request.headers.get("x-worker-secret") ?? "", workerSecret));
  }
  if (!acceptsFacebookConnectionRequest(body)) {
    return json({ error: "credentials_not_accepted", message: "ההתחברות מתבצעת רק באתר פייסבוק. אין לשלוח פרטי התחברות ל-TORAFF." }, 400);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);

  const { data: userRes, error: userErr } = await admin.auth.getUser(authHeader.replace("Bearer ", ""));
  const user = userRes?.user;
  if (userErr || !user) return json({ error: "unauthorized" }, 401);

  // Cloud-first: every action is scoped to the caller's active workspace
  // (resolved and authorized server-side), so any member with workspace
  // access manages the workspace's Facebook cloud connection — not just the
  // super admin, and never a personal one.
  const scoped = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: authHeader } }, auth: { persistSession: false },
  });
  const { data: owner, error: ownerError } = await scoped.rpc("current_workspace_owner");
  if (ownerError || !owner) return json({ error: "workspace_unavailable" }, 403);
  const { data: allowed, error: accessError } = await scoped.rpc("ws_current_access", { _ws: owner });
  if (accessError || !allowed) return json({ error: "workspace_forbidden" }, 403);

  if (action === "monitor") {
    const { data: role, error: roleError } = await admin.from("user_roles")
      .select("role").eq("user_id", user.id).eq("role", "super_admin").maybeSingle();
    if (roleError) return json({ error: "role_check_failed" }, 500);
    if (!role) return json({ error: "forbidden" }, 403);

    const now = new Date();
    const dayStart = new Date(now); dayStart.setUTCHours(0, 0, 0, 0);
    const base = () => admin.from("campaign_activity_queue").select("id", { count: "exact", head: true })
      .eq("workspace_owner_id", owner).eq("runner", "cloud").eq("activity_type", "fb_group_post");
    const workerUrl = Deno.env.get("CLOUD_BROWSER_WORKER_URL") ?? "";
    const probe = async () => {
      if (!workerUrl) return false;
      try {
        const response = await fetch(new URL("/health", workerUrl), { signal: AbortSignal.timeout(8000), redirect: "error" });
        if (!response.ok) return false;
        const text = (await response.text()).trim();
        // Current deployed runner uses this exact health response, not generic HTML.
        return text === "realtyz cloud runner ok";
      } catch { return false; }
    };
    const [reachable, heartbeat, tick, pending, processing, sent, failed, overdue, expired] = await Promise.all([
      probe(),
      admin.from("cloud_poster_runs").select("ran_at").is("workspace_owner_id", null)
        .like("note", "railway_heartbeat:%").order("ran_at", { ascending: false }).limit(1).maybeSingle(),
      admin.from("cloud_poster_runs").select("ran_at").is("workspace_owner_id", null)
        .eq("note", "tick").order("ran_at", { ascending: false }).limit(1).maybeSingle(),
      base().eq("status", "pending"), base().eq("status", "processing"),
      base().eq("status", "completed").gte("completed_at", dayStart.toISOString()),
      base().eq("status", "failed").gte("processed_at", dayStart.toISOString()),
      base().eq("status", "pending").lt("scheduled_for", new Date(now.getTime() - 15 * 60_000).toISOString()),
      base().eq("status", "processing").lt("claim_expires_at", now.toISOString()),
    ]);
    if ([heartbeat, tick, pending, processing, sent, failed, overdue, expired].some((result) => result.error)) {
      return json({ error: "monitor_read_failed" }, 500);
    }
    let publicWorkerUrl: string | null = null;
    try { const url = new URL(workerUrl); if (url.protocol === "https:") publicWorkerUrl = url.origin; } catch { /* unset */ }
    return json({
      checked_at: now.toISOString(),
      worker: { url: publicWorkerUrl, configured: !!workerUrl, reachable, last_heartbeat: heartbeat.data?.ran_at ?? null },
      scheduler: { last_tick: tick.data?.ran_at ?? null },
      queue: { pending: pending.count ?? 0, processing: processing.count ?? 0, sent_today: sent.count ?? 0,
        failed_today: failed.count ?? 0, overdue: overdue.count ?? 0, expired_leases: expired.count ?? 0 },
    });
  }

  if (action === "summary") {
    const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
    const base = () => admin.from("campaign_activity_queue").select("id", { count: "exact", head: true })
      .eq("workspace_owner_id", owner).eq("runner", "cloud").eq("activity_type", "fb_group_post");
    const [sent, pending, failed, pool] = await Promise.all([
      base().eq("status", "completed").gte("completed_at", dayStart.toISOString()),
      base().in("status", ["pending", "processing"]),
      base().eq("status", "failed").gte("processed_at", dayStart.toISOString()),
      admin.from("fb_user_groups").select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", owner).eq("pool_status", "active").eq("is_blocked", false),
    ]);
    return json({ success: true, summary: {
      sent_today: sent.count ?? 0, pending: pending.count ?? 0,
      failed_today: failed.count ?? 0, active_pool: pool.count ?? 0, pool_cap: 100,
    } });
  }

  if (action === "runs") {
    const [{ data: last }, { data: mine }] = await Promise.all([
      admin.from("cloud_poster_runs").select("ran_at").order("ran_at", { ascending: false }).limit(1).maybeSingle(),
      admin.from("cloud_poster_runs").select("ran_at, processed, dispatched, deferred, failed, note")
        .eq("workspace_owner_id", owner).order("ran_at", { ascending: false }).limit(10),
    ]);
    return json({ success: true, last_tick: last?.ran_at ?? null, runs: mine ?? [] });
  }

  if (action === "remote_login") {
    const { token } = await goLoginToken(admin);
    if (!token) return json({ error: "not_configured", message: "שירות החיבור לפייסבוק עדיין לא הוגדר. פנו למנהל המערכת" }, 200);
    const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const lockName = `facebook-profile:${owner}`;
    const { data: locked, error: lockError } = await admin.rpc("acquire_scheduler_lock", { _job: lockName, _lease_seconds: 300, _worker: user.id });
    if (lockError || !locked) return json({ error: "connection_busy", message: "חלון החיבור כבר בהכנה. המתינו לסיום לפני ניסיון נוסף." });
    const { data: row, error: rowError } = await admin.from("fb_cloud_sessions")
      .select("remote_profile_id,status").eq("workspace_owner_id", owner).maybeSingle();
    let profileId = row?.remote_profile_id as string | undefined;
    const createProfile = async () => {
      const r = await fetch("https://api.gologin.com/browser/quick", {
        method: "POST", headers: h, signal: AbortSignal.timeout(12000), body: JSON.stringify({ os: "lin", name: toraffProfileName(owner) }),
      });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error(`profile_${r.status}`), { gologin: { step: "profile", body: await r.text().catch(() => "") } });
      if (r.status === 402) throw Object.assign(new Error("profile_402"), { billing: { step: "profile", body: (await r.text().catch(() => "")).slice(0, 300) } });
      if (!r.ok) throw new Error(`profile_${r.status}`);
      const id = (await r.json())?.id;
      if (!id) throw new Error("profile_missing");
      // Save identity before proxy/launch: a later provider error must not orphan it.
      const { error } = await admin.from("fb_cloud_sessions").upsert({ workspace_owner_id: owner, remote_profile_id: id, status: "connecting", cookies_encrypted: null, expires_at: null, last_verified_at: null }, { onConflict: "workspace_owner_id" });
      if (error) throw new Error("profile_save_failed");
      await attachIsraeliProxy_(token, id);
      return id as string;
    };
    const launch = (id: string) => fetch(`https://api.gologin.com/browser/${id}/web`, { method: "POST", headers: h, signal: AbortSignal.timeout(15000) });
    try {
      if (rowError) throw new Error("session_read_failed");
      if (profileId && await ensureToraffProfile(token, profileId, owner) === "missing") profileId = undefined;
      if (!profileId) profileId = await findSavedGoLoginProfile(token, toraffProfileName(owner)) ?? undefined;
      if (!profileId) profileId = await createProfile();
      else await ensureToraffProfile(token, profileId, owner);
      const { error: profileSaveError } = await admin.from("fb_cloud_sessions").upsert({
        workspace_owner_id: owner, remote_profile_id: profileId, status: row?.status === "active" && profileId === row.remote_profile_id ? "active" : "connecting",
        ...(profileId !== row?.remote_profile_id ? { cookies_encrypted: null, expires_at: null, last_verified_at: null } : {}),
      }, { onConflict: "workspace_owner_id" });
      if (profileSaveError) throw new Error("profile_save_failed");
      let w = await launch(profileId);
      // A cloud window left open (an earlier connection, a scan or a test) keeps the profile "run by another user":
      // stop that run and open it once more, so the broker is never stuck behind a window nobody sees.
      if (w.status === 403) {
        const first = await w.text().catch(() => "");
        if (first.includes("runByAnotherUser")) {
          await fetch(`https://api.gologin.com/browser/${profileId}/web`, { method: "DELETE", headers: h, signal: AbortSignal.timeout(15000) }).catch(() => null);
          await new Promise((r) => setTimeout(r, 4000));
          w = await launch(profileId);
          if (w.status === 403 && (await w.clone().text().catch(() => "")).includes("runByAnotherUser")) {
            // Still held after the stop: set the stuck profile aside under another name (kept, not deleted) and open a fresh one,
            // so the broker is never blocked. Facebook may ask to confirm the new device once.
            const stuck = profileId;
            await fetch("https://api.gologin.com/browser/name/many", { method: "PATCH", headers: h, signal: AbortSignal.timeout(10000), body: JSON.stringify([{ id: stuck, name: `${toraffProfileName(owner)}-stuck` }]) }).catch(() => null);
            await logIntegrationError({ integration: "meta", functionName: "fb-session-vault", errorCode: 403, errorMessage: "GoLogin profile stayed open elsewhere; a new profile was created in its place", context: { step: "launch", workspace_owner_id: owner, stuck_profile_id: stuck } });
            profileId = await createProfile();
            w = await launch(profileId);
          }
        } else {
          w = new Response(first, { status: w.status, headers: w.headers });
        }
      }
      if (!w.ok) {
        console.error("gologin web launch failed", w.status);
        if (w.status === 402) throw Object.assign(new Error("web_402"), { billing: { step: "launch", body: (await w.text().catch(() => "")).slice(0, 300) } });
        if (w.status === 401 || w.status === 403) {
          // Keep the provider's own words (no secrets in them), so the admin sees why the saved profile was refused.
          const body = await w.text().catch(() => "");
          const d = await diagnoseGoLogin403(token, "launch", body);
          console.error("gologin launch 403", d.status, body.slice(0, 300));
          await logIntegrationError({ integration: "meta", functionName: "fb-session-vault", errorCode: w.status, errorMessage: `GoLogin ${d.status}: ${d.message}`, context: { step: "launch", workspace_owner_id: owner, profile_id: profileId, provider_response: body.slice(0, 500) } });
          return json({ error: "remote_forbidden", reason: d.status, message: d.message }, 200);
        }
        throw new Error(`web_${w.status}`);
      }
      const url = (await w.json())?.remoteOrbitaUrl;
      if (!url || !String(url).startsWith("https://")) throw new Error("no_url");
      const { error: urlSaveError } = await admin.from("fb_cloud_sessions").upsert({
        workspace_owner_id: owner, remote_profile_id: profileId, status: row?.status === "active" && profileId === row.remote_profile_id ? "active" : "connecting",
        ...(profileId !== row?.remote_profile_id ? { cookies_encrypted: null, expires_at: null, last_verified_at: null } : {}), last_error: null,
      }, { onConflict: "workspace_owner_id" });
      if (urlSaveError) throw new Error("profile_save_failed");
      return json({ success: true, url });
    } catch (e) {
      const g = (e as any)?.gologin;
      if (g) {
        const d = await diagnoseGoLogin403(token, g.step, g.body);
        console.error("gologin profile 403", d.status);
        await logIntegrationError({ integration: "meta", functionName: "fb-session-vault", errorCode: 403, errorMessage: `GoLogin ${d.status}: ${d.message}`, context: { step: g.step, workspace_owner_id: owner } });
        return json({ error: "remote_forbidden", reason: d.status, message: d.message }, 200);
      }
      const b = (e as any)?.billing;
      if (b) {
        console.error("gologin payment required", b.step, b.body);
        await logIntegrationError({ integration: "meta", functionName: "fb-session-vault", errorCode: 402, errorMessage: `GoLogin payment required at ${b.step}: ${b.body}`, context: { step: b.step, workspace_owner_id: owner } });
        return json({ error: "remote_billing", reason: "payment_required", message: "חשבון שירות החלון המאובטח הגיע למגבלת המנוי או הפרופילים, ולכן לא ניתן לפתוח חיבור חדש כרגע. מנהל המערכת צריך לחדש או להרחיב את המנוי." }, 200);
      }
      console.error("gologin remote_login error", (e as Error).message);
      if (String((e as Error).message).startsWith("proxy_il_")) {
        await logIntegrationError({ integration: "meta", functionName: "fb-session-vault", errorMessage: `GoLogin Israeli proxy could not be attached: ${(e as Error).message}`, context: { workspace_owner_id: owner } });
        return json({ error: "remote_forbidden", reason: "proxy_il", message: "לא ניתן היה להקצות כתובת IP ישראלית לחלון החיבור. ייתכן שחבילת GoLogin אינה כוללת פרוקסי ישראלי. נסו שוב מאוחר יותר." }, 200);
      }
      const code = (e as Error).message;
      const message = code === "profile_recovery_ambiguous" ? "נמצאו כמה פרופילים שמורים לחשבון. מנהל המערכת צריך לבחור את הפרופיל הקיים לפני חיבור נוסף."
        : code.startsWith("profile_list_") || code.startsWith("profile_read_") ? "לא ניתן לבדוק את הפרופיל השמור כרגע. לא נוצר פרופיל נוסף. מנהל המערכת צריך לבדוק את הרשאות השירות והמכסה."
        : "פתיחת החיבור לפייסבוק נכשלה. החיבור והפרופיל השמורים לא נמחקו.";
      return json({ error: "remote_failed", message }, 200);
    } finally { await admin.rpc("release_scheduler_lock", { _job: lockName, _error: null }); }
  }

  const refreshLinkedSession = async (flush: boolean) => {
    const { data: row, error: readError } = await admin.from("fb_cloud_sessions")
      .select("remote_profile_id,status,last_verified_at").eq("workspace_owner_id", owner).maybeSingle();
    if (readError) return { active: false, error: "session_read_failed" };
    if (row?.status === "disconnected") return { active: false, error: "manually_disconnected" };
    if (!flush && row?.status === "active" && row.last_verified_at && Date.now() - new Date(row.last_verified_at).getTime() < 60_000) return { active: true, source: "saved" };
    if (!row?.remote_profile_id) return { active: false, error: "no_linked_profile" };
    const { token } = await goLoginToken(admin);
    if (!token || !ENC_KEY) return { active: false, error: "not_configured" };
    try {
      const result = await pullGoLoginSession({ token, profileId: row.remote_profile_id,
        workerUrl: Deno.env.get("CLOUD_BROWSER_WORKER_URL") ?? "",
        secret: Deno.env.get("CLOUD_WORKER_SHARED_SECRET") ?? "", flush });
      if (!result.active) return { active: false, error: result.error ?? "facebook_sign_in_required" };
      const cookies_encrypted = await encryptSession(JSON.stringify(result.cookies), ENC_KEY);
      // Fence account/profile handoffs; an old response cannot activate a new profile.
      const { data: saved, error } = await admin.from("fb_cloud_sessions").update({
        cookies_encrypted, status: "active", last_verified_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 25 * 86400_000).toISOString(), last_error: null,
      }).eq("workspace_owner_id", owner).eq("remote_profile_id", row.remote_profile_id).neq("status", "disconnected").select("status").maybeSingle();
      if (error || !saved) return { active: false, error: "save_failed" };
      return { active: true, source: result.source };
    } catch {
      return { active: false, error: "gologin_sync_unavailable" };
    }
  };

  if (action === "status") {
    let { data } = await admin
      .from("fb_cloud_sessions")
      .select("status, last_verified_at, expires_at, user_agent, updated_at, last_error")
      .eq("workspace_owner_id", owner)
      .maybeSingle();
    // Renew the app-side freshness horizon from the linked profile, not by logging out.
    if (data?.status === "active" && data.expires_at && new Date(data.expires_at).getTime() < Date.now() + 86400_000) {
      const renewed = await refreshLinkedSession(false);
      if (renewed.active) {
        const fresh = await admin.from("fb_cloud_sessions").select("status,last_verified_at,expires_at,user_agent,updated_at,last_error").eq("workspace_owner_id", owner).maybeSingle();
        if (!fresh.error && fresh.data) data = fresh.data;
      }
    }
    let ready = false;
    const workerUrl = Deno.env.get('CLOUD_BROWSER_WORKER_URL');
    if (workerUrl) { try { const response = await fetch(new URL('/health', workerUrl), { signal: AbortSignal.timeout(5000), redirect: 'error' }); ready = response.ok && (await response.text()).trim() === 'realtyz cloud runner ok'; } catch { /* unavailable */ } }
    return json({ success: true, session: data ?? null, worker_ready: ready });
  }

  if (action === "remote_check" || action === "sync_gologin") {
    const result = await refreshLinkedSession(action === "sync_gologin" || body?.flush === true);
    const message = result.active ? "חיבור הפייסבוק אומת ונשמר"
      : result.error === "facebook_sign_in_required" ? "לא נמצאה כניסה פעילה לפייסבוק בחלון המקושר. השלימו את ההתחברות ונסו שוב."
      : result.error === "no_linked_profile" ? "אין חיבור שמור לחשבון זה. חברו את פייסבוק תחילה."
      : "אימות החיבור לא הושלם. השלימו את הכניסה בחלון הפייסבוק ובדקו שוב.";
    return json({ success: result.active, ...result, message });
  }

  if (action === "clear") {
    const lockName = `facebook-profile:${owner}`;
    const { data: locked, error: lockError } = await admin.rpc("acquire_scheduler_lock", { _job: lockName, _lease_seconds: 300, _worker: user.id });
    if (lockError || !locked) return json({ error: "connection_busy", message: "חלון החיבור בהכנה. המתינו לסיום ואז נתקו." });
    try {
      const { error } = await admin.from("fb_cloud_sessions").update({ status: "disconnected", cookies_encrypted: null, expires_at: null, last_verified_at: null, last_error: null }).eq("workspace_owner_id", owner);
      if (error) return json({ error: "disconnect_failed", message: "ניתוק הפייסבוק לא הושלם. נסו שוב." }, 500);
      return json({ success: true, session: null });
    } finally { await admin.rpc("release_scheduler_lock", { _job: lockName, _error: null }); }
  }

  /* ── Cloud-first group discovery ─────────────────────────────────────── */

  if (action === "fetch_groups" || action === "sync_groups") {
    const syncMemberships = action === "sync_groups";
    const query = syncMemberships ? "__members__" : String(body?.query ?? "").trim().slice(0, 120);
    if (query.length < 2) return json({ error: "invalid_query", message: "יש להזין מילת חיפוש" }, 400);

    // User-initiated scans refresh the linked profile before consulting the DB flag.
    const refreshed = await refreshLinkedSession(true);
    if (!refreshed.active && refreshed.error !== "no_linked_profile") {
      return json({ error: refreshed.error, message: "לא ניתן לסנכרן את פרופיל GoLogin. השלימו כניסה לפייסבוק ולחצו על אימות וסנכרון הסשן." });
    }
    const { data: session } = await admin.from("fb_cloud_sessions")
      .select("cookies_encrypted, user_agent, status, expires_at")
      .eq("workspace_owner_id", owner).maybeSingle();
    const expired = session?.expires_at ? new Date(session.expires_at).getTime() < Date.now() : false;
    if (!session?.cookies_encrypted || session.status !== "active" || expired) {
      return json({ error: "no_cloud_session", message: "אין חיבור פייסבוק פעיל – חברו את פייסבוק תחילה" }, 200);
    }
    const workerUrl = Deno.env.get("CLOUD_BROWSER_WORKER_URL") ?? "";
    if (!workerUrl || !ENC_KEY) {
      return json({ error: "cloud_worker_not_configured", message: "שירות החיבור לפייסבוק עדיין לא הוגדר" }, 200);
    }
    const capability = await groupScanCapability(workerUrl);
    const supported = capability === "supported" || capability === "pages";
    if (!supported || (syncMemberships && capability !== "pages")) {
      return json({
        error: supported || capability === "unsupported" ? "group_fetch_unsupported" : "cloud_worker_unavailable",
        message: supported || capability === "unsupported"
          ? syncMemberships ? "גרסת דפדפן הענן אינה תומכת עדיין בסריקת כל דפי פייסבוק. יש לעדכן את שירות הענן ולנסות שוב." : "גרסת דפדפן הענן המחוברת אינה תומכת עדיין בסריקת קבוצות. יש לעדכן את שירות הענן ולנסות שוב."
          : "דפדפן הענן אינו זמין כרגע. נסו שוב בעוד מספר דקות.",
        // Expected service state, not a crash: 200 lets the UI show the message inline.
        unavailable: true,
      }, 200);
    }

    let cookies: string;
    try { cookies = await decryptSession(session.cookies_encrypted, ENC_KEY); }
    catch { return json({ error: "decrypt_failed", message: "שחזור החיבור נכשל – שמרו חיבור חדש" }, 500); }

    let pages: { page_id: string; page_name: string | null }[] = [];
    if (syncMemberships) {
      const { data: pageRows, error: pagesError } = await admin.from("messenger_page_bindings").select("page_id,page_name").eq("owner_id", owner);
      if (pagesError) return json({ error: "page_inventory_failed", message: "לא ניתן לקרוא את רשימת דפי פייסבוק" }, 500);
      const seen = new Set<string>();
      pages = (pageRows ?? []).flatMap((page) => {
        const pageId = String(page.page_id ?? "");
        if (!/^\d+$/.test(pageId) || seen.has(pageId)) return [];
        seen.add(pageId);
        return [{ page_id: pageId, page_name: page.page_name ? String(page.page_name).slice(0, 200) : null }];
      });
    }

    const { data: job, error: insertError } = await admin.from("fb_group_fetch_jobs").insert({
      workspace_owner_id: owner, requested_by: user.id, query, status: "processing", claimed_at: new Date().toISOString(), claim_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    }).select("id").single();
    if (insertError || !job) return json({ error: "enqueue_failed" }, 500);

    try {
      const res = await fetch(workerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-worker-secret": Deno.env.get("CLOUD_WORKER_SHARED_SECRET") ?? "" },
        body: JSON.stringify({
          job_type: "group_fetch", job_id: job.id, query, sync_memberships: syncMemberships,
          workspace_owner_id: owner,
          pages,
          session_cookies: cookies, user_agent: session.user_agent ?? null,
          report_url: `${SUPABASE_URL}/functions/v1/fb-session-vault`,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`worker_http_${res.status}`);
    } catch (e) {
      await admin.from("fb_group_fetch_jobs").update({
        status: "failed", error: `שגיאה זמנית: ${String((e as Error).message)}`,
      }).eq("id", job.id);
      return json({ error: "dispatch_failed", message: "סריקת הקבוצות בפייסבוק נכשלה, נסו שוב" }, 502);
    }
    return json({ success: true, job_id: job.id });
  }

  if (action === "fetch_status") {
    const jobId = String(body?.job_id ?? "");
    if (!jobId) return json({ error: "missing_job_id" }, 400);
    const { data: job } = await admin.from("fb_group_fetch_jobs")
      .select("id, status, groups, error, created_at, claim_expires_at")
      .eq("id", jobId).eq("workspace_owner_id", owner).maybeSingle();
    if (!job) return json({ error: "not_found" }, 404);
    // Expired lease: the cloud runner crashed or timed out mid-scan.
    if (job.status === "processing" && job.claim_expires_at && new Date(job.claim_expires_at).getTime() < Date.now()) {
      const timeoutError = "הסריקה בפייסבוק ארכה יותר מדי – נסו שוב";
      await admin.from("fb_group_fetch_jobs").update({
        status: "failed", error: timeoutError,
      }).eq("id", job.id).eq("status", "processing");
      job.status = "failed"; job.error = timeoutError;
    }
    return json({ success: true, job });
  }

  return json({ error: "unknown_action" }, 400);
});
