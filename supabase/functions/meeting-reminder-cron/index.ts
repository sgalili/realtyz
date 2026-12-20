// meeting-reminder-cron
//
// Invoked by pg_cron every 5 minutes. Looks for meetings starting in 50–70 min
// that haven't received a 1h reminder yet, then dispatches WhatsApp messages
// to BOTH the agent and the lead via the existing send-whatsapp gateway.
//
// The Google Calendar event itself also has 60-minute popup + email reminders
// (configured in createCalendarEvent), so the lead/agent get both.

import { requireCaller } from "../_shared/authz.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { reportDeployed } from '../_shared/deployMark.ts';
import { brokerOtpReminder } from '../_shared/brokerLoginMessages.ts';
import { contactBlocked } from '../_shared/contactSuppression.ts';
reportDeployed('meeting-reminder-cron', '2026-12-20a');

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function fmt(d: Date, tz: string) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short',
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

async function sendWA(payload: { phone_number: string; message: string; user_id: string; lead_id?: string | null }) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/send-whatsapp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${SERVICE_KEY}`,
      apikey: SERVICE_KEY,
    },
    body: JSON.stringify({
      phone_number: payload.phone_number,
      message: payload.message,
      lead_id: payload.lead_id ?? null,
      override_user_id: payload.user_id,
      sender_type: 'reminder',
    }),
  });
  return res.ok;
}

/** An invited broker who asked for a login code and did not use it within 5 minutes: one soft WhatsApp reminder per code. */
async function otpLoginReminders(admin: any) {
  const now = Date.now();
  const { data: codes, error } = await admin.from('whatsapp_login_otps').select('id,phone_number,created_at')
    .is('consumed_at', null).gte('created_at', new Date(now - 30 * 60_000).toISOString()).lte('created_at', new Date(now - 5 * 60_000).toISOString()).limit(50);
  if (error) { console.error('otp-reminder codes', error.message); return; }
  const latest = new Map<string, { id: string; created_at: string }>();
  for (const c of codes ?? []) { const prev = latest.get(c.phone_number); if (!prev || prev.created_at < c.created_at) latest.set(c.phone_number, c); }
  for (const [phone, code] of latest) {
    try {
      const tail = phone.replace(/\D/g, '').slice(-9);
      // A later code that was used means the broker is already in.
      const { data: used } = await admin.from('whatsapp_login_otps').select('id').eq('phone_number', phone).not('consumed_at', 'is', null).gt('created_at', code.created_at).limit(1);
      if (used?.length) continue;
      const { data: contacts } = await admin.from('broker_whatsapp_contacts').select('broker_id,whatsapp_phone').in('whatsapp_phone', [`972${tail}`, `0${tail}`, `+972${tail}`]).limit(2);
      if (contacts?.length !== 1) continue;
      const brokerId = contacts[0].broker_id;
      const { data: j } = await admin.from('broker_outreach_journeys').select('first_otp_login_at,opted_out_at').eq('broker_id', brokerId).maybeSingle();
      if (!j || j.first_otp_login_at || j.opted_out_at) continue;
      if (await contactBlocked(admin, phone, { userId: brokerId, allowReply: true })) continue;
      // One reminder per code, claimed before sending so two runs never both send.
      const { data: claimed, error: claimError } = await admin.from('broker_outreach_events').upsert({ broker_id: brokerId, workspace_owner_id: brokerId, event_key: `otp-reminder:${code.id}`, kind: 'otp_reminder_sent', detail: { code_created_at: code.created_at } }, { onConflict: 'event_key', ignoreDuplicates: true }).select('id');
      if (claimError || !claimed?.length) continue;
      const { data: profile } = await admin.from('profiles').select('full_name,gender').eq('id', brokerId).maybeSingle();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-whatsapp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY }, body: JSON.stringify({ phone_number: contacts[0].whatsapp_phone, message: brokerOtpReminder(profile?.full_name, profile?.gender), force_official: true }), signal: AbortSignal.timeout(15000) });
      if (!res.ok) console.error('otp-reminder send', res.status);
    } catch (e) { console.error('otp-reminder', e instanceof Error ? e.message : e); }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const __caller = await requireCaller(req, ["service", "cron"]);
  if (__caller instanceof Response) return __caller;
  // Rita's WhatsApp welcome to new users rides on this five minute schedule.
  await fetch(`${SUPABASE_URL}/functions/v1/welcome-whatsapp`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'run' }), signal: AbortSignal.timeout(25000) }).catch(e => console.error('welcome-whatsapp run', e));
  // Rita invites a Super Admin scheduled for a chosen day and hour.
  await fetch(`${SUPABASE_URL}/functions/v1/rita-engage`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'run_due' }), signal: AbortSignal.timeout(25000) }).catch(e => console.error('rita-engage run_due', e));
  // Rita's one nudge before a user's 24 hour WhatsApp window closes, when something is still open.
  await fetch(`${SUPABASE_URL}/functions/v1/rita-window-nudge`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'run' }), signal: AbortSignal.timeout(25000) }).catch(e => console.error('rita-window-nudge run', e));
  // Every Green API instance: disconnect, block or subscription end reaches the Super Admin (the watch keeps its own 30 minute pace).
  await fetch(`${SUPABASE_URL}/functions/v1/green-instances-watch`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(25000) }).catch(e => console.error('green-instances-watch', e));
  await otpLoginReminders(createClient(SUPABASE_URL, SERVICE_KEY)).catch(e => console.error('otp-reminder', e));
  try {
    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const now = new Date();
    const lower = new Date(now.getTime() + 50 * 60_000).toISOString();
    const upper = new Date(now.getTime() + 70 * 60_000).toISOString();

    const { data: meetings, error } = await admin
      .from('meetings')
      .select('id, user_id, lead_id, title, starts_at, ends_at, timezone, location, conference_link, lead_name, lead_phone')
      .eq('status', 'scheduled')
      .is('reminder_1h_sent_at', null)
      .gte('starts_at', lower)
      .lte('starts_at', upper)
      .limit(50);
    if (error) throw error;

    let processed = 0;
    for (const m of meetings || []) {
      // Agent phone via profiles? We use kb_whitelist as a stand-in if profiles has none.
      const { data: prof } = await admin
        .from('profiles')
        .select('phone, full_name')
        .eq('id', m.user_id)
        .maybeSingle();
      const agentPhone = (prof as any)?.phone as string | undefined;
      const startStr = fmt(new Date(m.starts_at as string), (m.timezone as string) || 'Asia/Jerusalem');
      const link = m.conference_link ? `🔗 קישור: ${m.conference_link}` : null;

      const promises: Promise<boolean>[] = [];
      if (m.lead_phone) {
        promises.push(sendWA({
          phone_number: m.lead_phone as string,
          message: `Reminder: meeting in 1 hour at ${startStr}.${link}`,
          user_id: m.user_id as string,
          lead_id: m.lead_id as string | null,
        }));
      }
      if (agentPhone) {
        promises.push(sendWA({
          phone_number: agentPhone,
          message: [
            "⏰ תזכורת: הפגישה מתחילה בעוד שעה",
            `👤 איש קשר: ${m.lead_name ?? "לא שויך"}`,
            ...(m.location ? [`🏠 נכס: ${m.location}`] : []),
            `📅 אירוע: ${m.title || "פגישה"}`,
            `🕒 מועד: ${startStr}`,
            ...(link ? [link] : []),
          ].join("\n"),
          user_id: m.user_id as string,
          lead_id: m.lead_id as string | null,
        }));
      }
      await Promise.allSettled(promises);
      await admin
        .from('meetings')
        .update({ reminder_1h_sent_at: new Date().toISOString() })
        .eq('id', m.id);
      processed++;
    }

    return new Response(JSON.stringify({ processed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("[meeting-reminder-cron] fatal", e);
    return new Response(JSON.stringify({ error: e?.message || String(e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
