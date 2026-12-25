/**
 * meta-wa-webhook
 * ───────────────
 * Meta Cloud API webhook receiver dedicated to ACCOUNT / PHONE-NUMBER status
 * events (the inbound-message pipeline stays on `whatsapp-webhook`).
 *
 *   GET  → hub.challenge verification (token = MESSENGER_VERIFY_TOKEN)
 *   POST → handles field events:
 *            account_update, phone_number_name_update,
 *            phone_number_quality_update, account_review_update,
 *            business_capability_update
 *
 * Every event patches the matching `wa_providers` (WBA) row so the UI reflects
 * authorization immediately, and roadblocks are written to integration_error_logs.
 */
import { fetchWaMedia, markWhatsAppRead, nextDeliveryStatus, officialWa, storeMediaBytes, type OfficialWa } from "../_shared/ritaChatMedia.ts";
import { inboundMediaNode, mediaAckText, mediaFailText, mediaMessageText, readMediaContent } from "../_shared/ritaInboundMedia.ts";
import { isSimulationOpeningText } from "../_shared/simulationOpening.ts";
import { verifyMetaSignature } from "../_shared/authz.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";
import { triggerAvatarFetch } from "../_shared/greenApiCreds.ts";
import { transcribeWaVoiceNote } from "../_shared/waMediaTranscribe.ts";
import { hasWorkspaceConversation, resolveWaContext } from "../_shared/waContextRouter.ts";
import { handleVisitorWhatsApp, isVisitorWhatsApp } from '../_shared/visitorWaHandler.ts';
import { outreachReply, brokerReplyContext, shouldRecoverBrokerInvitationHandoff } from '../_shared/brokerOutreachReply.ts';
import { acceptsInvitedBrokerCall } from '../_shared/invitedBrokerReply.ts';
import { invitedBrokerFallbackText } from '../_shared/invitedBrokerFallback.ts';
import { orderedRitaSend } from '../_shared/ritaOpeningFlow.ts';
import { hasPropertyIdentity } from '../_shared/visitorWhatsAppPolicy.ts';
import { applyCustomTemplateStatus } from '../_shared/templateApprovalDelivery.ts';
import { reportDeployed } from "../_shared/deployMark.ts";
import { stripStrayReplyPrefix } from "../_shared/ritaReplyClean.ts";
import { handlePushPrefsMessage } from '../_shared/ritaPushPrefs.ts';
reportDeployed('meta-wa-webhook', '2026-12-25a');


const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

type Cfg = Record<string, unknown>;

