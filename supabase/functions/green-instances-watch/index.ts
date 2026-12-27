// Green instances watch: checks every Green API instance we run (created through the Partner API or added by hand)
// and tells each Super Admin, in the app and on WhatsApp, once when one disconnects, is blocked or its
// subscription ends (or is about to), and once more when it works again. Runs from meeting-reminder-cron
// every 30 minutes, and right away (force) when a profile photo scan hits a dead instance.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireCaller } from "../_shared/authz.ts";
import { safeGreenBase } from "../_shared/greenApiCreds.ts";
import { reportDeployed } from "../_shared/deployMark.ts";

reportDeployed("green-instances-watch", "2026-12-27a");

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const clean = (v: unknown) => String(v ?? "").trim();
const RUN_KEY = "__run__";
const RUN_EVERY_MS = 25 * 60_000;
const FORCE_EVERY_MS = 10 * 60_000;
const REMIND_EVERY_MS = 24 * 3_600_000;
const EXPIRY_WARN_MS = 3 * 86_400_000;

type Instance = { id: string; token: string; base?: string; label: string; expiresAt?: string | null; expired?: boolean };
type Check = { problem: string | null; detail: string };

const PROBLEM_TEXT: Record<string, string> = {
  expired: "המנוי הסתיים",
  expiring: "המנוי מסתיים בקרוב",
  disconnected: "הוואטסאפ התנתק וצריך לסרוק QR מחדש",
  blocked: "המספר נחסם בוואטסאפ",
  warning: "וואטסאפ הזהיר את המספר (כרטיס צהוב)",
  unauthorized: "המפתח של המופע לא תקף או שהמופע נמחק",
};

async function call(base: string, inst: Instance, method: string) {
  try {
    const res = await fetch(`${base}/waInstance${inst.id}/${method}/${inst.token}`, { signal: AbortSignal.timeout(8000) });
    return { status: res.status, body: await res.json().catch(() => null) as Record<string, unknown> | null };
  } catch { return { status: 0, body: null }; }
}

async function check(inst: Instance): Promise<Check> {
  if (inst.expired) return { problem: "expired", detail: inst.expiresAt ? `פג ב ${fmt(inst.expiresAt)}` : "" };
  const r = await call(inst.base ?? "https://api.green-api.com", inst, "getStateInstance");
  // A network hiccup is not a verdict; the next run decides.
  if (r.status === 0 || r.status >= 500) return { problem: "__skip__", detail: "" };
  if (r.status === 466) return { problem: "expired", detail: "Green החזיר שהמנוי לא בתוקף" };
  if (r.status === 401 || r.status === 403 || r.status === 404) return { problem: "unauthorized", detail: `HTTP ${r.status}` };
  const state = clean(r.body?.stateInstance);
  if (state === "notAuthorized") return { problem: "disconnected", detail: "" };
  if (state === "blocked") return { problem: "blocked", detail: "" };
  if (state === "yellowCard") return { problem: "warning", detail: "" };
  if (inst.expiresAt) {
    const left = new Date(inst.expiresAt).getTime() - Date.now();
    if (left <= 0) return { problem: "expired", detail: `פג ב ${fmt(inst.expiresAt)}` };
    if (left < EXPIRY_WARN_MS) return { problem: "expiring", detail: `מסתיים ב ${fmt(inst.expiresAt)}` };
  }
  return { problem: null, detail: state };
}

const fmt = (iso: string) => new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

