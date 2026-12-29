import { siteOrigin } from '../_shared/siteOrigin.ts';
import { leadForChat } from '../_shared/personalWaSync.ts';
/**
 * Official inbox traffic remains exclusively on the official Meta lane.
 * This webhook keeps session status and, only after exact-instance HMAC
 * verification, forwards selected group monitoring and explicitly approved
 * private monitor conversations. It never falls through to general Rita,
 * creates CRM leads, or routes the scanner line into personal messaging.
 */
import { isOptOutText, phoneTail } from "../_shared/waOptOut.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { greenWebhookToken } from "../_shared/greenApi.ts";
import { safeEqual } from "../_shared/authz.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { getStateInstance } from "../_shared/greenApi.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
import { storeWaMedia } from "../_shared/personalWaMedia.ts";
import { handlePushPrefsMessage } from "../_shared/ritaPushPrefs.ts";
import { resolveGreenCreds, safeGreenBase } from "../_shared/greenApiCreds.ts";
reportDeployed("greenapi-webhook", "2026-12-29b");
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
  const { data: secondary } = ws?.green_api_token ? { data: null } : await admin.from("personal_whatsapp_accounts")
    .select("green_api_token").eq("green_api_instance_id", instanceId).limit(1).maybeSingle();
  const token = ws?.green_api_token ?? secondary?.green_api_token;
  if (!token) return { ok: true, ignored: "unknown_instance" };
  const live = await getStateInstance({ instance_id: instanceId, token: String(token) }).catch(() => null);
  if (!live) return { ok: true, ignored: "state_unavailable" };
  // Only a definite answer changes the saved status; transient or failed reads never drop a live connection.
  if (!live.ok || !["authorized", "notAuthorized", "blocked"].includes(String(live.state))) return { ok: true, ignored: "state_transient" };
  await admin
    .from(ws?.green_api_token ? "workspace_whatsapp_settings" : "personal_whatsapp_accounts")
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
        const origin = siteOrigin();
        // A group member who quotes our campaign post may get a follow-up in private, by the campaign's mode.
        const quotedId = String(payload?.messageData?.extendedTextMessageData?.stanzaId ?? payload?.messageData?.quotedMessage?.stanzaId ?? '');
        if (quotedId) await fetch(`${origin.replace(/\/$/, '')}/api/public/whatsapp-campaign-reply/callback`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
          body: JSON.stringify({ instance, sender, externalId, text, timestamp, group: chat, quotedId }),
        }).catch((error) => console.error('[greenapi-webhook] campaign_group_reply_forward_failed', String(error)));
        await fetch(`${origin.replace(/\/$/, '')}/api/public/whatsapp-monitor/callback`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
          body: JSON.stringify({ instance, sender, externalId, text, timestamp, group: chat, groupName: String(payload?.senderData?.chatName ?? '').slice(0,200) }),
        }).catch(() => null);
        return json({ ok: true, monitoring: true });
      }
      if (sender === chat && /^9725\d{8}@c\.us$/.test(sender) && text && externalId) {
        const conversationResult = await admin.from('wa_monitor_conversations').select('id,workspace_owner_id').eq('instance_id', instance).eq('sender_chat_id', sender).eq('status', 'active').maybeSingle();
        if (conversationResult.error) return json({ ok: false, error: 'conversation_read_failed' }, 500);
        const conversation = conversationResult.data;
        if (conversation) {
          let event: { id: string; status: string; attempts: number } | null = null;
          const inserted = await admin.from('personal_whatsapp_inbound_events').insert({ instance_id: instance, external_id: externalId, workspace_owner_id: conversation.workspace_owner_id, conversation_id: conversation.id, payload: { sender, text, timestamp } }).select('id,status,attempts').single();
          if (inserted.error?.code === '23505') {
            const existing = await admin.from('personal_whatsapp_inbound_events').select('id,status,attempts').eq('instance_id', instance).eq('external_id', externalId).single();
            event = existing.data;
            if (existing.error || !event) return json({ ok: false, error: 'inbound_read_failed' }, 500);
          } else if (inserted.error) {
            return json({ ok: false, error: 'inbound_persistence_failed' }, 500);
          } else event = inserted.data;
          if (!event) return json({ ok: false, error: 'inbound_persistence_failed' }, 500);
          if (event.status === 'processed') return json({ ok: true, managed: true, duplicate: true });
          await admin.from('personal_whatsapp_inbound_events').update({ attempts: event.attempts + 1, updated_at: new Date().toISOString(), processing_error: null }).eq('id', event.id);
          try {
            const origin = siteOrigin();
            const response = await fetch(`${origin.replace(/\/$/, '')}/api/public/whatsapp-monitor/callback`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
              body: JSON.stringify({ instance, sender, externalId, text, timestamp }),
            });
            const result = await response.json().catch(() => null) as { ok?: boolean } | null;
            if (!response.ok || !result?.ok) throw new Error(`managed_callback_failed_${response.status}`);
            await admin.from('personal_whatsapp_inbound_events').update({ status: 'processed', processed_at: new Date().toISOString(), updated_at: new Date().toISOString(), processing_error: null }).eq('id', event.id);
            return json({ ok: true, managed: true });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            await admin.from('personal_whatsapp_inbound_events').update({ processing_error: message, updated_at: new Date().toISOString() }).eq('id', event.id);
            return json({ ok: false, error: 'managed_callback_pending_retry' }, 500);
          }
        }
      }
      // Authorized message outside a monitored conversation: keep it in the personal log instead of dropping it. Rita never replies from here.
      const logged = await logPersonalMessage(admin, instance, type, payload);
      if (logged === 'failed') return json({ ok: false, error: 'personal_log_failed' }, 500);
      // A private "הסרה" reply marks that contact in the line owner's CRM: no more campaigns or proactive messages to it.
      if (logged === 'stored' && sender === chat && /^972\d{8,9}@c\.us$/.test(sender) && isOptOutText(text)) {
        const owner = await personalOwner(admin, instance);
        if (owner && owner !== 'failed') await markWaOptOut(admin, owner, sender).catch(e => console.error('[greenapi-webhook] opt_out_failed', String(e)));
      }
      // A private reply may follow a campaign with semi or auto follow-up: the site decides and drafts or answers.
      // A user answering the permission question after my personal follow-up ("כן", "הפסק", "הגדרות", the menu numbers).
      // Only on a Super Admin's own line, where those follow-ups are sent from; the reply goes back on the same line.
      if (logged === 'stored' && sender === chat && /^972\d{8,9}@c\.us$/.test(sender) && text) {
        const owner = await personalOwner(admin, instance);
        const { data: role } = owner && owner !== 'failed' ? await admin.from('user_roles').select('user_id').eq('user_id', owner).eq('role', 'super_admin').maybeSingle() : { data: null };
        if (role) {
          const prefs = await handlePushPrefsMessage(admin, sender.replace(/@c\.us$/, ''), 'personal', text).catch(e => { console.error('[rita-push-prefs] personal', String(e)); return null; });
          const creds = prefs ? await resolveGreenCreds(admin, owner as string) : null;
          if (prefs && creds && String(creds.instance_id) === instance) {
            await fetch(`${safeGreenBase(creds.api_url)}/waInstance${creds.instance_id}/sendMessage/${creds.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ chatId: sender, message: prefs.reply }), signal: AbortSignal.timeout(20000) }).catch(e => console.error('[rita-push-prefs] personal send', String(e)));
            return json({ ok: true, logged: true, push_prefs: true });
          }
        }
      }
      if (logged === 'stored' && sender === chat && /^972\d{8,9}@c\.us$/.test(sender) && text && externalId) {
        const origin = siteOrigin();
        await fetch(`${origin.replace(/\/$/, '')}/api/public/whatsapp-campaign-reply/callback`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
          body: JSON.stringify({ instance, sender, externalId, text, timestamp }),
        }).catch((error) => console.error('[greenapi-webhook] campaign_reply_forward_failed', String(error)));
        // A client's message that implies a tour, a call or a reminder is prepared as a task for the broker's approval.
        const owner = await personalOwner(admin, instance);
        if (owner && owner !== 'failed') {
          const job = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/task-suggest`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
            body: JSON.stringify({ owner, phone: sender.replace(/@c\.us$/, ''), text, source: 'whatsapp_personal', source_key: `green:${instance}:${externalId}` }),
          }).catch((error) => console.error('[greenapi-webhook] task_suggest_failed', String(error)));
          (globalThis as any).EdgeRuntime?.waitUntil?.(job);
        }
      }
      if (logged === 'stored') return json({ ok: true, logged: true });
      console.error('[greenapi-webhook] incoming_routing_disabled', { webhook_type: type, has_instance: Boolean(payload?.instanceData?.idInstance), has_sender: Boolean(payload?.senderData?.sender) });
    }
    if (type === 'outgoingMessageReceived' || type === 'outgoingAPIMessageReceived' || type === 'outgoingMessageStatus') {
      const instance = String(payload?.instanceData?.idInstance ?? '');
      const received = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
      if (!instance || !received || !safeEqual(received, await greenWebhookToken(instance))) return json({ ok: false }, 401);
      const logged = await logPersonalMessage(admin, instance, type, payload);
      if (logged === 'failed') return json({ ok: false, error: 'personal_log_failed' }, 500);
      // WhatsApp refused a campaign post to a group (usually only admins may post there): the job is marked
      // failed with the reason, and the repeats still waiting for that same group are cancelled.
      if (type === 'outgoingMessageStatus' && String(payload?.status ?? '').toLowerCase() === 'failed') {
        const chat = String(payload?.chatId ?? '');
        const id = String(payload?.idMessage ?? '');
        if (id && /@g\.us$/.test(chat)) {
          const reason = /forbidden/i.test(String(payload?.description ?? '')) ? 'group_admin_only' : String(payload?.description ?? 'provider_failed').slice(0, 200);
          const { data: job } = await admin.from('campaign_activity_queue').select('id,payload').eq('wa_instance_id', instance).eq('payload->>provider_message_id', id).maybeSingle();
          if (job) {
            await admin.from('campaign_activity_queue').update({ status: 'failed', last_error: reason, payload: { ...(job.payload ?? {}), provider_failed: reason } }).eq('id', job.id);
            if (reason === 'group_admin_only') await admin.from('campaign_activity_queue').update({ status: 'cancelled', last_error: reason }).eq('wa_instance_id', instance).eq('target_ref', chat).eq('status', 'pending');
          }
        }
      }
      // What the broker types from the phone ("נתראה מחר ב 10 בנכס") is prepared as a task for approval too.
      // Messages sent through the API are ours (campaigns, Rita) and are not read here.
      if (type === 'outgoingMessageReceived' && logged === 'stored') {
        const data = payload?.messageData ?? {};
        const text = String(data?.textMessageData?.textMessage ?? data?.extendedTextMessageData?.text ?? '').trim();
        const chat = String(payload?.senderData?.chatId ?? payload?.chatId ?? '');
        const owner = text && /@c\.us$/.test(chat) ? await personalOwner(admin, instance) : null;
        if (owner && owner !== 'failed') {
          const job = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/task-suggest`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
            body: JSON.stringify({ owner, phone: chat.replace(/@c\.us$/, ''), text, source: 'whatsapp_personal', from_broker: true, source_key: `green:${instance}:${String(payload?.idMessage ?? '')}` }),
          }).catch((error) => console.error('[greenapi-webhook] task_suggest_out_failed', String(error)));
          (globalThis as any).EdgeRuntime?.waitUntil?.(job);
        }
      }
      if (logged === 'stored') return json({ ok: true, logged: true });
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


// Personal (customer owned) instances only; the scanner lane and unknown instances stay untouched.
async function personalOwner(admin: any, instance: string): Promise<string | null | 'failed'> {
  const owner = await admin.from('workspace_whatsapp_settings').select('workspace_owner_id').eq('green_api_instance_id', instance).eq('connection_type', 'qr_session').maybeSingle();
  if (owner.error) return 'failed';
  if (owner.data?.workspace_owner_id) return owner.data.workspace_owner_id;
  const secondary = await admin.from('personal_whatsapp_accounts').select('workspace_owner_id').eq('green_api_instance_id', instance).eq('qr_status', 'connected').maybeSingle();
  if (secondary.error) return 'failed';
  return secondary.data?.workspace_owner_id ?? null;
}

async function logPersonalMessage(admin: any, instance: string, type: string, payload: any): Promise<'stored' | 'skipped' | 'failed'> {
  const found = await personalOwner(admin, instance);
  if (found === 'failed') return 'failed';
  const workspaceOwner = found;
  if (!workspaceOwner) return 'skipped';
  const externalId = String(payload?.idMessage ?? '');
  if (!externalId) return 'skipped';
  const direction = type === 'incomingMessageReceived' ? 'in' : type === 'outgoingMessageStatus' ? 'status' : 'out';
  const data = payload?.messageData ?? {};
  const body = String(data?.textMessageData?.textMessage ?? data?.extendedTextMessageData?.text ?? data?.fileMessageData?.caption ?? '').slice(0, 4000) || null;
  const ts = Number(payload?.timestamp);
  const row = {
    workspace_owner_id: workspaceOwner, instance_id: instance, event_type: type, direction, external_id: externalId,
    chat_id: String(payload?.senderData?.chatId ?? payload?.chatId ?? '') || null,
    sender: String(payload?.senderData?.sender ?? '') || null,
    body, delivery_status: direction === 'status' ? String(payload?.status ?? '') : '',
    provider_timestamp: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : null,
    payload: { typeMessage: data?.typeMessage ?? null, chatName: payload?.senderData?.chatName ?? null, description: payload?.description ?? null, sendByApi: payload?.sendByApi ?? null },
  };
  // A photo, video, voice note or file is copied to private storage so the client chat can show it.
  if (direction !== 'status' && data?.fileMessageData?.downloadUrl) {
    const media = await storeWaMedia(admin, workspaceOwner, externalId, data?.typeMessage, data.fileMessageData.downloadUrl, data.fileMessageData.mimeType, data.fileMessageData.fileName);
    if (media) (row.payload as Record<string, unknown>).media = media;
  }
  const lead = await leadForChat(admin, workspaceOwner, row.chat_id).catch(() => null);
  const result = await admin.from('personal_whatsapp_message_log').upsert({ ...row, lead_id: lead }, { onConflict: 'instance_id,direction,external_id,delivery_status', ignoreDuplicates: true });
  if (result.error) { console.error('[greenapi-webhook] personal_log_failed', result.error.message); return 'failed'; }
  console.log('[greenapi-webhook] personal_logged', { type, direction, status: row.delivery_status });
  return 'stored';
}

/** Sets wa_opt_out on the owner's leads with this number (last 9 digits), so campaigns and Rita skip them. */
async function markWaOptOut(admin: any, owner: string, chatId: string) {
  const tail = phoneTail(chatId);
  if (tail.length < 9) return;
  const { data, error } = await admin.from('leads').select('id,phone_number').eq('workspace_owner_id', owner).ilike('phone_number', `%${tail.slice(-4)}%`).limit(200);
  if (error) throw error;
  const ids = (data ?? []).filter((l: { phone_number: string | null }) => phoneTail(l.phone_number) === tail).map((l: { id: string }) => l.id);
  if (ids.length) await admin.from('leads').update({ wa_opt_out: true }).in('id', ids);
}