/** A short free text from the official number inside the open 24 hours, kept in Rita's transcript. */
// deno-lint-ignore no-explicit-any
async function sendOfficialText(admin: any, cfg: OfficialWa, to: string, body: string, fallbackId: string): Promise<void> {
  const res = await fetch(`https://graph.facebook.com/${cfg.api_version}/${cfg.phone_number_id}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${cfg.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: stripStrayReplyPrefix(body) } }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (res && !res.ok) console.warn('[meta-wa-webhook] official text rejected', res.status);
  const sent = res?.ok ? await res.json().catch(() => null) : null;
  const { error } = await admin.rpc('record_rita_whatsapp_message', { _phone: to, _role: 'assistant', _content: body, _external_id: String(sent?.messages?.[0]?.id ?? fallbackId), _kind: 'text' });
  if (error) console.error('[rita-transcript] official text', error.message);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);

  // ── Meta subscription handshake ───────────────────────────────────────────
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    const expected =
      Deno.env.get("WA_VERIFY_TOKEN") ??
      Deno.env.get("VERIFY_TOKEN") ??
      Deno.env.get("META_WA_VERIFY_TOKEN") ??
      Deno.env.get("MESSENGER_VERIFY_TOKEN") ??
      "";
    if (mode === "subscribe" && expected && token === expected) {
      return new Response(challenge, { status: 200, headers: { ...corsHeaders, "Content-Type": "text/plain" } });
    }
    return new Response("Forbidden", { status: 403, headers: corsHeaders });
  }


  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  // The official number's credentials are read once per delivery.
  let waCfgOnce: Promise<OfficialWa | null> | null = null;
  const getWa = () => (waCfgOnce ??= officialWa(admin));

  let payload: any = null;
  try {
    const __raw = await req.text();
    if (!(await verifyMetaSignature(req, __raw))) {
      return new Response(JSON.stringify({ error: "invalid_signature" }), { status: 401, headers: { "Content-Type": "application/json" } });
    }
    payload = JSON.parse(__raw);
    const deliveryId = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(__raw)))).map(byte => byte.toString(16).padStart(2, '0')).join('');
    const stored = await admin.rpc('record_rita_whatsapp_status', { _delivery_id: deliveryId, _payload: payload });
    if (stored.error) {
      console.error('[meta-wa-webhook] delivery_persist_failed', { code: stored.error.code });
      return json({ error: 'Unable to persist WhatsApp delivery' }, 503);
    }
  } catch {
    return json({ error: 'Unable to validate or persist WhatsApp delivery' }, 503);
  }

  try {
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];
    for (const entry of entries) {
      const wabaId = String(entry?.id ?? "");
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];

      for (const change of changes) {
        const field = String(change?.field ?? "");
        const value = change?.value ?? {};

        if (field === 'message_template_status_update') {
          try { await applyCustomTemplateStatus(admin, wabaId, value, Deno.env.get('META_WABA_ID') ?? ''); }
          catch { return json({ error: 'Unable to persist template status' }, 503); }
          continue;
        }

        // ── Inbound messages (field = "messages") ────────────────────────────
        if (field === "messages") {
          const phoneNumberId = String(value?.metadata?.phone_number_id ?? "");
          const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
          const msgs = Array.isArray(value?.messages) ? value.messages : [];

          // ── Delivery statuses ──────────────────────────────────────────────
          // A template/free-text send can return a wamid and still never reach
          // the recipient (undelivered, blocked, out of the 24h window, param
          // mismatch). Meta reports that only here, so record it on the message
          // row and surface real failures in the integration error log.
          const statuses = Array.isArray(value?.statuses) ? value.statuses : [];
          for (const st of statuses) {
            const wamid = String(st?.id ?? "");
            const status = String(st?.status ?? "");
            if (!wamid || !status) continue;
            try {
              const { data: rows } = await admin
                .from("messages")
                .select("id, metadata")
                .eq("metadata->>message_id", wamid)
                .limit(1);
              const row = (rows ?? [])[0] as { id: string; metadata: Record<string, unknown> } | undefined;
              if (row) {
                await admin
                  .from("messages")
                  .update({
                    metadata: {
                      ...(row.metadata ?? {}),
                      status,
                      status_at: new Date().toISOString(),
                      status_errors: st?.errors ?? null,
                    },
                  })
                  .eq("id", row.id);
              }
              // Rita chats show the same ticks as WhatsApp.
              const { data: ritaRow } = await admin.from("rita_live_messages").select("id, delivery_status").eq("external_id", wamid).maybeSingle();
              const nextStatus = ritaRow ? nextDeliveryStatus(ritaRow.delivery_status, status) : null;
              if (ritaRow && nextStatus) await admin.from("rita_live_messages").update({ delivery_status: nextStatus, delivery_status_at: new Date().toISOString(), ...(nextStatus === "failed" ? { delivery_error: st?.errors ?? null } : {}) }).eq("id", ritaRow.id);
              // Invitations to imported brokers: the same ticks on their card in users management.
              const { data: inviteRow } = await admin.from("broker_invitation_sends").select("request_id, delivery_status").eq("message_id", wamid).maybeSingle();
              const inviteStatus = inviteRow ? nextDeliveryStatus(inviteRow.delivery_status, status) : null;
              if (inviteRow && inviteStatus) await admin.from("broker_invitation_sends").update({ delivery_status: inviteStatus, delivery_status_at: new Date().toISOString(), ...(inviteStatus === "failed" ? { delivery_error: st?.errors ?? null } : {}) }).eq("request_id", inviteRow.request_id);
              if (status === "failed") {
                const err = Array.isArray(st?.errors) ? st.errors[0] : null;
                await logIntegrationError({
                  integration: "whatsapp",
                  functionName: "meta-wa-webhook",
                  errorMessage: `WhatsApp delivery failed (${err?.code ?? "?"}): ${
                    err?.title ?? err?.message ?? "unknown"
                  }`,
                  context: { wamid, recipient_last4: String(st?.recipient_id ?? "").slice(-4), errors: st?.errors ?? null },
                });
              }
            } catch (stErr) {
              console.error("[meta-wa-webhook] status handling error", stErr);
            }
          }

          if (!msgs.length) continue;


          // Resolve workspace owner from the receiving phone number id / WABA id.
          // Inbound messages MUST end up on a lead with `assigned_to` set —
          // RLS hides leads (and therefore their messages) whose owner is NULL,
          // which is exactly how replies "arrive but never show in the UI".
          let fallbackOwnerId: string | null = null;
          const { data: provRows } = await admin
            .from("wa_providers")
            .select("user_id, config")
            .eq("provider_name", "WBA");
          const provs = (provRows ?? []) as Array<{ user_id: string; config: Cfg }>;
          const prov = provs.find((row) => {
            const cfg = (row.config ?? {}) as Cfg;
            return (
              (phoneNumberId && String(cfg.phone_number_id ?? "") === phoneNumberId) ||
              (wabaId && String(cfg.waba_id ?? "") === wabaId)
            );
          });
          fallbackOwnerId = prov?.user_id ?? null;

          // Fallback: the central platform number serves every workspace, so an
          // unmatched phone_number_id must not orphan the lead. Use the single
          // configured WBA workspace when there is exactly one.
          if (!fallbackOwnerId && provs.length === 1) fallbackOwnerId = provs[0].user_id ?? null;
          if (!fallbackOwnerId) {
            const { data: adminRoles } = await admin
              .from("user_roles")
              .select("user_id")
              .eq("role", "admin")
              .limit(1);
            fallbackOwnerId = (adminRoles ?? [])[0]?.user_id ?? null;
          }
          if (!fallbackOwnerId) {
            console.warn(
              "[meta-wa-webhook] no workspace owner resolved for inbound message",
              { phoneNumberId, wabaId },
            );
          }


          // deno-lint-ignore no-explicit-any
          const handleOne = async (m: any) => {
            let mediaFailNotice: (() => Promise<void>) | null = null;
            try {
              const from = String(m?.from ?? "").replace(/\D/g, "");
              if (!from) {
                console.error('[meta-wa-webhook] sender_missing', { message_id: String(m?.id ?? ''), phone_number_id: phoneNumberId });
                return;
              }
              // Every actual inbound message cancels a non-responder reminder, before any routing or slow work.
              const {error:reminderError}=await admin.rpc('note_broker_outreach_inbound',{_phone:from,_message:String(m?.id??'')});
              if(reminderError)console.error('[broker-reminder] inbound cancellation failed',reminderError.message);
              const replyText=String(m?.text?.body??m?.button?.text??m?.interactive?.button_reply?.title??'');
              // Establish the exact saved broker's email-to-WhatsApp journey BEFORE
              // recording the first message; transcript lookup requires that journey.
              if(replyText&&!hasPropertyIdentity(replyText)){
                const {error:prepareError}=await admin.rpc('prepare_invited_broker_reply',{_phone:from,_message:String(m?.id??'')});
                if(prepareError)throw prepareError;
              }
              // Invited brokers' replies join their WhatsApp transcript in Rita's chats (unknown numbers are ignored server-side).
              {const shown=replyText||m?.image?.caption||m?.video?.caption||m?.document?.caption||({image:'📷 תמונה',document:'📄 קובץ',audio:'🎤 הודעה קולית',voice:'🎤 הודעה קולית',video:'🎬 סרטון',sticker:'🙂 מדבקה'} as Record<string,string>)[String(m?.type??'')]||(m?.type?`[${String(m.type)}]`:'');
              if(shown){const {error:logError}=await admin.rpc('record_rita_whatsapp_message',{_phone:from,_role:'user',_content:String(shown),_external_id:String(m?.id??''),_kind:'inbound'});if(logError)console.error('[rita-transcript] inbound',logError.message);}}
              // Rita has seen it (blue ticks and "typing" for the sender), without holding up the reply.
              const waCfg=await getWa();const inboundId=String(m?.id??'');
              const media=inboundMediaNode(m);
              if(waCfg&&inboundId)EdgeRuntime.waitUntil(markWhatsAppRead(waCfg,inboundId,!!replyText||!!media));
              // A file: Rita says at once that it arrived, keeps it for her chats, reads it, and answers like any message.
              let mediaText:string|null=null;let mediaContent:string|null=null;
              if(media){
                const [{data:ritaInbound},{data:visitorSession}]=await Promise.all([
                  admin.from('rita_live_messages').select('id').eq('external_id',inboundId).maybeSingle(),
                  admin.from('visitor_whatsapp_sessions').select('phone').eq('phone',from).maybeSingle(),
                ]);
                // Only Rita's own conversations get her voice; a workspace's client is answered by that workspace's settings.
                if((ritaInbound||visitorSession)&&waCfg&&media.kind!=='sticker'){
                  await sendOfficialText(admin,waCfg,from,mediaAckText(media.kind),`media-ack-${inboundId}`);
                  EdgeRuntime.waitUntil(markWhatsAppRead(waCfg,inboundId,true));
                  mediaFailNotice=()=>sendOfficialText(admin,waCfg,from,mediaFailText(media.kind),`media-fail-${inboundId}`);
                }
                const file=waCfg?await fetchWaMedia(waCfg,media.id,media.mime):null;
                if(file&&ritaInbound){const stored=await storeMediaBytes(admin,file,inboundId,media.name);if(stored)await admin.from('rita_live_messages').update({media:stored}).eq('id',ritaInbound.id);}
                mediaContent=file?await readMediaContent({kind:media.kind,bytes:file.bytes,mime:file.mime}):null;
                mediaText=mediaMessageText({kind:media.kind,name:media.name,caption:media.caption,content:mediaContent});
                // A voice note's transcript stays in Rita's chat, so the Super Admin can read what was said.
                if(ritaInbound&&mediaContent&&media.kind==='audio'){const {error:tErr}=await admin.from('rita_live_messages').update({content:`🎤 ${mediaContent.slice(0,4000)}`}).eq('id',ritaInbound.id);if(tErr)console.error('[rita-transcript] voice',tErr.message);}
                console.log('[rita-media] inbound file',{kind:media.kind,downloaded:Boolean(file),read:Boolean(mediaContent),rita:Boolean(ritaInbound||visitorSession)});
              }
              // An answer about Rita's proactive follow-ups ("כן", "הפסק", "הגדרות", the menu numbers) is handled here and goes no further.
              if(replyText){const prefs=await handlePushPrefsMessage(admin,from,'official',replyText).catch(e=>{console.error('[rita-push-prefs] official',String(e));return null;});
                if(prefs){if(waCfg)await sendOfficialText(admin,waCfg,from,prefs.reply,`push-prefs-${String(m?.id??'')}`);
                  return;}}
              // Admin rehearsal uses the existing verified handoff, never creates broker records.
              if(replyText&&!hasPropertyIdentity(replyText)){
                const {data:simulationProfiles,error:simulationProfileError}=await admin.from('profiles').select('id').eq('phone',from).limit(10);
                if(simulationProfileError)throw simulationProfileError;
                const simulationUsers=(simulationProfiles??[]).map((p:any)=>p.id);
                // The prefilled opening from a Super Admin phone always restarts the rehearsal from scratch.
                let opening=false;
                if(simulationUsers.length&&isSimulationOpeningText(replyText)){
                  const {data:sa,error:saError}=await admin.from('user_roles').select('user_id').in('user_id',simulationUsers).eq('role','super_admin').limit(1);
                  if(saError)throw saError;opening=Boolean(sa?.length);
                }
                if(simulationUsers.length){
                  // Duplicate accounts may share a phone; any fresh armed run for one of them routes to the simulation.
                  const {data:simulations,error:simulationError}=await admin.from('invite_simulation_runs').select('user_id').in('user_id',simulationUsers).in('voice_status',['armed','sending','accepted']).gt('armed_at',new Date(Date.now()-30*60_000).toISOString()).limit(1);
                  if(simulationError)throw simulationError;
                  if(opening||simulations?.length){
                    if(opening){
                      // Reset here as well, so the rehearsal starts fresh even if the app handler is older; cleanup failures are logged, never fatal.
                      try{
                        const {data:prev}=await admin.from('invite_simulation_runs').select('user_id').in('user_id',simulationUsers).order('armed_at',{ascending:false}).limit(1);
                        const {data:sa}=await admin.from('user_roles').select('user_id').in('user_id',simulationUsers).eq('role','super_admin');
                        const resetUser=prev?.[0]?.user_id??sa?.[0]?.user_id;const now=new Date().toISOString();
                        if(resetUser){const {error:armError}=await admin.from('invite_simulation_runs').upsert({user_id:resetUser,armed_at:now,logged_in_at:null,voice_status:'armed',voice_message_id:null,last_error:null,updated_at:now});if(armError)console.error('[invite-simulation-reset] arm',armError.message);}
                        const {error:me}=await admin.from('visitor_whatsapp_messages').delete().eq('phone',from);if(me)console.error('[invite-simulation-reset] messages',me.message);
                        const {error:se}=await admin.from('visitor_whatsapp_sessions').delete().eq('phone',from);if(se)console.error('[invite-simulation-reset] sessions',se.message);
                      }catch(resetError){console.error('[invite-simulation-reset]',String(resetError));}
                    }
                    const fallbackText=String(m?.text?.body??replyText);
                    const fallback=async(reason:string)=>{
                      // Never leave the rehearsal silent: answer through the public Rita opening and log why.
                      console.error('[invite-simulation-handoff] fallback',reason);
                      await handleVisitorWhatsApp(admin,{phone:from,text:fallbackText,messageId:String(m?.id??''),officialPhoneNumberId:phoneNumberId,name:contacts.find((c:any)=>String(c?.wa_id??'').replace(/\D/g,'')===from)?.profile?.name}).catch(e=>console.error('[invite-simulation-handoff] fallback failed',String(e)));
                    };
                    const work=fetch(`${Deno.env.get('BROKER_OUTREACH_APP_URL')??'https://toraff.co.il'}/api/public/broker-outreach/reply`,{method:'POST',headers:{Authorization:`Bearer ${serviceRoleKey}`,'Content-Type':'application/json'},body:JSON.stringify({phone:from,messageId:String(m?.id??''),replyTo:null,text:replyText}),signal:AbortSignal.timeout(50000)}).then(async response=>{
                      const body=await response.text().catch(()=>'');
                      if(!response.ok)return fallback(`simulation_reply_http_${response.status}: ${body.slice(0,300)}`);
                      if(/"handled"\s*:\s*false/.test(body))return fallback('simulation_not_handled');
                    }).catch(error=>fallback(String(error)));
                    EdgeRuntime.waitUntil(work);
                    return;
                  }
                }
              }

              // The invitation opening phrase always restarts that person's invitation/onboarding from step 1 (records kept).
              if(replyText&&!hasPropertyIdentity(replyText)&&isSimulationOpeningText(replyText)){
                const {data:restart,error:restartError}=await admin.rpc('restart_broker_invitation_on_opening',{_phone:from,_message:String(m?.id??'')});
                if(restartError)console.error('[opening-restart]',restartError.message);
                else{
                  console.log('[opening-restart]',{phone_last4:from.slice(-4),...(restart as Record<string,unknown>??{})});
                  // The broker opened the conversation, so this inbound is the invitation itself: no Meta template is
                  // needed (and a marketing template may be blocked). The journey continues to Rita's first reply below.
                  const r=(restart??{}) as {restarted?:boolean;duplicate?:boolean;broker_id?:string};
                  if(r.restarted&&!r.duplicate&&r.broker_id){
                    const {error:openError}=await admin.from('broker_outreach_journeys').update({outreach_channel:'whatsapp',outreach_message_id:String(m?.id??''),stage:'outreach_accepted',message_consent_at:new Date().toISOString(),consent_note:'המתווך פתח את השיחה במשפט הפתיחה',updated_at:new Date().toISOString()}).eq('broker_id',r.broker_id).is('outreach_message_id',null);
                    if(openError)console.error('[opening-restart] journey',openError.message);
                  }
                }
              }
              // Super Admin rehearsal runs first so an admin's own broker journey or account never hijacks it.
              // Saved invitations and exact personal WhatsApp identity only; no role grants.
              if(replyText&&!hasPropertyIdentity(replyText)){
                const {data:journeyContacts,error:contactError}=await admin.from('broker_whatsapp_contacts').select('broker_id').eq('whatsapp_phone',from).limit(2);
                if(contactError)throw contactError;
                if(journeyContacts?.length===1){
                  const {data:journey,error:journeyError}=await admin.from('broker_outreach_journeys').select('broker_id,voice_status,first_otp_login_at').eq('broker_id',journeyContacts[0].broker_id).eq('outreach_channel','whatsapp').eq('enabled',true).not('outreach_message_id','is',null).is('opted_out_at',null).maybeSingle();
                  if(journeyError)throw journeyError;
                  let handoffBrokerId=journey?.broker_id??null;
                  // Self-heal older accepted invitations whose journey row was never provisioned.
                  // The app handler performs the guarded insert from this same accepted-send evidence.
                  if(!handoffBrokerId){
                    const {data:acceptedInvitation,error:acceptedInvitationError}=await admin.from('broker_invitation_sends').select('broker_id,message_id').eq('broker_id',journeyContacts[0].broker_id).eq('status','accepted').not('message_id','is',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
                    if(acceptedInvitationError)throw acceptedInvitationError;
                    if(shouldRecoverBrokerInvitationHandoff(journey,acceptedInvitation))handoffBrokerId=acceptedInvitation.broker_id;
                  }
                  // A signed-in broker is past onboarding: Rita's AI answers below, never a canned onboarding reply.
                  if(handoffBrokerId&&!journey?.first_otp_login_at&&(!journey||['not_requested','pending'].includes(journey.voice_status)||outreachReply(replyText)!=='unknown'||acceptsInvitedBrokerCall(replyText,['accepted','sent','delivered','read'].includes(journey.voice_status)))){
                    const work=fetch(`${Deno.env.get('BROKER_OUTREACH_APP_URL')??'https://toraff.co.il'}/api/public/broker-outreach/reply`,{method:'POST',headers:{Authorization:`Bearer ${serviceRoleKey}`,'Content-Type':'application/json'},body:JSON.stringify({phone:from,messageId:String(m?.id??''),replyTo:brokerReplyContext(replyText,m?.context?.id??null),text:replyText}),signal:AbortSignal.timeout(50000)}).then(async response=>{const body=await response.text().catch(()=>'');if(!response.ok)throw new Error(`outreach_reply_http_${response.status}: ${body.slice(0,300)}`);if(/"handled"\s*:\s*false/.test(body))throw new Error('outreach_reply_not_handled');}).catch(async error=>{
                      const reason=String(error);const messageId=String(m?.id??crypto.randomUUID());
                      console.error('[broker-outreach-handoff] failed',{reason,message_id:messageId,phone_last4:from.slice(-4)});
                      const {error:saveError}=await admin.from('broker_outreach_events').insert({broker_id:handoffBrokerId,workspace_owner_id:handoffBrokerId,event_key:`reply-handoff-failure:${messageId}`,kind:'reply_handoff_failed',detail:{reason,message_id:m?.id??null}});
                      if(saveError)console.error('[broker-outreach-handoff]',saveError.message);
                      // Never leave the broker silent; shares the site's ack key so a reply it already sent is not duplicated.
                      try{
                        const {data:prof}=await admin.from('profiles').select('gender').eq('id',handoffBrokerId).maybeSingle();
                        const message=invitedBrokerFallbackText(prof?.gender);
                        await orderedRitaSend(admin,{flow:`broker-ack:${messageId}`,step:'text',phone:from,owner:handoffBrokerId,payload:{phone_number:from,message,force_official:true,visitor_reply_message_id:messageId,...(phoneNumberId?{official_phone_number_id:phoneNumberId}:{})}},async payload=>{
                          const r=await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-whatsapp`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${serviceRoleKey}`},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
                          const raw=await r.text();if(!r.ok)throw new Error(`WhatsApp rejected (${r.status}): ${raw.slice(0,300)}`);
                          const result=JSON.parse(raw);if(!result.success||!result.message_id)throw new Error(result.error??'missing_message_id');return result.message_id;
                        });
                        await admin.from('broker_outreach_events').insert({broker_id:handoffBrokerId,workspace_owner_id:handoffBrokerId,event_key:`reply-fallback-sent:${messageId}`,kind:'reply_fallback_sent',detail:{reason,message_id:messageId}});
                      }catch(fallbackError){console.error('[broker-outreach-handoff] fallback failed',{reason:String(fallbackError),message_id:messageId});}
                    });
                    EdgeRuntime.waitUntil(work);
                    return;
                  }
                }
              }

              // Public contact conversations never enter tenant routing or private CRM tools.
              const visitorText = String(m?.text?.body ?? '') || mediaText || '';
              if (visitorText && await isVisitorWhatsApp(admin, from, visitorText)) {
                const work = handleVisitorWhatsApp(admin, {
                  phone: from, text: visitorText, messageId: String(m?.id ?? ''), officialPhoneNumberId: phoneNumberId,
                  name: contacts.find((c: any) => String(c?.wa_id ?? '').replace(/\D/g, '') === from)?.profile?.name,
                }).catch(() => console.error('[meta-wa-webhook] public visitor processing failed'));
                EdgeRuntime.waitUntil(work);
                return;
              }

              // Rita answers the official number around the clock: a text from a number no workspace
              // ever wrote to (and with no property link) is a new contact, handled as a broker by Rita.
              if (visitorText && !hasPropertyIdentity(visitorText) && !(await hasWorkspaceConversation(admin, from))) {
                const work = handleVisitorWhatsApp(admin, {
                  phone: from, text: visitorText, messageId: String(m?.id ?? ''), officialPhoneNumberId: phoneNumberId, newContact: true,
                  name: contacts.find((c: any) => String(c?.wa_id ?? '').replace(/\D/g, '') === from)?.profile?.name,
                }).catch(() => console.error('[meta-wa-webhook] new contact processing failed'));
                EdgeRuntime.waitUntil(work);
                return;
              }

              // Multi-tenant context routing: the official number is shared by
              // every workspace, so the tenant is the one whose conversation
              // with this phone is the most recent (last outbound session).
              const routingText = String(m?.text?.body ?? m?.button?.text ?? m?.interactive?.button_reply?.title ?? m?.interactive?.list_reply?.title ?? m?.image?.caption ?? m?.video?.caption ?? m?.document?.caption ?? "");
              const waCtx = await resolveWaContext(admin, from, routingText);
              const ownerId: string | null = waCtx.ownerId ?? fallbackOwnerId;
              if (waCtx.ownerId) {
                console.log("[meta-wa-webhook] context routed inbound", {
                  from_last4: from.slice(-4),
                  reason: waCtx.reason,
                });
              }

              const contact = contacts.find(
                (c: any) => String(c?.wa_id ?? "").replace(/\D/g, "") === from,
              );
              const profileName = contact?.profile?.name ?? null;

              const type = String(m?.type ?? "text");
              const baseContent =
                m?.text?.body ??
                m?.button?.text ??
                m?.interactive?.button_reply?.title ??
                m?.interactive?.list_reply?.title ??
                m?.image?.caption ??
                m?.video?.caption ??
                m?.document?.filename ??
                (type === "image"
                  ? "[תמונה]"
                  : type === "audio"
                  ? "[הודעה קולית]"
                  : type === "video"
                  ? "[וידאו]"
                  : type === "document"
                  ? "[מסמך]"
                  : type === "location"
                  ? "[מיקום]"
                  : type === "reaction"
                  ? (m?.reaction?.emoji ? `הגיב ${m.reaction.emoji}` : "הסיר תגובה")
                  : type === "contacts"
                  ? `איש קשר: ${(Array.isArray(m?.contacts) ? m.contacts : []).map((c: any) => c?.name?.formatted_name).filter(Boolean).join(", ") || "ללא שם"}`
                  : type === "sticker"
                  ? "סטיקר"
                  : "הודעה שאינה נתמכת בוואטסאפ");

              // ── Inbound voice note → Hebrew text ────────────────────────
              // Audio/voice messages carry no text, so the AI leg would skip
              // them. Transcribe them first (Lovable AI STT) and treat the
              // transcript as a normal inbound text message.
              let transcript: string | null = media?.kind === "audio" ? mediaContent : null;
              if ((type === "audio" || type === "voice") && !transcript && !mediaText) {
                const mediaId = String(m?.audio?.id ?? m?.voice?.id ?? "");
                transcript = await transcribeWaVoiceNote(admin, {
                  mediaId,
                  phoneNumberId,
                  ownerId,
                  language: "he",
                });
              }
              // A file Rita read (or could not open) is answered like a typed message.
              const content = transcript ?? mediaText ?? baseContent;


              // 1. Ensure a CRM lead exists for this sender.
              // The legacy upsert matches phones globally; explicit-property traffic
              // must instead use a sender-specific row within the property's workspace.
              const explicitLead = waCtx.listingId && !waCtx.leadId
                ? await admin.from("leads").insert({
                    workspace_owner_id: ownerId, assigned_to: ownerId,
                    phone_number: from, full_name: profileName || "מתעניין/ת חדש/ה",
                    interest_tag: waCtx.listingId, ai_autopilot: true,
                    status: "contacted", lead_stage: "engaging", is_demo: false,
                  }).select("id").maybeSingle()
                : null;
              const legacyLead = !waCtx.listingId ? await admin.rpc("upsert_lead_from_interaction", {
                _platform: "whatsapp", _handle: from, _external_id: from,
                _full_name: profileName, _phone: from, _email: null, _avatar: null, _owner: ownerId,
              }) : null;
              const leadId = waCtx.listingId ? waCtx.leadId ?? explicitLead?.data?.id ?? null : legacyLead?.data ?? null;
              const leadErr = explicitLead?.error ?? legacyLead?.error;
              if (leadErr) console.error("[meta-wa-webhook] upsert lead failed", leadErr);
              if (!leadId) {
                console.error("[meta-wa-webhook] no lead resolved — message would be dropped", {
                  from_last4: from.slice(-4),
                });
              }

              // Make sure an existing lead without an owner gets adopted by the
              // receiving workspace, otherwise RLS keeps the thread invisible.
              if (leadId && ownerId) {
                await admin
                  .from("leads")
                  .update({ assigned_to: ownerId })
                  .eq("id", leadId)
                  .is("assigned_to", null);
              }

              if (leadId && waCtx.listingId && ownerId) {
                await admin.from("leads").update({ interest_tag: waCtx.listingId }).eq("id", leadId).eq("workspace_owner_id", ownerId);
              }

              // Partner attribution: the public WhatsApp button embeds the
              // sharing partner's referral code in the opening message.
              const refMatch = String(content).match(/קוד הפניה:\s*([A-Za-z0-9_-]{4,40})/);
              if (refMatch && !waCtx.listingId) {
                const { error: refErr } = await admin.rpc("attribute_whatsapp_referral", {
                  _ref: refMatch[1], _phone: from, _name: profileName,
                });
                if (refErr) console.error("[meta-wa-webhook] referral attribution failed", refErr);
              }

              // Pull the WhatsApp profile photo (Green API) in the background so
              // the inbox shows the real picture instead of initials.
              triggerAvatarFetch(supabaseUrl, serviceRoleKey, leadId as string | null, ownerId);



              // 2. Mirror into the unified omni-channel chat feed.
              const ts = m?.timestamp
                ? new Date(Number(m.timestamp) * 1000).toISOString()
                : new Date().toISOString();
              const { error: msgErr } = await admin.rpc("record_interaction_message", {
                _lead_id: leadId ?? null,
                _platform: "whatsapp",
                _direction: "inbound",
                _sender_type: "voter",
                _content: String(content),
                _external_id: String(m?.id ?? ""),
                _created_at: ts,
                _metadata: {
                  source: "meta_wa_webhook",
                  owner_id: ownerId,
                  phone_number_id: phoneNumberId,
                  waba_id: wabaId,
                  wa_from: from,
                  sender_phone: from,
                  message_id: String(m?.id ?? ""),
                  profile_name: profileName,
                  message_type: type,
                  // Voice notes are stored as their Hebrew transcript so the
                  // thread (and the AI) reads them like any other message.
                  transcribed_audio: Boolean(transcript),
                  transcript_source: transcript ? "lovable_ai_stt" : null,
                  original_content: transcript || mediaText ? baseContent : null,
                  media_read: media ? Boolean(mediaContent) : null,
                  // Inbound rows carry an explicit status so the chat window can
                  // render delivery state consistently with outbound bubbles.
                  status: "received",
                  status_at: new Date().toISOString(),
                  raw: m,
                },
              });

              if (msgErr) console.error("[meta-wa-webhook] record message failed", msgErr);

              // ── AI AUTOPILOT TRIGGER ──────────────────────────────────────
              // Storing the inbound row is not enough: every message in an
              // ongoing thread (not just the first greeting) must invoke the AI
              // assistant. whatsapp-webhook owns that pipeline (autopilot gates,
              // agent commands, owner router) and sends the reply back through
              // send-whatsapp → official Meta Cloud API number.
              // A transcribed voice note behaves exactly like an inbound text message.
              const isTextLike =
                ["text", "button", "interactive"].includes(type) || Boolean(transcript) || Boolean(mediaText);
              if (!isTextLike || !String(content).trim() || String(content).startsWith("[")) {
                console.log("[autopilot] skipped non-text inbound", {
                  type,
                  from_last4: from.slice(-4),
                  wamid: String(m?.id ?? ""),
                });
              } else {
                // Broker/owner phones keep the owner-command router: forward the
                // original Meta payload so whatsapp-webhook classifies it itself.
                let isOwnerPhone = false;
                try {
                  const variants = [from, `+${from}`, from.replace(/^972/, "0")];
                  const { data: wl, error: wlErr } = await admin
                    .from("kb_whitelist")
                    .select("user_id")
                    .in("phone_number", variants)
                    .limit(1)
                    .maybeSingle();
                  if (wlErr) console.warn("[autopilot] whitelist lookup soft-fail", wlErr.message);
                  isOwnerPhone = Boolean(wl?.user_id);
                } catch (wlEx) {
                  console.warn("[autopilot] whitelist lookup threw", wlEx);
                }
                // A registered broker (an invited broker after the first login, too) talks to his own Rita
                // with his own permissions, never as a lead of the office that invited him.
                let registeredBroker = false;
                if (!isOwnerPhone) {
                  try {
                    const variants = [from, `+${from}`, from.replace(/^972/, "0")];
                    const { data: people } = await admin.from("profiles").select("id").in("phone", variants).limit(5);
                    const ids = (people ?? []).map((p: any) => p.id);
                    if (ids.length) {
                      const { data: roles } = await admin.from("user_roles").select("user_id").in("user_id", ids)
                        .in("role", ["managing_broker", "lead_agent", "super_admin", "admin"]).limit(1);
                      registeredBroker = Boolean(roles?.length);
                    }
                  } catch (rbEx) {
                    console.warn("[autopilot] registered broker lookup threw", rbEx);
                  }
                  isOwnerPhone = registeredBroker;
                }

                // A client's message that implies a tour, a call or a reminder is prepared as a task for the broker's approval.
                if (!isOwnerPhone && ownerId && leadId) {
                  const job = fetch(`${supabaseUrl}/functions/v1/task-suggest`, {
                    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceRoleKey}` },
                    body: JSON.stringify({ owner: ownerId, phone: from, text: String(content), source: "whatsapp_official", source_key: `meta:${String(m?.id ?? "")}` }),
                  }).catch((e) => console.error("[meta-wa-webhook] task_suggest_failed", String(e)));
                  (globalThis as any).EdgeRuntime?.waitUntil?.(job);
                }
                const ownerRoute = isOwnerPhone && (!waCtx.listingId || registeredBroker);
                const mode = ownerRoute ? "owner_router" : "autopilot_only";
                const forwardBody = ownerRoute
                  ? JSON.stringify(payload)
                  : JSON.stringify({
                      autopilot_only: true,
                      sender_phone: from,
                      // Hand over the exact lead we just resolved so the AI leg
                      // never loses the thread to a phone-format mismatch.
                      lead_id: leadId ?? null,
                      message_id: String(m?.id ?? ""),
                      text: String(content),
                      sender_name: profileName,
                      official_phone_number_id: phoneNumberId,
                    });

                const wamid = String(m?.id ?? "");
                const traceCtx = {
                  mode,
                  wamid,
                  lead_id: leadId ?? null,
                  owner_id: ownerId,
                  from_last4: from.slice(-4),
                };
                console.log("[autopilot] dispatching AI leg", traceCtx);

                const startedAt = Date.now();
                const failNotice = mediaFailNotice;
                const trigger = (async () => {
                  try {
                    const r = await fetch(`${supabaseUrl}/functions/v1/whatsapp-webhook`, {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${serviceRoleKey}`,
                        apikey: serviceRoleKey,
                      },
                      body: forwardBody,
                    });
                    const raw = await r.text();
                    let j: any = {};
                    try { j = JSON.parse(raw); } catch { /* non-json body */ }
                    const elapsedMs = Date.now() - startedAt;
                    console.log(
                      "[autopilot] AI leg result",
                      JSON.stringify({ ...traceCtx, status: r.status, elapsedMs, body: raw.slice(0, 500) }),
                    );

                    // A 200 with `auto_reply` != "sent" means the reply never left
                    // the building (gate off, no lead, empty AI text, send error).
                    // Record it so nothing fails silently.
                    const outcome = String(j?.auto_reply ?? (j?.companion ? "owner_router" : ""));
                    const delivered =
                      r.ok &&
                      (outcome === "sent" ||
                        Boolean(j?.companion) ||
                        j?.duplicate === true);
                    if (!delivered) {
                      await logIntegrationError({
                        integration: "whatsapp",
                        functionName: "meta-wa-webhook",
                        errorCode: r.status,
                        errorMessage: `AI autopilot produced no reply (${outcome || "unknown"})`,
                        context: { ...traceCtx, status: r.status, elapsedMs, response: raw.slice(0, 800) },
                      });
                      // A file Rita already said she is checking still gets an honest line when no answer came out.
                      if (failNotice && (!r.ok || outcome === "empty_ai_reply")) await failNotice().catch(() => undefined);
                    }
                  } catch (e) {
                    const msg = e instanceof Error ? e.message : String(e);
                    console.error("[autopilot] AI leg dispatch failed", msg);
                    if (failNotice) await failNotice().catch(() => undefined);
                    await logIntegrationError({
                      integration: "whatsapp",
                      functionName: "meta-wa-webhook",
                      errorMessage: `AI autopilot dispatch failed: ${msg}`,
                      context: { ...traceCtx, elapsedMs: Date.now() - startedAt },
                    });
                  }
                })();

                // Meta requires a fast 200, but a background task can be killed
                // when the isolate shuts down — which is exactly how replies went
                // missing. Register with waitUntil AND await as a hard guarantee.
                try {
                  // @ts-ignore EdgeRuntime is provided by Supabase Edge Functions
                  EdgeRuntime.waitUntil(trigger);
                } catch { /* older runtime — the await below covers it */ }
                // Bounded wait: keeps the isolate alive long enough for the AI
                // leg to finish in practice, while still acking Meta well inside
                // its retry window (waitUntil carries any remainder).
                await Promise.race([
                  trigger,
                  new Promise((res) => setTimeout(res, 15000)),
                ]);

              }

            } catch (inner) {
              const msg = inner instanceof Error ? inner.message : String(inner);
              console.error("[meta-wa-webhook] message handling error", msg);
              // A file is never left without an answer: a short honest line, and the chat goes on.
              if (mediaFailNotice) await mediaFailNotice().catch(() => undefined);
              await logIntegrationError({
                integration: "whatsapp",
                functionName: "meta-wa-webhook",
                errorMessage: `inbound message handling error: ${msg}`,
                context: { wamid: String(m?.id ?? ""), phone_number_id: phoneNumberId, waba_id: wabaId },
              });
            }

          };
          for (const m of msgs) {
            // A file is acknowledged at once and read in the background, so Meta gets its 200 right away.
            if (inboundMediaNode(m)) EdgeRuntime.waitUntil(handleOne(m));
            else await handleOne(m);
          }
          continue;
        }

        if (
          ![
            "account_update",
            "phone_number_name_update",
            "phone_number_quality_update",
            "account_review_update",
            "business_capability_update",
          ].includes(field)
        ) {
          continue; // message events belong to whatsapp-webhook
        }

        // Resolve the tenant row by WABA ID, falling back to phone number id.
        const phoneNumberId = String(
          value?.phone_number_id ?? value?.metadata?.phone_number_id ?? "",
        );
        const { data: rows } = await admin
          .from("wa_providers")
          .select("id, config")
          .eq("provider_name", "WBA");

        const target = (rows ?? []).find((row: { config: Cfg }) => {
          const cfg = (row.config ?? {}) as Cfg;
          return (
            (wabaId && String(cfg.waba_id ?? "") === wabaId) ||
            (phoneNumberId && String(cfg.phone_number_id ?? "") === phoneNumberId)
          );
        }) as { id: string; config: Cfg } | undefined;

        const event = String(value?.event ?? "").toUpperCase();
        const patch: Cfg = {
          last_webhook_field: field,
          last_webhook_event: value?.event ?? null,
          last_webhook_at: new Date().toISOString(),
        };

        if (field === "account_update") {
          if (["VERIFIED", "APPROVED", "PARTNER_ADDED", "ACCOUNT_VERIFIED"].includes(event)) {
            patch.authorized = true;
            patch.registration_status = "CONNECTED";
            patch.code_verification_status = "VERIFIED";
            patch.authorized_at = new Date().toISOString();
            patch.last_error = null;
          }
          if (["DISABLED_UPDATE", "ACCOUNT_RESTRICTION", "ACCOUNT_DELETED", "BAN"].includes(event)) {
            patch.authorized = false;
            patch.registration_status = "RESTRICTED";
            patch.last_error = "חשבון ה-WhatsApp Business הוגבל על ידי Meta — נדרש אימות עסקי.";
            patch.last_error_at = new Date().toISOString();
          }
          if (value?.ban_info) patch.ban_info = value.ban_info;
          if (value?.restriction_info) patch.restriction_info = value.restriction_info;
        }

        if (field === "phone_number_name_update") {
          patch.verified_name = value?.decision === "APPROVED" ? value?.requested_verified_name ?? null : null;
          patch.name_status = value?.decision ?? null;
          patch.display_phone_number = value?.display_phone_number ?? null;
        }

        if (field === "phone_number_quality_update") {
          patch.quality_rating = value?.current_limit ?? value?.event ?? null;
        }

        if (field === "account_review_update") {
          patch.account_review_status = value?.decision ?? null;
          if (String(value?.decision ?? "").toUpperCase() === "REJECTED") {
            patch.last_error = "בקשת האימות העסקי נדחתה על ידי Meta.";
            patch.last_error_at = new Date().toISOString();
          }
        }

        if (patch.last_error) {
          await logIntegrationError({
            integration: "whatsapp",
            functionName: "meta-wa-webhook",
            errorMessage: String(patch.last_error),
            context: { field, value, waba_id: wabaId },
          });
        }

        if (target) {
          await admin
            .from("wa_providers")
            .update({ config: { ...(target.config ?? {}), ...patch } })
            .eq("id", target.id);
        }
      }
    }
  } catch (e) {
    await logIntegrationError({
      integration: "whatsapp",
      functionName: "meta-wa-webhook",
      errorMessage: e instanceof Error ? e.message : String(e),
      context: { payload_keys: Object.keys(payload ?? {}) },
    });
  }

  // Meta requires a fast 200 regardless of internal processing outcome.
  return json({ received: true });
});