/** Every instance we know of, from all the places one can be saved, once each. */
async function collect(admin: any): Promise<Instance[]> {
  const found = new Map<string, Instance>();
  const add = (i: Instance) => { if (/^\d{6,20}$/.test(i.id) && i.token.length >= 10 && !found.has(i.id)) found.set(i.id, i); else if (found.has(i.id)) Object.assign(found.get(i.id)!, { expiresAt: i.expiresAt ?? found.get(i.id)!.expiresAt, expired: i.expired ?? found.get(i.id)!.expired }); };
  const names = new Map<string, string>();
  const nameOf = async (ownerId: string | null) => {
    if (!ownerId) return "";
    if (!names.has(ownerId)) {
      const { data } = await admin.from("profiles").select("full_name, phone").eq("id", ownerId).maybeSingle();
      names.set(ownerId, clean(data?.full_name) || clean(data?.phone));
    }
    return names.get(ownerId) ?? "";
  };
  let defaultBase: string | undefined;
  try {
    const { data } = await admin.from("api_configs").select("api_key").eq("service_name", "Green API URL").limit(1);
    if (clean(data?.[0]?.api_key)) defaultBase = safeGreenBase(data[0].api_key);
  } catch { /* default host */ }

  try {
    const { data } = await admin.from("workspace_whatsapp_settings").select("workspace_owner_id, green_api_instance_id, green_api_token").not("green_api_instance_id", "is", null).not("green_api_token", "is", null);
    for (const r of data ?? []) add({ id: clean(r.green_api_instance_id), token: clean(r.green_api_token), label: `וואטסאפ אישי של ${(await nameOf(r.workspace_owner_id)) || "משתמש"}` });
  } catch { /* table shape differs */ }
  try {
    const { data } = await admin.from("personal_whatsapp_accounts").select("*");
    for (const r of data ?? []) if (r.green_api_instance_id && r.green_api_token) add({ id: clean(r.green_api_instance_id), token: clean(r.green_api_token), label: `וואטסאפ אישי של ${(await nameOf(r.workspace_owner_id)) || "משתמש"}` });
  } catch { /* optional table */ }
  try {
    const { data } = await admin.from("api_configs").select("api_key").eq("service_name", "Green API").eq("is_active", true);
    for (const r of data ?? []) {
      const [id, ...rest] = clean(r.api_key).split(":");
      add({ id: clean(id), token: rest.join(":").trim(), base: defaultBase, label: "מופע המערכת (הגדרות חיבורים)" });
    }
  } catch { /* none */ }
  try {
    const { data } = await admin.from("social_connections").select("credentials, workspace_owner_id").eq("platform", "whatsapp_green");
    for (const r of data ?? []) {
      const c = (r.credentials ?? {}) as Record<string, any>; const m = (c.manual ?? {}) as Record<string, any>;
      add({ id: clean(m.instance_id ?? c.instance_id ?? c.instanceId), token: clean(m.api_token ?? m.token ?? c.api_token ?? c.token), label: `חיבור ידני של ${(await nameOf(r.workspace_owner_id)) || "משתמש"}` });
    }
  } catch { /* none */ }
  add({ id: clean(Deno.env.get("GREEN_API_INSTANCE_ID")), token: clean(Deno.env.get("GREEN_API_TOKEN")), base: defaultBase, label: "מופע המערכת" });
  add({ id: clean(Deno.env.get("GREEN_SCANNER_INSTANCE_ID")), token: clean(Deno.env.get("GREEN_SCANNER_API_TOKEN")), base: clean(Deno.env.get("GREEN_SCANNER_API_BASE")) ? safeGreenBase(clean(Deno.env.get("GREEN_SCANNER_API_BASE"))) : defaultBase, label: "מופע סריקת המתווכים" });

  // Instances created through the Partner API: the account knows each one's expiry date, also ones no row points to.
  let partner = "";
  try { const { data } = await admin.from("platform_private_settings").select("green_partner_token").eq("id", true).maybeSingle(); partner = clean(data?.green_partner_token); } catch { /* env */ }
  partner ||= clean(Deno.env.get("GREENAPI_PARTNER_TOKEN"));
  if (partner) {
    try {
      const res = await fetch(`https://api.green-api.com/partner/getInstances/${partner}`, { signal: AbortSignal.timeout(10000) });
      const list = await res.json().catch(() => []);
      for (const r of Array.isArray(list) ? list : []) {
        if (r?.deleted) continue;
        const id = clean(r?.idInstance);
        const expiresAt = clean(r?.expirationDate) || null;
        const existing = found.get(id);
        if (existing) { existing.expiresAt = expiresAt; existing.expired = r?.isExpired === true; continue; }
        add({ id, token: clean(r?.apiTokenInstance), label: clean(r?.name) ? `מופע ${clean(r.name)}` : `מופע ${id}`, expiresAt, expired: r?.isExpired === true });
      }
    } catch { /* partner list unavailable this run */ }
  }
  return [...found.values()];
}

