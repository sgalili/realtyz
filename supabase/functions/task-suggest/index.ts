// A client's message that implies a task (a tour, a call back, a reminder) becomes a suggestion for the broker's approval.
// Called only by our own webhooks with the service key. Nothing is created in the tasks table here.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeIlPhone } from "../_shared/crmActions.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
reportDeployed("task-suggest", "2026-12-25a");

const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const TYPES = new Set(["follow_up", "call", "meeting", "property_search", "status_check", "signature", "reminder"]);
/** Cheap gate before any model call: only messages that talk about time, a visit, a call or a document. */
const HINT = /מחר|מחרתיים|היום|בערב|בבוקר|בצהריים|שבוע הבא|ביום\s|יום\s?(ראשון|שני|שלישי|רביעי|חמישי|שישי)|בשעה|\d{1,2}:\d{2}|לראות|סיור|לבקר|להגיע|פגישה|ניפגש|נפגש|תתקשר|תחזור|להתקשר|תזכיר|תזכורת|לחתום|חוזה|הסכם|מסמך|לשלוח לי|אשמח לקבל|נדבר/;

Deno.serve(async (req) => {
  if ((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim() !== SERVICE_KEY) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({})) as { owner?: string; phone?: string; text?: string; source?: string; source_key?: string; lead_id?: string; from_broker?: boolean };
  const owner = String(body.owner ?? ""); const text = String(body.text ?? "").trim().slice(0, 1500);
  const sourceKey = String(body.source_key ?? ""); const source = body.source === "whatsapp_official" || body.source === "call_summary" ? body.source : "whatsapp_personal";
  const isCall = source === "call_summary";
  if (!owner || !text || !sourceKey) return json({ ok: true, skipped: "missing" });
  // A call summary is short and always about what was agreed: it goes to the model without the word gate.
  if (!isCall && !HINT.test(text)) return json({ ok: true, skipped: "no_hint" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, SERVICE_KEY);
  let lead: { id: string; full_name: string | null } | null = null;
  if (body.lead_id) {
    const { data } = await admin.from("leads").select("id, full_name, workspace_owner_id, assigned_to, user_id").eq("id", body.lead_id).maybeSingle();
    const l = data as { id: string; full_name: string | null; workspace_owner_id: string | null; assigned_to: string | null; user_id: string | null } | null;
    if (l && [l.workspace_owner_id, l.assigned_to, l.user_id].includes(owner)) lead = { id: l.id, full_name: l.full_name };
  } else {
    const phone = normalizeIlPhone(body.phone);
    if (!phone) return json({ ok: true, skipped: "no_phone" });
    const local = phone.startsWith("972") ? `0${phone.slice(3)}` : phone;
    const { data } = await admin.from("leads").select("id, full_name").eq("workspace_owner_id", owner).in("phone_number", [phone, local, `+${phone}`]).limit(1).maybeSingle();
    lead = data as typeof lead;
  }
  // Only clients already in the CRM: a stranger's message is not a task of ours.
  if (!lead) return json({ ok: true, skipped: "not_a_client" });
  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key) return json({ ok: true, skipped: "no_ai_key" });
  const now = new Date();
  const system = [
    isCall ? "את עוזרת למתווך נדל״ן. קיבלת סיכום של שיחת טלפון עם לקוח (ייתכן באנגלית)." : body.from_broker ? "את עוזרת למתווך נדל״ן. קיבלת הודעת וואטסאפ אחת שהמתווך עצמו שלח ללקוח. מטלה היא מה שהמתווך התחייב או קבע בה (סיור, שיחה, שליחת נכס או מסמך)." : "את עוזרת למתווך נדל״ן. קיבלת הודעת וואטסאפ אחת מלקוח.",
    "החזירי JSON בלבד: {\"tasks\":[{\"title\":\"...\",\"action_type\":\"...\",\"due_at\":\"ISO או null\",\"evidence\":\"ציטוט קצר\"}]}",
    "action_type אחד מאלה: meeting (סיור או פגישה), call (שיחה חוזרת), reminder (תזכורת), follow_up (מעקב), property_search (חיפוש נכס), status_check, signature (חתימה על מסמך).",
    "רק מטלה שההודעה באמת מרמזת עליה. אם אין, החזירי tasks ריק. עד 2 מטלות. כותרת קצרה בעברית, בלי מקפים, עם שם הלקוח.",
    `השעה עכשיו בישראל: ${now.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" })} (${now.toISOString()}). due_at בזמן ישראל כ ISO עם אזור זמן.`,
  ].join("\n");
  let tasks: { title?: string; action_type?: string; due_at?: string | null; evidence?: string }[] = [];
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/gemini-2.5-flash", response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: `הלקוח: ${lead.full_name ?? "לקוח"}\n${body.from_broker ? "הודעת המתווך" : "ההודעה"}: ${text}` }] }),
    });
    if (!res.ok) return json({ ok: false, error: `ai_${res.status}` });
    const raw = String((await res.json())?.choices?.[0]?.message?.content ?? "");
    tasks = (JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1))?.tasks ?? []) as typeof tasks;
  } catch (e) { return json({ ok: false, error: String(e).slice(0, 120) }); }
  const rows = tasks.slice(0, 2).filter((t) => String(t.title ?? "").trim()).map((t) => {
    const due = t.due_at && Number.isFinite(Date.parse(t.due_at)) ? new Date(t.due_at).toISOString() : null;
    return { workspace_owner_id: owner, lead_id: lead.id, source, source_key: sourceKey, action_type: TYPES.has(String(t.action_type)) ? String(t.action_type) : "follow_up",
      title: String(t.title).trim().replace(/[\u2013\u2014\u05BE]/g, " ").slice(0, 180), due_at: due, evidence: String(t.evidence ?? text).slice(0, 300) };
  });
  if (!rows.length) return json({ ok: true, suggested: 0 });
  const { error } = await admin.from("task_suggestions").upsert(rows, { onConflict: "workspace_owner_id,source_key,title", ignoreDuplicates: true });
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, suggested: rows.length });
});
