// IVR mass-broadcast — TTS via ElevenLabs Multilingual v3 (Hebrew),
// uploads to public `ivr-audio` bucket, then dials each lead via Twilio
// using inline TwiML <Play>. Honors per-broker Twilio creds stored in
// user_api_keys.api_key as "SID:TOKEN:NUMBER".
import { requireCaller, enforceRequestScope, canSendForWorkspace } from "../_shared/authz.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from 'npm:zod@3';
import { looksLikeAudio } from '../_shared/audioSniff.ts';
import { encode as b64encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";
import { decode as b64decode } from "https://deno.land/std@0.168.0/encoding/base64.ts";
import { IVR_MODEL_ID, IVR_DEFAULT_VOICES, canUseIvrVoice } from '../_shared/ivrVoices.ts';
import { ivrScriptStyle, shouldLearnIvrScript } from '../_shared/ivrScriptStyle.ts';
import { resolveIvrRecipient } from '../_shared/ivrRecipient.ts';

const json = (b: unknown, s = 200) => {
  if (s >= 400) console.error(`[ivr-broadcast] responding ${s}:`, JSON.stringify(b).slice(0, 2000));
  return new Response(JSON.stringify(b), {
    status: s,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
};

// Never log signed-URL tokens; keep path visible for diagnostics.
const redactUrl = (u: string | null) => { try { const x = new URL(String(u)); return `${x.origin}${x.pathname}${x.search ? '?token=[redacted]' : ''}`; } catch { return String(u); } };

// Confirms the telephony provider will be able to fetch the audio file.
async function checkAudioReachable(audioUrl: string): Promise<{ ok: boolean; status?: number; contentType?: string; detail?: string }> {
  try {
    const u = new URL(audioUrl);
    if (u.protocol !== 'https:') return { ok: false, detail: 'audio_url_must_be_https' };
    const r = await fetch(audioUrl, { method: 'GET', headers: { Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(15000) });
    const contentType = r.headers.get('content-type') ?? '';
    await r.body?.cancel();
    if (!r.ok) return { ok: false, status: r.status, contentType, detail: 'audio_url_not_fetchable' };
    if (!/audio|octet-stream|video\/webm/i.test(contentType)) return { ok: false, status: r.status, contentType, detail: 'audio_url_wrong_content_type' };
    return { ok: true, status: r.status, contentType };
  } catch (e: any) {
    return { ok: false, detail: `audio_url_fetch_error: ${String(e?.message ?? e)}` };
  }
}

function normE164(raw: string): string {
  const t = (raw || "").trim();
  const d = t.replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("972")) return "+" + d;
  if (d.startsWith("0")) return "+972" + d.slice(1);
  if (d.length === 9) return "+972" + d;
  return t.startsWith("+") ? t : "+" + d;
}

async function resolveElevenLabsKey(
  admin: ReturnType<typeof createClient>,
  userId?: string | null,
): Promise<string | null> {
  // 1. Environment - try every common naming variation
  for (const k of ["ELEVENLABS_API_KEY", "ELEVEN_LABS_API_KEY", "ELEVENLABS_KEY", "XI_API_KEY"]) {
    const v = Deno.env.get(k);
    if (v && v.trim()) return v.trim();
  }
  // 2. Per-user creds (user_api_keys) — broker-specific override
  if (userId) {
    const { data: uRows } = await admin
      .from("user_api_keys")
      .select("service_name, api_key")
      .eq("user_id", userId);
    const uRow = (uRows ?? []).find((r: any) =>
      r.api_key && /eleven/i.test(String(r.service_name ?? ""))
    );
    if (uRow?.api_key) return String(uRow.api_key).trim();
  }
  // 3. Global api_configs row
  const { data } = await admin
    .from("api_configs")
    .select("service_name, api_key, is_active")
    .ilike("service_name", "%eleven%");
  const row = (data ?? []).find((r: any) => r.api_key && String(r.api_key).trim().length > 0);
  return row?.api_key?.trim() ?? null;
}

async function generateTts(text: string, voiceId: string, apiKey: string): Promise<Uint8Array> {
  const MODEL_ID = IVR_MODEL_ID;
  const r = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: MODEL_ID,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.9,
          style: 0.35,
          use_speaker_boost: true,
        },
      }),
    },
  );
  if (!r.ok) {
    const t = await r.text();
    // No silent fallback — surface the failure so we never ship low-fidelity audio.
    throw new Error(`elevenlabs_${MODEL_ID}_failed_${r.status}: ${t}`);
  }
  return new Uint8Array(await r.arrayBuffer());
}


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  let stage = 'authorize';
  try {
  const __caller = await requireCaller(req, ["service", "user"]);
  if (__caller instanceof Response) { console.error('[ivr-broadcast] caller rejected', __caller.status); return __caller; }
  const __scope = await enforceRequestScope(req, __caller);
  if (__scope) { console.error('[ivr-broadcast] scope rejected', __scope.status); return __scope; }
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authz = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authz } } });
    const admin = createClient(url, service);

    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "unauthenticated", stage }, 401);
    const { data: workspaceId, error: workspaceError } = await userClient.rpc('current_workspace_owner');
    if (workspaceError || !workspaceId) return json({ error: 'workspace_unavailable', stage, detail: workspaceError?.message }, 403);
    // Voice broadcasts speak in the office's name: only its owner or a client-handling team member may start one.
    if (!(await canSendForWorkspace(user.id, String(workspaceId), admin))) return json({ error: 'אין לחשבון הרשאה לשדר הודעות קוליות במרחב העבודה הזה', stage }, 403);

    stage = 'parse_request';
    let rawBody: any;
    try { rawBody = await req.json(); } catch (e: any) { return json({ error: 'invalid_json', stage, detail: String(e?.message ?? e) }, 400); }
    console.log('[ivr-broadcast] request', JSON.stringify({ user: user.id, workspace: workspaceId, source: rawBody?.source, generate_only: rawBody?.generate_only, preview_only: rawBody?.preview_only, include_whatsapp: rawBody?.include_whatsapp, text_len: String(rawBody?.text ?? '').length, voice_id: rawBody?.voice_id, audio_url: rawBody?.audio_url ? redactUrl(rawBody.audio_url) : null, audio_b64_len: String(rawBody?.audio_b64 ?? '').length, ext: rawBody?.ext, leads: Array.isArray(rawBody?.leads) ? rawBody.leads.length : 0 }));

    const parsedBody = z.object({
      source: z.enum(['recording', 'tts', 'upload']), generate_only: z.boolean().optional(), include_whatsapp: z.boolean().optional(), preview_only: z.boolean().optional(),
      text: z.string().max(5000).optional(), voice_id: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/).optional(),
      audio_url: z.string().url().optional(), audio_b64: z.string().max(22000000).optional(),
      ext: z.enum(['mp3', 'wav', 'm4a', 'webm', 'ogg']).optional(),
      leads: z.array(z.object({ id: z.string().uuid().optional(), phone: z.string().min(9).max(30) })).max(1000).optional(),
    }).safeParse(rawBody);
    if (!parsedBody.success) return json({ error: 'invalid_request', stage, detail: parsedBody.error.flatten() }, 400);
    const body = parsedBody.data;
    const source = body.source as "recording" | "tts" | "upload";
    const generateOnly = body.generate_only === true;
    if (body.preview_only && (!generateOnly || source !== 'tts' || (body.text?.length ?? 0) > 200)) return json({ error: 'invalid_preview' }, 400);
    const includeWhatsapp = body.include_whatsapp === true;
    const leads = (body.leads ?? []) as Array<{ id?: string; phone: string }>;
    if (!generateOnly && !leads.length) return json({ error: "no_leads" }, 400);

    // 1. Resolve audio URL (upload bytes, or generate via TTS)
    let audioUrl: string | null = body.audio_url ?? null;
    let audioPath: string | null = null;
    let finalScript = '';
    stage = 'resolve_audio';
    if (audioUrl) {
      const parsed = new URL(audioUrl);
      const prefix = `/storage/v1/object/sign/ivr-audio/${workspaceId}/`;
      if (parsed.origin !== new URL(url).origin || !parsed.pathname.startsWith(prefix)) return json({ error: 'audio_not_in_workspace', stage, audio_url: redactUrl(audioUrl) }, 403);
      audioPath = decodeURIComponent(parsed.pathname.slice('/storage/v1/object/sign/ivr-audio/'.length));
      const { data: scriptFile } = await admin.storage.from('ivr-audio').download(`${audioPath}.json`);
      if (scriptFile) {
        const metadata = JSON.parse(await scriptFile.text());
        if (metadata.workspace_owner_id === workspaceId && metadata.created_by === user.id) finalScript = String(metadata.text ?? '');
      }
    }
    if (!audioUrl) {
      let bytes: Uint8Array | null = null;
      let ext = "mp3";
      if (source === "tts") {
        const text = String(body.text ?? "").trim();
        const voiceId = String(body.voice_id ?? IVR_DEFAULT_VOICES[0].voice_id);
        if (!text) return json({ error: "missing_text" }, 400);
        const { data: voices } = await admin.from('cloned_voices').select('voice_id, workspace_owner_id').eq('workspace_owner_id', workspaceId);
        if (!canUseIvrVoice(voiceId, workspaceId, voices ?? [])) return json({ error: 'voice_not_in_workspace' }, 403);
        const elevenKey = await resolveElevenLabsKey(admin, workspaceId);
        if (!elevenKey) return json({ error: "missing_elevenlabs_api_key", stage }, 500);
        stage = 'elevenlabs_tts';
        try { bytes = await generateTts(text, voiceId, elevenKey); }
        catch (e: any) { return json({ error: 'elevenlabs_failed', stage, detail: String(e?.message ?? e).slice(0, 1000), voice_id: voiceId }, 502); }
        if (body.preview_only) return new Response(bytes, { headers: { ...corsHeaders, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store' } });
        finalScript = text;
      } else if (body.audio_b64) {
        bytes = b64decode(body.audio_b64);
        if (!looksLikeAudio(bytes)) return json({ error: 'invalid_audio_file' }, 400);
        ext = (body.ext as string) || (source === "recording" ? "webm" : "mp3");
      } else {
        return json({ error: "missing_audio" }, 400);
      }
      stage = 'upload_audio';
      const path = `${workspaceId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
      audioPath = path;
      const contentType = ext === "mp3" ? "audio/mpeg" : ext === "wav" ? "audio/wav" : ext === "m4a" ? "audio/mp4" : "audio/webm";
      const bucket = "ivr-audio";
      let upErr = (await admin.storage.from(bucket).upload(path, bytes, { contentType, upsert: false })).error;
      if (upErr && /not.?found|does not exist/i.test(upErr.message || "")) {
        // Auto-heal: bucket missing, create on the fly then retry once
        try { await admin.storage.createBucket(bucket, { public: false }); } catch (_) { /* ignore */ }
        upErr = (await admin.storage.from(bucket).upload(path, bytes, { contentType, upsert: false })).error;
      }
      if (upErr) return json({ error: "upload_failed", stage, detail: upErr.message }, 500);
      if (finalScript) {
        const { error: metadataError } = await admin.storage.from(bucket).upload(`${path}.json`, new Blob([JSON.stringify({ text: finalScript, created_by: user.id, workspace_owner_id: workspaceId })], { type: 'application/json' }));
        if (metadataError) console.error('[ivr-broadcast] script metadata save failed:', metadataError.message);
      }
      // Use signed URL (long expiry) — bucket is private but Twilio <Play> and <audio> need a fetchable URL
      const SEVEN_DAYS = 60 * 60 * 24 * 7;
      const { data: signed, error: signErr } = await admin.storage.from(bucket).createSignedUrl(path, SEVEN_DAYS);
      if (signErr || !signed?.signedUrl) return json({ error: "sign_failed", stage, detail: signErr?.message }, 500);
      audioUrl = signed.signedUrl;
    }

    // Generate-only mode: return the audio URL without dialing.
    if (generateOnly) {
      return json({ ok: 0, failed: 0, total: 0, audio_url: audioUrl });
    }



    stage = 'verify_audio_url';
    const reach = await checkAudioReachable(audioUrl!);
    console.log('[ivr-broadcast] audio check', redactUrl(audioUrl), JSON.stringify(reach));
    if (!reach.ok) return json({ error: 'audio_url_unreachable', stage, audio_url: redactUrl(audioUrl), ...reach }, 422);

    stage = 'load_twilio';
    // 2. Load platform Twilio credentials (Super Admin → platform credentials: SID:Token[:From]).
    const { data: twCfg, error: twErr } = await admin
      .from("api_configs")
      .select("api_key, is_active")
      .eq("service_name", "Twilio")
      .maybeSingle();
    if (twErr) console.error('[ivr-broadcast] twilio config read failed:', twErr.message);
    const [twSid, twToken, cfgNumber] = String(twCfg?.is_active ? twCfg?.api_key ?? "" : "").split(":").map((x) => x.trim());
    if (!twSid || !twToken) {
      return json({ error: "twilio_not_configured", stage, detail: twCfg ? "inactive_or_incomplete" : "missing" }, 400);
    }
    let twNumber = cfgNumber || Deno.env.get("TWILIO_PHONE_NUMBER") || "";
    if (!twNumber) {
      const nr = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twSid}/IncomingPhoneNumbers.json?PageSize=1`, {
        headers: { Authorization: "Basic " + b64encode(`${twSid}:${twToken}`) },
      });
      const body = await nr.text();
      if (!nr.ok) {
        console.error(`[ivr-broadcast] twilio number lookup failed ${nr.status}:`, body.slice(0, 1000));
        return json({ error: "twilio_auth_failed", stage, status: nr.status, detail: body.slice(0, 300) }, 400);
      }
      try { twNumber = JSON.parse(body)?.incoming_phone_numbers?.[0]?.phone_number ?? ""; } catch { /* ignore */ }
      if (!twNumber) return json({ error: "twilio_no_phone_number", stage }, 400);
    }

    stage = 'resolve_leads';
    // Resolve phone-only recipients under workspace RLS; retain safe reasons for
    // resolution failures and never dial an unverified selected ID/phone pair.
    const resolvedLeads = [];
    for (const l of leads) resolvedLeads.push(await resolveIvrRecipient(l, async (id, variants) => {
      let query = userClient.from('leads').select('id, phone_number').eq('workspace_owner_id', workspaceId);
      query = id ? query.eq('id', id) : query.in('phone_number', variants);
      const { data, error } = await query.limit(1).maybeSingle();
      if (error) console.error('[ivr-broadcast] lead lookup failed', { code: error.code });
      return error ? { error: 'lookup' } : { id: data?.id, phone: data?.phone_number };
    }, async () => {
      // Calls go only to existing leads of this workspace; arbitrary numbers are never added and dialled.
      return { error: 'not_in_crm' };
    }));

    stage = 'dial';
    // 3. Dial each lead with inline TwiML <Play>
    const twiml = `<Response><Play>${audioUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</Play></Response>`;
    const auth = "Basic " + b64encode(`${twSid}:${twToken}`);
    let ok = 0, failed = 0;
    let whatsappOk = 0, whatsappFailed = 0;
    const failures: Array<{ phone: string; reason: string }> = [];
    for (const l of resolvedLeads) {
      const to = normE164(l.phone);
      if (!l.error && !/^\+972\d{8,9}$/.test(to)) { failed++; failures.push({ phone: to, reason: 'non_israeli_number' }); continue; }
      if (l.error || !l.id) { failed++; failures.push({ phone: to, reason: l.error ?? 'lead_resolution_failed' }); continue; }
      {
        const { data: lead } = await userClient.from('leads').select('id, phone_number').eq('id', l.id).eq('workspace_owner_id', workspaceId).maybeSingle();
        if (!lead || normE164(lead.phone_number) !== to) { failed++; failures.push({ phone: to, reason: 'lead_not_in_workspace_or_phone_mismatch' }); continue; }
      }
      try {
        const params = new URLSearchParams({ To: to, From: twNumber, Twiml: twiml });
        const r = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twSid}/Calls.json`,
          { method: "POST", headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" }, body: params },
        );
        if (!r.ok) {
          failed++;
          const tx = await r.text();
          console.error(`[ivr-broadcast] twilio call failed ${r.status} to=${to.slice(0, 6)}***:`, tx.slice(0, 1500));
          let twMsg = tx.slice(0, 300);
          try { const j = JSON.parse(tx); twMsg = `${j.code ?? ''} ${j.message ?? twMsg}`.trim(); } catch { /* raw text */ }
          failures.push({ phone: to, reason: `twilio_${r.status}: ${twMsg}` });
        } else {
          ok++;
        }
      } catch (e: any) {
        failed++;
        console.error('[ivr-broadcast] twilio network error', e);
        failures.push({ phone: to, reason: `twilio_network: ${String(e?.message ?? e)}` });
      }
      if (includeWhatsapp) {
        if (!l.id) { whatsappFailed++; continue; }
        const { data: inbound } = await admin.from('messages').select('id').eq('lead_id', l.id).eq('direction', 'inbound').eq('channel', 'whatsapp').gte('created_at', new Date(Date.now() - 86400000).toISOString()).limit(1);
        if (!inbound?.length) { whatsappFailed++; continue; }
        const { data: sent, error: sendError } = await userClient.functions.invoke('send-whatsapp', { body: { lead_id: l.id, tenant_id: workspaceId, force_official: true, audio_url: audioUrl } });
        if (!sendError && sent?.success) whatsappOk++; else whatsappFailed++;
      }
    }

    if (failures.length) console.error('[ivr-broadcast] failure reasons', failures.slice(0, 20).map(f => f.reason));
    stage = 'finalize';
    let styleLearned = false;
    if (shouldLearnIvrScript(ok, finalScript) && audioPath) {
      const { data: previous } = await admin.from('system_intelligence_kb').select('id').eq('workspace_owner_id', workspaceId).eq('created_by', user.id).contains('metadata', { context: 'ivr_sent_style', audio_path: audioPath }).limit(1);
      if (previous?.length) styleLearned = true;
      else {
        const { error: learningError } = await admin.from('system_intelligence_kb').insert({
          workspace_owner_id: workspaceId, created_by: user.id, actor_role: 'system', source: 'approval', signal: 'positive',
          rule_text: ivrScriptStyle(finalScript), raw_input: finalScript, weight: 1, is_active: true,
          metadata: { context: 'ivr_sent_style', audio_path: audioPath },
        });
        styleLearned = !learningError;
        if (learningError) console.error('[ivr-broadcast] style learning failed:', learningError.message);
      }
    }
    return json({ ok, failed, whatsapp_ok: whatsappOk, whatsapp_failed: whatsappFailed, total: leads.length, audio_url: audioUrl, ...(ok === 0 && failed > 0 ? { error: 'all_calls_failed', stage: 'dial' } : {}), style_learned: styleLearned, failures: failures.slice(0, 5) });
  } catch (e: any) {
    console.error(`[ivr-broadcast] fatal at stage=${stage}`, e?.stack ?? e);
    return json({ error: 'internal_error', stage, detail: String(e?.message ?? e) }, 500);
  }
});
