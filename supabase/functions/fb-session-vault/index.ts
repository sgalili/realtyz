// fb-session-vault
// Stores / inspects / clears the workspace owner's encrypted Facebook session
// cookies so the cloud worker can publish to groups while the laptop is off.
//
// Login takes place only in Facebook's interface inside GoLogin. No client
// password or manual session-cookie uploads are supported.
//
// The raw cookie payload is encrypted with AES-GCM (FB_SESSION_ENC_KEY) before
// it touches the database and is NEVER returned to the client.

import { attachIsraeliProxy as attachIsraeliProxy_, diagnoseGoLogin403, ensureToraffProfile, goLoginToken, toraffProfileName } from "../_shared/gologin.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { encryptSession, decryptSession } from "../_shared/sessionCrypto.ts";
import { acceptsFacebookConnectionRequest } from "../_shared/facebookConnectionPrivacy.ts";
import { fetchedGroupKey, mergeFetchedGroups, validJoinedGroup } from "../_shared/groupFetchResults.ts";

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
  if (!acceptsFacebookConnectionRequest(body)) {
    return json({ error: "credentials_not_accepted", message: "ההתחברות מתבצעת רק באתר פייסבוק. אין לשלוח פרטי התחברות ל-TORAFF." }, 400);
  }
  const action = String(body?.action ?? "status");

  // ── Cloud runner callback: group-fetch results (worker secret, no user JWT).
  if (action === "fetch_result") {
    const workerSecret = Deno.env.get("CLOUD_WORKER_SHARED_SECRET") ?? "";
    if (!workerSecret || req.headers.get("x-worker-secret") !== workerSecret) {
      return json({ error: "unauthorized" }, 401);
    }
    const jobId = String(body?.job_id ?? "");
    if (!jobId) return json({ error: "missing_job_id" }, 400);
    const ok = body?.status === "completed";
    const progress = body?.status === "processing";
    const { data: fetchJob } = await admin.from("fb_group_fetch_jobs").select("workspace_owner_id,query,status,groups").eq("id", jobId).maybeSingle();
    if (!fetchJob || fetchJob.status !== "processing") return json({ success: true, ignored: true });
    let savedGroups = mergeFetchedGroups(fetchJob.groups, []);
    const incomingGroups = Array.isArray(body?.groups) ? body.groups : [];

    // Membership scans report small batches while the browser continues. Only
    // successfully persisted rows join the job's partial result, so a later
    // browser/navigation failure never discards groups already available in UI.
    if ((ok || progress) && fetchJob.query === "__members__") {
      const { data: pageRows, error: pagesError } = await admin.from("messenger_page_bindings").select("page_id").eq("owner_id", fetchJob.workspace_owner_id);
      if (pagesError) return json({ error: "page_inventory_failed" }, 500);
      const allowedPageIds = new Set((pageRows ?? []).map((page) => String(page.page_id)));
      const failSave = async (message: string) => {
        const partial = mergeFetchedGroups(savedGroups, []);
        await admin.from("fb_group_fetch_jobs").update({ status: "failed", groups: partial, error: `${message}${partial.length ? `; נשמרו ${partial.length} קבוצות` : ""}`, claim_expires_at: null }).eq("id", jobId);
        return json({ error: "sync_failed" }, 500);
      };
      const alreadySaved = new Set(savedGroups.map(fetchedGroupKey));
      for (const group of incomingGroups.slice(0, 1200)) {
        const valid = validJoinedGroup(group);
        if (!valid || alreadySaved.has(fetchedGroupKey(group)) || (valid.pageId && !allowedPageIds.has(valid.pageId))) continue;
        const { id, name, groupId, pageId } = valid;
        const existingQuery = admin.from("fb_user_groups").select("id,is_blocked").eq("workspace_owner_id", fetchJob.workspace_owner_id).eq("group_id", groupId);
        const { data: existing, error: existingError } = await (pageId ? existingQuery.eq("page_id", pageId) : existingQuery.is("page_id", null)).maybeSingle();
        if (existingError) return failSave("בדיקת הקבוצות השמורות נכשלה");
        if (existing?.is_blocked) continue;
        const values = { group_name: name, group_url: `https://www.facebook.com/groups/${id}`, join_status: "joined", cloud_join_state: "joined", cloud_checked_at: new Date().toISOString() };
        const { error } = existing
          ? await admin.from("fb_user_groups").update(values).eq("id", existing.id).eq("workspace_owner_id", fetchJob.workspace_owner_id)
          : await admin.from("fb_user_groups").insert({ ...values, workspace_owner_id: fetchJob.workspace_owner_id, group_id: groupId, page_id: pageId, source: "cloud", is_selected: true });
        if (error) {
          return failSave(/group_limit_reached/.test(error.message) ? "הסריקה נעצרה במגבלת הקבוצות" : "שמירת הקבוצות נכשלה");
        }
        savedGroups = mergeFetchedGroups(savedGroups, [group]);
        alreadySaved.add(fetchedGroupKey(group));
      }
    }

    if (progress) {
      const { error: progressError } = await admin.from("fb_group_fetch_jobs").update({
        groups: savedGroups,
        error: null,
        claim_expires_at: new Date(Date.now() + 3 * 60_000).toISOString(),
      }).eq("id", jobId).eq("status", "processing");
      if (progressError) return json({ error: progressError.message }, 500);
      return json({ success: true, saved_count: savedGroups.length });
    }

    const resultGroups = ok
      ? fetchJob.query === "__members__" ? savedGroups : mergeFetchedGroups([], incomingGroups)
      : savedGroups;
    const baseError = String(body?.error ?? "סריקת הקבוצות בפייסבוק נכשלה").slice(0, 900);
    const { error: updateError } = await admin.from("fb_group_fetch_jobs").update({
      status: ok ? "completed" : "failed",
      groups: resultGroups,
      error: ok ? null : `${baseError}${!ok && resultGroups.length ? ` נשמרו ${resultGroups.length} קבוצות וניתן כבר לבחור בהן.` : ""}`.slice(0, 1000),
      claim_expires_at: null,
    }).eq("id", jobId).eq("status", "processing");
    if (updateError) return json({ error: updateError.message }, 500);
    return json({ success: true, saved_count: resultGroups.length });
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

  if (action === "status") {
    const { data } = await admin
      .from("fb_cloud_sessions")
      .select("status, last_verified_at, expires_at, user_agent, updated_at, last_error")
      .eq("workspace_owner_id", owner)
      .maybeSingle();
    let ready = false;
    const workerUrl = Deno.env.get('CLOUD_BROWSER_WORKER_URL');
    if (workerUrl) { try { const response = await fetch(new URL('/health', workerUrl), { signal: AbortSignal.timeout(5000), redirect: 'error' }); ready = response.ok && (await response.text()).trim() === 'realtyz cloud runner ok'; } catch { /* unavailable */ } }
    return json({ success: true, session: data ?? null, worker_ready: ready });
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
    const { data: row } = await admin.from("fb_cloud_sessions")
      .select("remote_profile_id").eq("workspace_owner_id", owner).maybeSingle();
    let profileId = row?.remote_profile_id as string | undefined;
    const createProfile = async () => {
      const r = await fetch("https://api.gologin.com/browser/quick", {
        method: "POST", headers: h, body: JSON.stringify({ os: "lin", name: toraffProfileName(owner) }),
      });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error(`profile_${r.status}`), { gologin: { step: "profile", body: await r.text().catch(() => "") } });
      if (r.status === 402) throw Object.assign(new Error("profile_402"), { billing: { step: "profile", body: (await r.text().catch(() => "")).slice(0, 300) } });
      if (!r.ok) throw new Error(`profile_${r.status}`);
      const id = (await r.json())?.id;
      if (!id) throw new Error("profile_missing");
      await attachIsraeliProxy(id);
      return id as string;
    };
    const attachIsraeliProxy = async (id: string) => {
      try { await attachIsraeliProxy_(token, id); }
      catch (e) { await fetch("https://api.gologin.com/browser", { method: "DELETE", headers: h, body: JSON.stringify({ profilesToDelete: [id] }) }).catch(() => {}); throw e; }
    };
    const launch = (id: string) => fetch(`https://api.gologin.com/browser/${id}/web`, { method: "POST", headers: h });
    try {
      if (!profileId) profileId = await createProfile();
      // Older profiles are renamed and moved to the Israeli proxy before launch.
      else if (await ensureToraffProfile(token, profileId, owner) === "missing") profileId = await createProfile();
      let w = await launch(profileId);
      // A stored profile may be stale (deleted / from another GoLogin account): recreate once.
      if ((w.status === 403 || w.status === 404) && row?.remote_profile_id) {
        profileId = await createProfile();
        w = await launch(profileId);
      }
      if (!w.ok) {
        console.error("gologin web launch failed", w.status);
        if (w.status === 402) throw Object.assign(new Error("web_402"), { billing: { step: "launch", body: (await w.text().catch(() => "")).slice(0, 300) } });
        if (w.status === 401 || w.status === 403) {
          const d = await diagnoseGoLogin403(token, "launch", await w.text().catch(() => ""));
          console.error("gologin launch 403", d.status);
          await logIntegrationError({ integration: "meta", functionName: "fb-session-vault", errorCode: w.status, errorMessage: `GoLogin ${d.status}: ${d.message}`, context: { step: "launch", workspace_owner_id: owner } });
          return json({ error: "remote_forbidden", reason: d.status, message: d.message }, 200);
        }
        if (false) {
          return json({
            error: "remote_forbidden",
            message: "חשבון החיבור אינו מאפשר פתיחת חיבור מרוחק (נדרש מפתח תקף ומנוי מתאים)",
          }, 200);
        }
        throw new Error(`web_${w.status}`);
      }
      const url = (await w.json())?.remoteOrbitaUrl;
      if (!url || !String(url).startsWith("https://")) throw new Error("no_url");
      await admin.from("fb_cloud_sessions").upsert({
        workspace_owner_id: owner, remote_profile_id: profileId, status: "connecting", last_error: null,
      }, { onConflict: "workspace_owner_id" });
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
      return json({ error: "remote_failed", message: `פתיחת החיבור לפייסבוק נכשלה (${(e as Error).message})` }, 200);
    }
  }

  // Poll the cloud browser profile: once Facebook login cookies exist there,
  // encrypt and activate the workspace session (no Meta OAuth involved).
  if (action === "remote_check") {
    const { token } = await goLoginToken(admin);
    if (!token || !ENC_KEY) return json({ success: true, active: false });
    const { data: row } = await admin.from("fb_cloud_sessions")
      .select("remote_profile_id,status").eq("workspace_owner_id", owner).maybeSingle();
    if (row?.status === "active") return json({ success: true, active: true });
    const profileId = row?.remote_profile_id as string | undefined;
    if (!profileId) return json({ success: true, active: false });
    const readCookies = async () => {
      const r = await fetch(`https://api.gologin.com/browser/${profileId}/cookies`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) { console.error("gologin cookies read failed", r.status); return { ok: false, status: r.status, fb: [] as any[] }; }
      const raw = await r.json().catch(() => null);
      const all = Array.isArray(raw) ? raw : Array.isArray(raw?.cookies) ? raw.cookies : [];
      const fb = all.filter((c: any) => /(^|\.)facebook\.com$/i.test(String(c?.domain ?? c?.host ?? "").replace(/^\./, "")) && ["c_user", "xs", "datr", "sb", "fr", "presence", "wd", "i_user"].includes(c?.name));
      return { ok: true, status: r.status, fb };
    };
    const loggedIn = (fb: any[]) => ["c_user", "xs"].every(n => fb.some((c: any) => c?.name === n && c?.value));
    try {
      let res = await readCookies();
      // GoLogin persists a running cloud browser's cookies only when the session
      // is stopped. On an explicit user check, stop the remote window to flush
      // the authenticated Facebook cookies (incl. after switching to a Page).
      if (!loggedIn(res.fb) && body?.flush === true) {
        const stop = await fetch(`https://api.gologin.com/browser/${profileId}/web`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
        console.log("gologin flush stop", stop?.status ?? "error");
        for (let i = 0; i < 4 && !loggedIn(res.fb); i++) {
          await new Promise(r => setTimeout(r, 2500));
          res = await readCookies();
        }
      }
      console.log("remote_check", JSON.stringify({ ok: res.ok, status: res.status, names: res.fb.map((c: any) => c?.name), flush: body?.flush === true }));
      if (!loggedIn(res.fb)) return json({ success: true, active: false, flushed: body?.flush === true });
      const fb = res.fb;
      const cookies_encrypted = await encryptSession(JSON.stringify(fb), ENC_KEY);
      const { error } = await admin.from("fb_cloud_sessions").update({
        cookies_encrypted, status: "active", last_verified_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 25 * 86400_000).toISOString(), last_error: null,
      }).eq("workspace_owner_id", owner);
      if (error) return json({ error: "save_failed", message: "שמירת החיבור נכשלה" }, 500);
      return json({ success: true, active: true });
    } catch (e) {
      console.error("remote_check failed", (e as Error)?.message);
      return json({ success: true, active: false });
    }
  }

  if (action === "clear") {
    const { error } = await admin.from("fb_cloud_sessions").delete().eq("workspace_owner_id", owner);
    if (error) return json({ error: error.message }, 500);
    return json({ success: true, session: null });
  }

  /* ── Cloud-first group discovery ─────────────────────────────────────── */

  if (action === "fetch_groups" || action === "sync_groups") {
    const syncMemberships = action === "sync_groups";
    const query = syncMemberships ? "__members__" : String(body?.query ?? "").trim().slice(0, 120);
    if (query.length < 2) return json({ error: "invalid_query", message: "יש להזין מילת חיפוש" }, 400);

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
