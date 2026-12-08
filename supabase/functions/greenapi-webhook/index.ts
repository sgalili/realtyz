/**
 * Official inbox traffic remains exclusively on the official Meta lane.
 * This webhook keeps session status and, only after exact-instance HMAC
 * verification, forwards selected group monitoring and explicitly approved
 * private monitor conversations. It never falls through to general Rita,
 * creates CRM leads, or routes the scanner line into personal messaging.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { greenWebhookToken } from "../_shared/greenApi.ts";
import { safeEqual } from "../_shared/authz.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { getStateInstance } from "../_shared/greenApi.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/** Auxiliary only: session status for avatar enrichment. No chat side effects. */
async function handleStateChange(admin: any, payload: any) {
  const instanceId = String(payload?.instanceData?.idInstance ?? "");
  if (!instanceId) return { ok: true, ignored: "no_instance" };
  // The webhook body is unauthenticated: never trust its state. Re-read the live
  // state from Green API using the stored instance token instead.
  const { data: ws } = await admin.from("workspace_whatsapp_settings")
    .select("green_api_token").eq("green_api_instance_id", instanceId).limit(1).maybeSingle();
  if (!ws?.green_api_token) return { ok: true, ignored: "unknown_instance" };
  const live = await getStateInstance({ instance_id: instanceId, token: String(ws.green_api_token) }).catch(() => null);
  if (!live) return { ok: true, ignored: "state_unavailable" };
  // Only a definite answer changes the saved status; transient or failed reads never drop a live connection.
  if (!live.ok || !["authorized", "notAuthorized", "blocked"].includes(String(live.state))) return { ok: true, ignored: "state_transient" };
  await admin
    .from("workspace_whatsapp_settings")
    .update({ qr_status: live.status, last_checked_at: new Date().toISOString() })
    .eq("green_api_instance_id", instanceId)
    .then(() => {}, () => {});
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  if (req.method === "GET") {
    return json({
      ok: true,
      function: "greenapi-webhook",
      status: "session_and_approved_monitoring",
      handles: ["stateInstanceChanged", "incomingMessageReceived"],
    });
  }

  if (req.method !== "POST") return json({ ok: true, ignored: "method_not_post" });

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  let payload: any = null;
  try {
    payload = await req.json();
  } catch {
    console.error("[greenapi-webhook] invalid_payload");
    return json({ ok: true, ignored: "unparsable_body" });
  }

  const type = String(payload?.typeWebhook ?? "");
  try {
    if (type === "stateInstanceChanged") {
      // Only Green API, sending the per-instance webhook token, may trigger status refreshes.
      const instanceId = String(payload?.instanceData?.idInstance ?? "");
      const sent = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
      if (!instanceId || !sent || !safeEqual(sent, await greenWebhookToken(instanceId))) {
        return json({ ok: false, error: "unauthorized" }, 401);
      }
      const result = await handleStateChange(admin, payload);
      console.log("[greenapi-webhook] session status only", JSON.stringify(result));
      return json({ received: true, type, ...result });
    }

    // Never forward unauthenticated Green payloads into Rita or the scanner lane.
    if (type === 'incomingMessageReceived') {
      const instance = String(payload?.instanceData?.idInstance ?? '');
      const received = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
      // Only a cryptographically authenticated exact-instance private message
      // may reach an explicitly approved monitor conversation. All other
      // message traffic remains inert and never enters the general Rita lane.
      if (!instance || !received || !safeEqual(received, await greenWebhookToken(instance))) return json({ ok: false }, 401);
      const sender = String(payload?.senderData?.sender ?? '');
      const chat = String(payload?.senderData?.chatId ?? '');
      const text = String(payload?.messageData?.textMessageData?.textMessage ?? payload?.messageData?.extendedTextMessageData?.text ?? '').trim();
      const externalId = String(payload?.idMessage ?? '');
      const timestamp = Number(payload?.timestamp);
      if (!Number.isInteger(timestamp) || timestamp <= 0) return json({ ok: true, ignored: 'missing_timestamp' });
      if (/^[\d-]+@g\.us$/.test(chat) && /^9725\d{8}@c\.us$/.test(sender) && text && externalId) {
        const origin = Deno.env.get('PUBLIC_SITE_URL') || 'https://toraff.co.il';
        await fetch(`${origin.replace(/\/$/, '')}/api/public/whatsapp-monitor/callback`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
          body: JSON.stringify({ instance, sender, externalId, text, timestamp, group: chat, groupName: String(payload?.senderData?.chatName ?? '').slice(0,200) }),
        }).catch(() => null);
        return json({ ok: true, monitoring: true });
      }
      if (sender === chat && /^9725\d{8}@c\.us$/.test(sender) && text && externalId) {
        const { data: conversation } = await admin.from('wa_monitor_conversations').select('id').eq('instance_id', instance).eq('sender_chat_id', sender).eq('status', 'active').maybeSingle();
        if (conversation) {
          const origin = Deno.env.get('PUBLIC_SITE_URL') || 'https://toraff.co.il';
          await fetch(`${origin.replace(/\/$/, '')}/api/public/whatsapp-monitor/callback`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
            body: JSON.stringify({ instance, sender, externalId, text, timestamp }),
          }).catch(() => null);
          return json({ ok: true, managed: true });
        }
      }
      console.error('[greenapi-webhook] incoming_routing_disabled', { webhook_type: type, has_instance: Boolean(payload?.instanceData?.idInstance), has_sender: Boolean(payload?.senderData?.sender) });
    }
    // Any message-shaped notification is rejected by design.
    console.log(
      `[greenapi-webhook] dropped '${type}' — WhatsApp messaging is Meta Cloud API only`,
    );
    return json({
      received: true,
      type,
      ignored: "messaging_disabled_meta_cloud_api_only",
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const stack = e instanceof Error ? e.stack : undefined;
    console.error("[greenapi-webhook] handler error", message, stack ?? "");
    await logIntegrationError({
      integration: "whatsapp",
      functionName: "greenapi-webhook",
      errorMessage: `${message}${stack ? `\n${stack}` : ""}`,
      context: { webhook_type: type },
    });
    return json({ received: true, type, error: message });
  }
});
