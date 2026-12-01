/**
 * resend-inbound-webhook
 * ──────────────────────
 * Public endpoint for Resend's Inbound Email webhook. Receives replies to
 * the broker's mailbox, resolves the sender to an existing RZ lead by email
 * (workspace-wide), and writes the reply into public.messages as an inbound
 * `email` message so it appears in the unified inbox.
 *
 * No JWT (public endpoint). Optionally protected by RESEND_WEBHOOK_SECRET
 * forwarded via x-webhook-secret header.
 *
 * RZ adaptation: writes lead_id (not voter_id) and resolves leads workspace-
 * wide (no MAILBOX_TO_OWNER_EMAIL hardcoding — RZ is a single workspace).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { outreachReply } from '../_shared/brokerOutreachReply.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret, svix-id, svix-signature, svix-timestamp",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WEBHOOK_SECRET = Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "";
const SIGNING_SECRET = Deno.env.get("RESEND_INBOUND_SIGNING_SECRET") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const MAIL_DOMAIN = "realtyz.co.il";
const JOIN_MAILBOX = (Deno.env.get("RESEND_FROM_EMAIL") || "join@toraff.co.il").toLowerCase();
const FORWARD_TO = Deno.env.get("JOIN_FORWARD_TO") || "sgalili@gmail.com";

// Forwards mail received at the join@ mailbox to the owner's personal inbox.
async function forwardJoinMail(from: string, subject: string, text: string, html: string) {
  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key || !RESEND_API_KEY) return;
  const r = await fetch("https://connector-gateway.lovable.dev/resend/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "X-Connection-Api-Key": RESEND_API_KEY },
    body: JSON.stringify({ from: `TORAFF <${JOIN_MAILBOX}>`, to: [FORWARD_TO], reply_to: from, subject: `Fwd: ${(subject || "(ללא נושא)").replace(/[\r\n]+/g, " ").slice(0, 200)} — ${from.replace(/[\r\n]+/g, " ").slice(0, 200)}`, text: (text || (html ? stripHtml(html) : "") || "(הודעה ריקה)").slice(0, 100_000) }),
  });
  if (!r.ok) console.error("[resend-inbound] forward failed", r.status, await r.text());
}

// Svix-style signature check used by Resend webhooks.
async function verifySvix(raw: string, h: Headers): Promise<boolean> {
  const id = h.get("svix-id"), ts = h.get("svix-timestamp"), sig = h.get("svix-signature");
  if (!id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 600) return false;
  const keyB64 = SIGNING_SECRET.replace(/^whsec_/, "");
  const keyBytes = Uint8Array.from(atob(keyB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${raw}`)));
  const expected = btoa(String.fromCharCode(...mac));
  return sig.split(" ").some((part) => part.split(",")[1] === expected);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function extractEmail(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") {
    const m = value.match(/<([^>]+)>/);
    return (m ? m[1] : value).trim().toLowerCase();
  }
  if (Array.isArray(value)) return extractEmail(value[0]);
  if (typeof value === "object") {
    const v: any = value;
    return String(v.email ?? v.address ?? "").trim().toLowerCase();
  }
  return "";
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripQuotedReply(text: string): string {
  if (!text) return "";
  const markers = [
    /\n[-]{2,}\s*Original Message\s*[-]{2,}/i,
    /\nOn .+ wrote:\s*$/m,
    /\nבתאריך .+ כתב\/ה:?/,
    /\n>+\s/,
  ];
  let out = text;
  for (const re of markers) {
    const m = out.match(re);
    if (m && m.index !== undefined) out = out.slice(0, m.index);
  }
  return out.trim();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const rawBody = await req.text();
  const hasSvix = !!req.headers.get("svix-signature");
  if (hasSvix && SIGNING_SECRET) {
    if (!(await verifySvix(rawBody, req.headers))) return json({ error: "bad_signature" }, 401);
  } else {
    // Fail closed: unsigned mail is rejected unless the shared secret matches.
    const provided = req.headers.get("x-webhook-secret") ?? "";
    if (!WEBHOOK_SECRET || provided !== WEBHOOK_SECRET) return json({ error: "unauthorized" }, 401);
  }

  let payload: any = {};
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  try {
    if (ct.includes("application/json") || rawBody.trim().startsWith("{")) {
      payload = JSON.parse(rawBody);
    } else if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
      payload = Object.fromEntries(new URLSearchParams(rawBody).entries());
    } else {
      payload = { text: rawBody };
    }
  } catch {
    return json({ error: "invalid_payload" }, 400);
  }

  let data = payload?.data ?? payload ?? {};
  // Resend "email.received" events carry metadata only; fetch the full message.
  if (payload?.type === "email.received" && data?.email_id && RESEND_API_KEY) {
    try {
      const r = await fetch(`https://connector-gateway.lovable.dev/resend/emails/receiving/${data.email_id}`, {
        headers: { Authorization: `Bearer ${Deno.env.get("LOVABLE_API_KEY") ?? ""}`, "X-Connection-Api-Key": RESEND_API_KEY },
      });
      if (r.ok) data = { ...data, ...(await r.json()) };
      else console.error("[resend-inbound] fetch body failed", r.status, await r.text());
    } catch (e) { console.error("[resend-inbound] fetch body error", e); }
  }
  const fromEmail = extractEmail(
    data.from ?? data.From ?? data.sender ?? data?.envelope?.from ??
    data?.FromFull?.Email ?? data?.headers?.From,
  );
  // Pick the recipient on our domain (there may be several To/Cc addresses).
  const allTo: unknown[] = [data.to, data.cc, data.To, data.recipient, data?.envelope?.to]
    .flatMap((v) => (Array.isArray(v) ? v : v ? [v] : []));
  const toEmail =
    allTo.map(extractEmail).find((e) => e.endsWith(`@${MAIL_DOMAIN}`)) ??
    extractEmail(data.to ?? data.To ?? data?.headers?.To);
  const subject = String(data.subject ?? data.Subject ?? data?.headers?.Subject ?? "").trim();
  const rawText = String(
    data.text ?? data["body-plain"] ?? data.plain ?? data.TextBody ?? data?.body?.plain ?? "",
  ).trim();
  const html = String(
    data.html ?? data["body-html"] ?? data.HtmlBody ?? data?.body?.html ?? "",
  ).trim();
  const messageId = String(
    data.message_id ?? data["Message-Id"] ?? data["message-id"] ??
    data.MessageID ?? data.email_id ?? data.id ?? payload?.message_id ?? "",
  ).trim();

  const bodyText = stripQuotedReply(rawText || (html ? stripHtml(html) : ""));
  if (!fromEmail) return json({ error: "missing_from", payload_keys: Object.keys(data) }, 400);

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const isJoinMail = allTo.map(extractEmail).includes(JOIN_MAILBOX);
  // Signed/secret-verified Resend receipt, exact saved sender, separately enrolled journey only.
  if(isJoinMail&&messageId&&outreachReply(bodyText)!=='unknown'){
    const {data:profiles,error:pe}=await supabase.from('profiles').select('id').eq('email',fromEmail).limit(2);
    if(pe)return json({error:'outreach_sender_lookup_failed'},500);
    if(profiles?.length===1){
      const {data:j,error:je}=await supabase.from('broker_outreach_journeys').select('broker_id').eq('broker_id',profiles[0].id).eq('outreach_channel','email').eq('enabled',true).not('outreach_message_id','is',null).maybeSingle();
      if(je)return json({error:'outreach_journey_lookup_failed'},500);
      if(j){
        const response=await fetch(`${Deno.env.get('BROKER_OUTREACH_APP_URL')??'https://toraff.co.il'}/api/public/broker-outreach/email-reply`,{method:'POST',headers:{Authorization:`Bearer ${SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({email:fromEmail,messageId,text:bodyText.slice(0,4000)}),signal:AbortSignal.timeout(50000)});
        if(!response.ok)return json({error:'outreach_reply_processing_failed'},500);
      }
    }
  }

  // Resolve broker by the recipient mailbox prefix: <prefix>@realtyz.co.il
  let matchedBrokerUserId: string | null = null;
  if (toEmail) {
    const prefix = toEmail.split("@")[0]?.toLowerCase() ?? "";
    if (prefix && toEmail.endsWith(`@${MAIL_DOMAIN}`) && prefix !== "info") {
      const { data: brokerRow } = await supabase
        .from("profiles").select("id").eq("email_alias", prefix).maybeSingle();
      matchedBrokerUserId = (brokerRow as any)?.id ?? null;
    }
  }

  // Idempotency: Resend may retry the same event.
  if (messageId) {
    const { data: dup } = await supabase.from("inbound_emails_log")
      .select("id").eq("provider_message_id", messageId).limit(1).maybeSingle();
    if (dup) return json({ ok: true, duplicate: true });
  }
  if (isJoinMail) await forwardJoinMail(fromEmail, subject, rawText, html);

  // Strict workspace isolation: only match contacts inside the mailbox's workspace.
  // Mail to info@ or an unknown alias is logged but never attached to any workspace.
  let leadId: string | null = null;
  if (matchedBrokerUserId) {
    const { data: leadRow } = await supabase
      .from("leads")
      .select("id")
      .eq("workspace_owner_id", matchedBrokerUserId)
      .ilike("email", fromEmail)
      .limit(1)
      .maybeSingle();
    leadId = (leadRow as any)?.id ?? null;
  }

  // Always log to inbound_emails_log for traceability
  await supabase.from("inbound_emails_log").insert({
    from_email: fromEmail,
    to_email: toEmail || null,
    subject: subject || null,
    body_text: bodyText || null,
    provider: "resend",
    provider_message_id: messageId || null,
    matched_lead_id: leadId,
    matched_broker_user_id: matchedBrokerUserId,
    status: leadId ? "matched" : "unmatched",
    raw_payload: { ...data, html: undefined, raw: undefined } ?? null,
  });

  if (!leadId) {
    console.warn(`[resend-inbound] no lead matches sender ${fromEmail}`);
    return json({ ok: true, skipped: "no_lead_match", from: fromEmail }, 202);
  }

  const content = (subject ? `[${subject}]\n\n` : "") + (bodyText || "(הודעת מייל ריקה)");

  const { error: insertError, data: inserted } = await supabase
    .from("messages")
    .insert({
      lead_id: leadId,
      sender_type: "voter",
      direction: "inbound",
      channel: "email",
      platform: "email",
      content,
      metadata: {
        source: "resend_inbound_webhook",
        provider: "resend",
        provider_message_id: messageId || null,
        from: fromEmail,
        to: toEmail,
        subject,
      },
    })
    .select("id")
    .single();

  if (insertError) {
    console.error("[resend-inbound] insert failed:", insertError);
    return json({ error: "insert_failed", detail: insertError.message }, 500);
  }

  // Bump lead's last_interaction_at if column exists (best-effort)
  try {
    await supabase
      .from("leads")
      .update({ last_interaction_at: new Date().toISOString() })
      .eq("id", leadId);
  } catch { /* ignore */ }

  return json({ ok: true, message_id: inserted?.id, lead_id: leadId });
});