async function tell(admin: any, text: string, healthy: Instance[]) {
  const { data: roles } = await admin.from("user_roles").select("user_id").eq("role", "super_admin");
  const url = Deno.env.get("SUPABASE_URL")!; const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  for (const r of roles ?? []) {
    await admin.from("notifications").insert({ user_id: r.user_id, event_type: "green_instance_alert", title: "Green API", body: text, deep_link: "/super-admin?section=connections", channel: "in_app", delivered: true }).then(() => {}, () => {});
    const { data: p } = await admin.from("profiles").select("phone").eq("id", r.user_id).maybeSingle();
    const phone = clean(p?.phone).replace(/\D/g, "").replace(/^0/, "972");
    if (!phone) continue;
    const res = await fetch(`${url}/functions/v1/send-whatsapp`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ phone_number: phone, tenant_id: r.user_id, message: text, force_official: true }), signal: AbortSignal.timeout(10000) }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok && (body as any).success === true) continue;
    // The official line can refuse free text outside 24 hours; then any instance that works carries it.
    for (const inst of healthy) {
      const sent = await fetch(`${inst.base ?? "https://api.green-api.com"}/waInstance${inst.id}/sendMessage/${inst.token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: `${phone}@c.us`, message: text }), signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (sent?.ok) break;
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const caller = await requireCaller(req, ["service", "cron"]);
  if (caller instanceof Response) return caller;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const force = (await req.json().catch(() => ({})))?.force === true;

  const { data: run } = await admin.from("green_instance_health").select("checked_at").eq("instance_id", RUN_KEY).maybeSingle();
  if (run && Date.now() - new Date(run.checked_at).getTime() < (force ? FORCE_EVERY_MS : RUN_EVERY_MS)) return json({ ok: true, skipped: "recent" });
  await admin.from("green_instance_health").upsert({ instance_id: RUN_KEY, checked_at: new Date().toISOString() });

  const instances = await collect(admin);
  const { data: prevRows } = await admin.from("green_instance_health").select("*").in("instance_id", instances.map(i => i.id));
  const prev = new Map((prevRows ?? []).map((r: any) => [r.instance_id, r]));
  const results = await Promise.all(instances.map(async inst => ({ inst, res: await check(inst) })));
  const healthy = results.filter(r => r.res.problem === null).map(r => r.inst);
  const lines: string[] = []; const back: string[] = [];
  const now = new Date().toISOString();

  for (const { inst, res } of results) {
    if (res.problem === "__skip__") continue;
    const before = prev.get(inst.id) as any;
    let alerted = before?.alerted_at ?? null;
    if (res.problem) {
      const isNew = before?.problem !== res.problem;
      const remind = !isNew && (!before?.alerted_at || Date.now() - new Date(before.alerted_at).getTime() > REMIND_EVERY_MS);
      if (isNew || remind) { lines.push(`• ${inst.label} (${inst.id}): ${PROBLEM_TEXT[res.problem]}${res.detail ? `, ${res.detail}` : ""}`); alerted = now; }
    } else if (before?.problem) { back.push(`• ${inst.label} (${inst.id})`); alerted = null; }
    await admin.from("green_instance_health").upsert({ instance_id: inst.id, label: inst.label, problem: res.problem, detail: res.detail || null, expires_at: inst.expiresAt ?? null, alerted_at: alerted, checked_at: now });
  }

  if (lines.length) await tell(admin, `⚠️ בעיה במופע Green API\n${lines.join("\n")}\n\nאפשר לטפל בהגדרות החיבורים בסופר אדמין.`, healthy);
  if (back.length) await tell(admin, `✅ חזר לפעול\n${back.join("\n")}`, healthy);
  return json({ ok: true, checked: results.length, alerts: lines.length, recovered: back.length });
});
