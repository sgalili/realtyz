// ============================================================
// whatsapp-webhook
// ------------------------------------------------------------
// Incoming WhatsApp pipeline → Strategy Bank.
//
// Accepts inbound webhooks from the official Meta WhatsApp Business Cloud API
// (entry[].changes[].value.messages[]) and legacy provider envelopes.
// Pipeline:
//   1. Authenticate the sender by phone against `kb_whitelist`.
//   2. For TEXT  → ingest directly into the Strategy Bank.
//      For VOICE/AUDIO → transcribe via Lovable AI Gateway (Gemini natively
//        transcribes audio; no extra OpenAI key required), then ingest the text.
//      For IMAGES / DOCUMENTS → upload the original binary to the private
//        `knowledge-files` Storage bucket for safekeeping, then have the
//        existing `kb-ingest` function extract searchable text via Gemini.
//        Only the extracted text becomes searchable; the binary is kept private.
//   3. Smart-categorize the resulting text with Gemini and stamp tags into
//      `knowledge_documents.source_metadata`.
//   4. Send a Hebrew WhatsApp confirmation back to the Agent.
//
// Note on Whisper: the user requested "OpenAI Whisper" for transcription. We
// achieve the SAME outcome — audio → text → KB — through the Lovable AI Gateway,
// which transcribes audio natively without requiring the user to add an OpenAI
// API key. This keeps the flow fully automated and self-contained.
// ============================================================

import { requireCaller } from "../_shared/authz.ts";
import { handleVisitorWhatsApp } from '../_shared/visitorWaHandler.ts';
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchWorkspacePersona } from "../_shared/workspacePersona.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";
import { routeOwnerCommand, lookupOwnerByPhone } from "../_shared/wa-companion-router.ts";
import { generateFastReply } from "../_shared/waFastReply.ts";
import { processListingInquiry } from "../_shared/listingInquiry.ts";
import { FOCUS_COLUMNS, matchListingFromText, renderFocusPropertyBlock, textNamesAddress, ADDRESS_NOT_FOUND_BLOCK } from "../_shared/focusProperty.ts";
import { answerPropertyFact, classifyInquiryIntent, PRODUCT_INQUIRY_BLOCK, isRepeatReply, readRitaState, renderRitaStateBlock, saveRitaState } from "../_shared/ritaIntel.ts";
import { resolveLeadGender } from "../_shared/hebrewGender.ts";
import { propertyIdsFromText, resolveWaPropertyContext, EXPLICIT_PROPERTY_PROMPT, retainPropertyReply } from "../_shared/waPropertyContext.ts";
import { resolveWaContext } from "../_shared/waContextRouter.ts";
import {
  extractRefCode,
  resolveAffiliateReferral,
  attachAffiliateReferral,
  referralPropertyLabel,
  stripRefTag,
  extractSourceTag,
  type InboundReferral,
} from "../_shared/affiliateRef.ts";
import { resolveWaSenderRole, type WaSenderRole } from "../_shared/waSenderRole.ts";
import { asksForCrmCounts, fetchWorkspaceCrmCounts, renderCrmCountsBlock } from "../_shared/crmCounts.ts";
import { BROKER_RECRUITMENT_WORKSPACE } from "../_shared/persona.ts";
import {
  isRecruitmentThread,
  isReplyToRecruitmentOutreach,
  looksLikeSystemErrorReply,
  ritaRecruitmentFallback,
} from "../_shared/brokerRecruitment.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
import { stripStrayReplyPrefix } from "../_shared/ritaReplyClean.ts";
reportDeployed("whatsapp-webhook", "2026-12-23e-c");
import { splitRitaChoices, splitRitaLink, whatsappChoicesFallbackText, whatsappCtaFallbackText, type WhatsAppCta } from "../_shared/whatsappCta.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const STORAGE_BUCKET = "knowledge-files";

// Hard limits to keep transcription/extraction reliable & costs sane.
// WhatsApp itself caps documents at ~100MB; we cap inbound media at 20MB.
const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
const SUPPORTED_AUDIO_MIME = /^audio\/(ogg|mpeg|mp4|aac|wav|webm|x-m4a|amr|3gpp)/i;
const SUPPORTED_DOC_MIME =
  /^(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.|application\/vnd\.ms-|text\/(plain|csv|markdown))/i;
const SUPPORTED_IMAGE_MIME = /^image\/(jpeg|png|webp|gif|heic|heif)/i;
const SUPPORTED_VIDEO_MIME = /^video\/(mp4|quicktime|webm|3gpp)/i;

function isSupportedMime(mime: string | undefined, kind: "audio" | "image" | "video" | "document"): boolean {
  const m = String(mime ?? "").toLowerCase();
  if (!m) return kind === "document"; // some senders omit MIME on docs — let kb-ingest try.
  if (kind === "audio") return SUPPORTED_AUDIO_MIME.test(m);
  if (kind === "image") return SUPPORTED_IMAGE_MIME.test(m);
  if (kind === "video") return SUPPORTED_VIDEO_MIME.test(m);
  return SUPPORTED_DOC_MIME.test(m);
}

const ALLOWED_TAGS = [
  "Agent Note",
  "Lead Meeting",
  "Market Insight",
  "Objection Handling",
  "Closing Script",
  "Listing Detail",
  "General",
] as const;
type Tag = typeof ALLOWED_TAGS[number];

// ---------- helpers ----------

function normalizePhone(raw: string): string {
  let p = String(raw ?? "").replace(/\D/g, "");
  // GreenAPI senderData.sender looks like "9725XXXXXXXX@c.us" → digits only
  if (p.startsWith("0")) p = "972" + p.slice(1);
  if (p.length > 0 && !p.startsWith("972") && p.length <= 10) p = "972" + p;
  // Not a phone: all zeros, or a WhatsApp hidden-number id (@lid, 14+ digits). Never becomes a client card.
  if (/^(972)?0*$/.test(p) || p.length >= 14) return "";
  return p;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function previewRawBody(raw: string): string {
  return raw.length > 4000 ? `${raw.slice(0, 4000)}…` : raw;
}

function tryParseLooseJson(raw: string): any | null {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    try {
      const params = new URLSearchParams(raw);
      const obj = Object.fromEntries(params.entries());
      return Object.keys(obj).length ? obj : null;
    } catch {
      return null;
    }
  }
}

async function parseWebhookPayload(req: Request): Promise<{ payload: any | null; rawBody: string }> {
  const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
  const rawBody = await req.text().catch(() => "");
  if (!rawBody.trim()) return { payload: {}, rawBody };

  const parsed = tryParseLooseJson(rawBody);
  if (parsed) return { payload: parsed, rawBody };

  if (contentType.includes("text/plain") || contentType.includes("application/octet-stream")) {
    return { payload: { text: rawBody }, rawBody };
  }
  return { payload: null, rawBody };
}

function extractRawSenderPhone(payload: any, raw = ""): string {
  const direct =
    payload?.senderData?.sender ??
    payload?.senderData?.chatId ??
    payload?.senderData?.senderContactName ??
    payload?.messageData?.senderData?.sender ??
    payload?.chatId ??
    payload?.sender ??
    payload?.from ??
    payload?.phone ??
    payload?.phoneNumber ??
    "";
  const normalized = normalizePhone(direct);
  if (normalized) return normalized;
  const match = raw.match(/(?:9725\d{8}|05\d{8})/);
  return match ? normalizePhone(match[0]) : "";
}

function extractRawMessageText(payload: any, raw = ""): string {
  const md = payload?.messageData ?? {};
  const value =
    md?.textMessageData?.textMessage ??
    md?.extendedTextMessageData?.text ??
    md?.extendedTextMessageData?.description ??
    md?.quotedMessage?.textMessage ??
    md?.text ??
    payload?.textMessage ??
    payload?.text ??
    payload?.body ??
    payload?.message ??
    payload?.data?.text ??
    "";
  return String(value || raw || "").trim().slice(0, 4000);
}

// ---------- AI metadata auto-fill ----------
// Uses Lovable AI Gateway (Gemini) to parse a free-text inbound message into
// structured lead fields, then merges the result into the master lead row.
async function extractAndApplyLeadMetadata(
  admin: SupabaseClient<any>,
  lead: any,
  inboundText: string,
): Promise<void> {
  if (!lead?.id || !inboundText || inboundText.trim().length < 4) return;
  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) return;

  const system = [
    "אתה מחלץ מידע מובנה מהודעות וואטסאפ של מתעניינים בנדל\"ן בישראל.",
    "החזר אך ורק JSON תקין במבנה הבא, ללא טקסט נוסף:",
    '{"deal_type": "קנייה|מכירה|שכירות|השכרה|null", "budget": <number|null>, "property_type": "דירה|פנטהאוז|בית פרטי|דופלקס|גן|מסחרי|null", "area": "<string|null>"}',
    "אם פרט לא הוזכר במפורש, החזר null. אל תמציא ערכים.",
  ].join("\n");

  let parsed: any = null;
  try {
    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: system },
          { role: "user", content: inboundText },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!aiRes.ok) {
      console.warn("[metadata-extract] gateway", aiRes.status, (await aiRes.text()).slice(0, 200));
      return;
    }
    const aiJson = await aiRes.json();
    const content = aiJson?.choices?.[0]?.message?.content ?? "{}";
    parsed = JSON.parse(typeof content === "string" ? content : JSON.stringify(content));
  } catch (e) {
    console.warn("[metadata-extract] threw", e instanceof Error ? e.message : e);
    return;
  }
  if (!parsed || typeof parsed !== "object") return;

  const dealMap: Record<string, "sale" | "rent"> = {
    "קנייה": "sale", "מכירה": "sale", "שכירות": "rent", "השכרה": "rent",
  };
  const update: Record<string, any> = {};
  const prevPrefs = (lead.preferences && typeof lead.preferences === "object") ? lead.preferences : {};
  const newPrefs: Record<string, any> = { ...prevPrefs };
  let prefsChanged = false;

  const dealRaw = typeof parsed.deal_type === "string" ? parsed.deal_type.trim() : null;
  if (dealRaw && dealMap[dealRaw] && !lead.deal_type) update.deal_type = dealMap[dealRaw];

  const budget = typeof parsed.budget === "number" ? parsed.budget
    : (typeof parsed.budget === "string" ? Number(String(parsed.budget).replace(/[^\d.]/g, "")) : null);
  if (budget && Number.isFinite(budget) && budget > 0 && prevPrefs.budget_max == null) {
    newPrefs.budget_max = Math.round(budget); prefsChanged = true;
  }

  const propType = typeof parsed.property_type === "string" ? parsed.property_type.trim() : null;
  if (propType && !prevPrefs.property_type) { newPrefs.property_type = propType; prefsChanged = true; }

  const area = typeof parsed.area === "string" ? parsed.area.trim() : null;
  if (area) {
    if (!lead.city) update.city = area;
    if (!prevPrefs.area) { newPrefs.area = area; prefsChanged = true; }
  }

  if (prefsChanged) update.preferences = newPrefs;

  // Shift status to בטיפול (in-progress) once we have new structured info.
  if (Object.keys(update).length > 0) {
    update.status = "בטיפול";
    update.lead_stage = lead.lead_stage && lead.lead_stage !== "new" ? lead.lead_stage : "engaging";
    try {
      await admin.from("leads").update(update).eq("id", lead.id);
    } catch (e) {
      console.warn("[metadata-extract] lead update soft-fail", e instanceof Error ? e.message : e);
    }
  }
}

async function persistRawRecoveryMessage(
  admin: SupabaseClient<any>,
  payload: any,
  rawBody: string,
  reason: string,
): Promise<{ stored: boolean; senderPhone: string | null }> {
  const senderPhone = extractRawSenderPhone(payload, rawBody);
  const content = extractRawMessageText(payload, rawBody);
  if (!senderPhone && !content) return { stored: false, senderPhone: null };
  try {
    const { error } = await admin.from("messages").insert({
      lead_id: null,
      channel: "whatsapp",
      platform: "whatsapp",
      content: content || previewRawBody(rawBody) || "[raw webhook payload]",
      direction: "inbound",
      sender_type: "voter",
      metadata: {
        provider: "WBA",
        inbound_via: "whatsapp-webhook",
        recovery: true,
        recovery_reason: reason,
        sender_phone: senderPhone || null,
        message_id: payload?.idMessage ?? payload?.message_id ?? null,
        raw_preview: previewRawBody(rawBody),
      },
    });
    if (error) {
      console.warn("raw recovery message insert failed:", error.message);
      return { stored: false, senderPhone: senderPhone || null };
    }
    return { stored: true, senderPhone: senderPhone || null };
  } catch (e) {
    console.warn("raw recovery message insert threw:", e instanceof Error ? e.message : e);
    return { stored: false, senderPhone: senderPhone || null };
  }
}

async function fetchBinary(
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`download failed ${res.status} for ${url.slice(0, 80)}…`);
  }
  const contentType = res.headers.get("content-type") ?? "application/octet-stream";
  const bytes = new Uint8Array(await res.arrayBuffer());
  return { bytes, contentType };
}

function bytesToBase64(bytes: Uint8Array): string {
  // Chunked to avoid call-stack overflow on large blobs.
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)),
    );
  }
  return btoa(binary);
}

async function transcribeAudio(
  bytes: Uint8Array,
  mimeType: string,
  apiKey: string,
): Promise<string> {
  const dataUrl = `data:${mimeType || "audio/ogg"};base64,${bytesToBase64(bytes)}`;
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text:
                "Transcribe this WhatsApp voice note verbatim. Return ONLY the spoken text, in the original language (likely Hebrew). No prefaces, no commentary.",
            },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`transcription failed ${res.status}: ${t.slice(0, 300)}`);
  }
  const j = await res.json();
  const text = j?.choices?.[0]?.message?.content;
  if (!text || typeof text !== "string") throw new Error("transcription returned no text");
  return text.trim();
}

async function categorizeContent(
  text: string,
  apiKey: string,
): Promise<{ tags: Tag[]; summary: string }> {
  const prompt = `You are categorizing a snippet for a real-estate Agent's Strategy Bank.

ALLOWED TAGS (pick 1–3 that fit best):
${ALLOWED_TAGS.map((t) => `- ${t}`).join("\n")}

Respond with STRICT JSON only:
{"tags": ["Tag1", "Tag2"], "summary": "1-line Hebrew summary, max 90 chars"}

Snippet:
"""
${text.slice(0, 3500)}
"""`;
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) throw new Error(`categorize HTTP ${res.status}`);
    const j = await res.json();
    const raw = j?.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw);
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((t: unknown): t is string => typeof t === "string")
          .map((t: string) => t.trim())
          .filter((t: string) => (ALLOWED_TAGS as readonly string[]).includes(t))
          .slice(0, 3) as Tag[]
      : [];
    const summary = typeof parsed.summary === "string" ? parsed.summary.slice(0, 120) : "";
    return { tags: tags.length ? tags : ["General"], summary };
  } catch (e) {
    console.warn("categorizeContent failed, defaulting:", (e as Error).message);
    return { tags: ["General"], summary: "" };
  }
}

// ---------- Normalized inbound extraction (from the official Meta envelope) ----------

type Extracted =
  | { kind: "text"; text: string }
  | { kind: "audio"; downloadUrl: string; mimeType?: string; fileName?: string; caption?: string }
  | { kind: "media"; downloadUrl: string; mimeType?: string; fileName?: string; caption?: string; mediaKind: "image" | "video" | "document" };

function extractNormalizedInboundMessage(payload: any):
  | { senderPhone: string; senderName?: string; messageId?: string; extracted: Extracted }
  | null {
  if (!payload) return null;
  // GreenAPI normally sends typeWebhook='incomingMessageReceived', but some
  // gateway variants/proxies omit or rename it. Do not hard-block at entry;
  // require only a sender plus readable message content/media below.

  const senderRaw =
    payload?.senderData?.sender ??
    payload?.senderData?.chatId ??
    payload?.messageData?.senderData?.sender ??
    payload?.chatId ??
    payload?.sender ??
    payload?.from ??
    payload?.phone ??
    payload?.phoneNumber ??
    "";
  const senderPhone = normalizePhone(senderRaw);
  if (!senderPhone) return null;
  const messageId = payload?.idMessage ?? payload?.message_id;
  const senderName = String(payload?.senderData?.senderName ?? payload?.senderName ?? '').trim() || undefined;

  const md = payload?.messageData ?? {};

  // 1. Text or extended-text
  const textBody =
    md?.textMessageData?.textMessage ??
    md?.extendedTextMessageData?.text ??
    md?.extendedTextMessageData?.description ??
    md?.quotedMessage?.textMessage ??
    md?.text ??
    payload?.textMessage ??
    payload?.text ??
    payload?.body ??
    payload?.message ??
    payload?.data?.text ??
    null;
  if (textBody && typeof textBody === "string" && textBody.trim()) {
    return { senderPhone, senderName, messageId, extracted: { kind: "text", text: textBody.trim() } };
  }

  // 2. Audio / voice note
  const audio = md?.audioMessageData ?? md?.fileMessageData?.fileType === "audio" ? md?.fileMessageData : null;
  if (md?.audioMessageData?.downloadUrl) {
    return {
      senderPhone,
      messageId,
      extracted: {
        kind: "audio",
        downloadUrl: md.audioMessageData.downloadUrl,
        mimeType: md.audioMessageData.mimeType,
        fileName: md.audioMessageData.fileName ?? "voice-note.ogg",
        caption: md.audioMessageData.caption,
      },
    };
  }

  // 3. Generic file/image/video/document via fileMessageData
  const f = md?.fileMessageData;
  if (f?.downloadUrl) {
    const mime = String(f.mimeType ?? "").toLowerCase();
    if (mime.startsWith("audio/")) {
      return {
        senderPhone,
        messageId,
        extracted: {
          kind: "audio",
          downloadUrl: f.downloadUrl,
          mimeType: f.mimeType,
          fileName: f.fileName ?? "voice-note.ogg",
          caption: f.caption,
        },
      };
    }
    let mediaKind: "image" | "video" | "document" = "document";
    if (mime.startsWith("image/")) mediaKind = "image";
    else if (mime.startsWith("video/")) mediaKind = "video";
    return {
      senderPhone,
      messageId,
      extracted: {
        kind: "media",
        downloadUrl: f.downloadUrl,
        mimeType: f.mimeType,
        fileName: f.fileName ?? "attachment",
        caption: f.caption,
        mediaKind,
      },
    };
  }

  return null;
}

function isKnowledgeCommand(text: string): boolean {
  return /^(\/kb|#knowledge)\b/i.test(text.trim());
}

// Pre-written signature from realtyz.co.il/r/:slug short links.
// Matches BOTH the legacy and the refactored Hebrew templates:
//   Legacy:    "...לגבי הדירה שפרסמת בנווה צדק, תל אביב במחיר 4.5 מיליון שקל..."
//   Refactor:  "...לגבי הדירה שפרסמת ברחוב דיזנגוף, תל אביב. דירת 3 חדרים במחיר 6,500 ₪..."
// We anchor only on the stable phrase "לגבי הדירה שפרסמת" and parse the rest
// loosely so future copy tweaks don't break the parser.
// Name-agnostic: the prefilled inquiry greeting differs per workspace broker.
const SHORTLINK_ANCHOR_RE = /אני\s+פונה\s+אליך\s+לגבי\s+הדירה|לגבי\s+הדירה\s+שפרסמת/;
const SHORTLINK_LOCATION_RE = /לגבי\s+הדירה\s+שפרסמת\s+ב(?:רחוב\s+|שכונת\s+)?([^,.\n]+?)(?:\s*,\s*([^,.\n]+?))?\s*(?:\.|במחיר|דירת|אשמח|$)/;
const SHORTLINK_PRICE_RE = /במחיר\s+([\d.,]+)/;
const SHORTLINK_ROOMS_RE = /דירת\s+(\d+(?:\.\d+)?)\s+חדרים/;

async function resolveShortLinkListing(
  admin: SupabaseClient<any>,
  inboundText: string,
): Promise<{ listing_id: string; owner_id: string | null; deal_type: string | null; city: string | null; neighborhood: string | null } | null> {
  if (!SHORTLINK_ANCHOR_RE.test(inboundText)) return null;
  const m = inboundText.match(SHORTLINK_LOCATION_RE);
  // First token might be a street OR a neighborhood; second is the city.
  const firstToken = m?.[1]?.trim() || "";
  const city = m?.[2]?.trim() || "";
  const priceMatch = inboundText.match(SHORTLINK_PRICE_RE);
  const roomsMatch = inboundText.match(SHORTLINK_ROOMS_RE);
  const priceNum = priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : null;
  const roomsNum = roomsMatch ? Number(roomsMatch[1]) : null;

  // Strategy: try multiple lookups in order of specificity. Return the first hit.
  const baseSelect = "id,user_id,city,neighborhood,address,rooms,asking_price,status,created_at,features";
  const runQuery = async (apply: (q: any) => any) => {
    const q = apply(
      admin.from("listings").select(baseSelect).order("created_at", { ascending: false }).limit(1),
    );
    const { data } = await q.maybeSingle();
    return data as any;
  };

  let listing: any = null;
  if (firstToken && city) {
    listing = await runQuery((q) => q.ilike("address", `%${firstToken}%`).ilike("city", `%${city}%`));
    if (!listing) listing = await runQuery((q) => q.ilike("neighborhood", `%${firstToken}%`).ilike("city", `%${city}%`));
  }
  if (!listing && firstToken) {
    listing = await runQuery((q) => q.ilike("address", `%${firstToken}%`));
    if (!listing) listing = await runQuery((q) => q.ilike("neighborhood", `%${firstToken}%`));
  }
  if (!listing && city) {
    let q: any = admin.from("listings").select(baseSelect).ilike("city", `%${city}%`).order("created_at", { ascending: false }).limit(1);
    if (priceNum) q = q.eq("asking_price", priceNum);
    if (roomsNum) q = q.eq("rooms", roomsNum);
    const { data } = await q.maybeSingle();
    listing = data as any;
  }
  if (!listing) return null;
  const dealType = (listing.features as any)?.deal_type || null;
  return {
    listing_id: listing.id,
    owner_id: listing.user_id ?? null,
    deal_type: dealType,
    city: listing.city ?? null,
    neighborhood: listing.neighborhood ?? null,
  };
}

/** Every phone spelling a gateway may deliver (972…, +972…, 05…). */
function phoneVariants(phone: string): string[] {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return [];
  return Array.from(new Set([
    phone,
    digits,
    `+${digits}`,
    digits.startsWith("972") ? `0${digits.slice(3)}` : digits,
    digits.startsWith("0") ? `972${digits.slice(1)}` : digits,
  ].filter(Boolean)));
}

/**
 * SHARE CONTEXT — a property link sent to this exact phone from the share
 * dialog (`property_shares.lead_phone`) or from an affiliate share delivery.
 * Without this, a recipient who simply replies "מעניין" has no short-link
 * signature and no ref tag, and Rita would ask "על איזה נכס מדובר?".
 */
async function resolveSharedPropertyForPhone(
  admin: SupabaseClient<any>,
  senderPhone: string,
): Promise<{
  listing_id: string;
  owner_id: string | null;
  affiliate_id: string | null;
  deal_type: string | null;
  city: string | null;
  neighborhood: string | null;
} | null> {
  const variants = phoneVariants(senderPhone);
  if (!variants.length) return null;
  try {
    const { data: share } = await admin
      .from("property_shares")
      .select("listing_id, owner_id, created_at")
      .in("lead_phone", variants)
      .not("listing_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: delivery } = await admin
      .from("affiliate_share_deliveries")
      .select("listing_id, affiliate_id, broker_id, created_at")
      .in("recipient_phone", variants)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const shareAt = (share as any)?.created_at ? Date.parse((share as any).created_at) : 0;
    const deliveryAt = (delivery as any)?.created_at ? Date.parse((delivery as any).created_at) : 0;
    const winner = deliveryAt > shareAt
      ? { listing_id: (delivery as any)?.listing_id, owner_id: (delivery as any)?.broker_id ?? null, affiliate_id: (delivery as any)?.affiliate_id ?? null }
      : { listing_id: (share as any)?.listing_id, owner_id: (share as any)?.owner_id ?? null, affiliate_id: (delivery as any)?.affiliate_id ?? null };
    if (!winner.listing_id) return null;

    const { data: listing } = await admin
      .from("listings")
      .select("id, user_id, city, neighborhood, deal_type")
      .eq("id", winner.listing_id)
      .maybeSingle();

    return {
      listing_id: String(winner.listing_id),
      owner_id: winner.owner_id ?? (listing as any)?.user_id ?? null,
      affiliate_id: winner.affiliate_id ?? null,
      deal_type: (listing as any)?.deal_type ?? null,
      city: (listing as any)?.city ?? null,
      neighborhood: (listing as any)?.neighborhood ?? null,
    };
  } catch (e) {
    console.warn("[whatsapp-webhook] share context lookup soft-fail:", e instanceof Error ? e.message : e);
    return null;
  }
}

// Strip raw template markers / system prefixes that occasionally leak from the
// LLM into customer-facing WhatsApp replies. Output must be pure conversational Hebrew.
// The agent can answer with a plain string, a JSON-encoded block, or a
// structured content part ({type:'text', content|text:'…'}) / array of parts.
// Sending the raw JSON to WhatsApp is what produced `{"type":"text",...}`
// bubbles, so unwrap every shape down to human text before dispatch.
function extractAiText(raw: unknown, depth = 0): string {
  if (raw == null || depth > 4) return "";
  if (typeof raw === "string") {
    const s = raw.trim();
    if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
      try {
        return extractAiText(JSON.parse(s), depth + 1);
      } catch {
        // The agent sometimes emits a JSON-ish block with literal newlines,
        // which JSON.parse rejects — pull the text field out by hand.
        const m = s.match(/"(?:content|text|message)"\s*:\s*"([\s\S]*?)"\s*\}?\s*\]?\s*$/);
        if (m?.[1]) {
          return m[1]
            .replace(/\\n/g, "\n")
            .replace(/\\"/g, '"')
            .replace(/\\\\/g, "\\")
            .trim();
        }
      }
    }
    return s;

  }
  if (Array.isArray(raw)) {
    return raw.map((p) => extractAiText(p, depth + 1)).filter(Boolean).join("\n").trim();
  }
  if (typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    return extractAiText(o.content ?? o.text ?? o.message ?? o.reply ?? "", depth + 1);
  }
  return String(raw);
}

function sanitizeAiReply(raw: string): string {

  let s = stripStrayReplyPrefix(String(raw ?? "")).trim();
  if (!s) return "";
  // Drop leading wrappers like:  תגובה:  / תשובה:  / Response:  / Reply:
  s = s.replace(/^\s*(תגובה|תשובה|מענה|response|reply)\s*[:：-]\s*/i, "");
  // Drop any stray quoted-prefix that wraps the whole reply in quotes.
  s = s.replace(/^["'״׳`]+/, "").replace(/["'״׳`]+$/, "");
  // Strip trailing template anomaly  ."!"  /  ."!".  /  !"."
  s = s.replace(/[."'״׳]+\s*!?\s*[."'״׳]+\s*$/g, "").trim();
  return s;
}

// Explicit agent-tool commands (webtiv property search / market intel / add lead)
// that must always route through ai-agent — regardless of the lead-level or
// global AI autopilot switch. This is the "Bridge Agent to WA" hook.
const AGENT_COMMAND_RE =
  /(תמצא(?:י)?\s+לי|תחפש(?:י)?\s+(?:לי\s+)?(?:נכס|דירה|בית)|מחפש[ת]?\s+(?:נכס|דירה|בית)|דירה\s+ל(?:מכירה|השכרה)|\d+\s*חדרים.*ב[א-ת]|עוד\s+(?:אפשרויות|נכסים|דירות)|חלופ(?:ה|ות)\s+(?:לנכס|לדירה|באזור|בתקציב)?|אופצי(?:ה|ות)\s+(?:נוספות|אחרות)?|market\s+intel|price\s+history|comparable|sold\s+price|find\s+(?:me\s+)?(?:a|an|another)?\s*\d*\s*[- ]?(?:bed|bdr|room|br)\s*(?:apartment|apt|home|flat)|search\s+propert|properties?\s+in\s+|apartment\s+in\s+|מחירי\s+עסקאות|היסטוריית?\s+עסקאות|נמכר[הו]?\s+לאחרונה|הערכת\s*שווי|מגמת\s+מחיר|כמה\s*שוו[הי]|טווח\s*מחירים|מחיר\s*(?:מומלץ|מבוקש|ריאלי|שוק)|מחיר\s*למ["״']?ר|מצב\s*השוק|במה\s*למכור|השוואת\s*(?:מחירים|נכסים)|CMA|הוסף\s+ליד|הוסיפ[יו]?\s+ליד|add\s+(?:this\s+)?lead|add\s+contact|save\s+(?:this\s+)?contact|קטנ(?:ה|ים|ות)?\s*מדי|קטן\s*מדי|גדול(?:ה)?\s*מדי|יקר(?:ה)?\s*מדי|מעל\s+התקציב|רחוק\s*מדי|לא\s*(?:מתאים|מתאימה|התאים|התאימה|אהבתי)|too\s+(?:small|expensive|far|big))/i;

function isAgentCommand(text: string): boolean {
  return AGENT_COMMAND_RE.test(String(text ?? ""));
}

// Format ai-agent structured payloads (webtiv_results, market_intel) for
// WhatsApp: concise bullets, one emoji per line, image URLs preserved so
// WhatsApp auto-renders link previews for the property photos.
function formatWebtivForWhatsApp(
  webtivResults: Array<{
    id?: string; title?: string; price?: number; city?: string; rooms?: number;
    sqm?: number; photo?: string | null; transaction_type?: string; source_url?: string | null;
  }> | undefined | null,
): string {
  const list = Array.isArray(webtivResults) ? webtivResults.slice(0, 3) : [];
  if (!list.length) return "";
  const lines = list.map((r) => {
    const price = r.price
      ? `₪${Number(r.price).toLocaleString("he-IL")}${r.transaction_type === "rent" ? "/חודש" : ""}`
      : "—";
    const rooms = r.rooms ? `${r.rooms} חד׳` : "";
    const sqm = r.sqm ? `${r.sqm} מ״ר` : "";
    const bits = [r.city, rooms, sqm].filter(Boolean).join(" · ");
    const head = `🏠 *${r.title || "נכס"}*`;
    const meta = bits ? `\n   📍 ${bits}` : "";
    const priceLine = `\n   💰 ${price}`;
    const link = r.source_url ? `\n   🔗 ${r.source_url}` : "";
    const photo = r.photo ? `\n   🖼️ ${r.photo}` : "";
    return `${head}${meta}${priceLine}${link}${photo}`;
  });
  return `\n\n✨ *נכסים חיים ממאגר המשרד:*\n${lines.join("\n\n")}`;
}

function formatMarketIntelForWhatsApp(
  intel: { query?: string; sources?: Array<{ title?: string; url?: string; snippet?: string }> } | undefined | null,
): string {
  const src = intel?.sources ?? [];
  if (!src.length) return "";
  const lines = src.slice(0, 4).map((s, i) => `${i + 1}. ${String(s.title || s.url || "").slice(0, 90)}\n   🔗 ${s.url}`);
  return `\n\n📊 *מקורות מחקר שוק:*\n${lines.join("\n")}`;
}



async function handleLeadInboxInbound(
  admin: SupabaseClient<any>,
  supabaseUrl: string,
  serviceKey: string,
  senderPhone: string,
  messageId: string | undefined,
  inboundText: string,
  // When true, the inbound row was ALREADY persisted upstream (meta-wa-webhook)
  // and this call only runs the autopilot leg: lead resolution → AI → send.
  // `leadId` lets the upstream webhook hand us the exact lead it resolved so we
  // never lose the thread to a phone-format mismatch.
  opts?: {
    skipStore?: boolean;
    leadId?: string | null;
    senderName?: string | null;
    recruitment?: boolean;
    /** Pre-resolved internal sender identity (owner / admin / manager / agent). */
    senderRole?: WaSenderRole | null;
    officialPhoneNumberId?: string;
  },
) {
  const skipStore = opts?.skipStore === true;

  if (await handleVisitorWhatsApp(admin, { phone: senderPhone, text: inboundText, messageId, name: opts?.senderName })) {
    return { ok: true, mode: 'public_visitor', auto_reply: 'visitor_handled' };
  }

  // Detect short-link signature so we can auto-create / tag the lead before lookup.
  const explicitProperty = await resolveWaPropertyContext(admin, inboundText);
  const shortLink = explicitProperty ?? (propertyIdsFromText(inboundText).length ? null : await resolveShortLinkListing(admin, inboundText));
  const hasShortLinkSignature = SHORTLINK_ANCHOR_RE.test(inboundText);
  // Facebook campaign short links mark the WhatsApp opener with [src:fb].
  const fromFbCampaign = extractSourceTag(inboundText) === "fb";
  // Property shared to this exact phone from the share dialog / affiliate share.
  const sharedContext = explicitProperty ? null : await resolveSharedPropertyForPhone(admin, senderPhone);
  if (sharedContext) {
    console.log("[whatsapp-webhook] share context resolved", {
      listing_id: sharedContext.listing_id,
      owner_id: sharedContext.owner_id,
      affiliate_id: sharedContext.affiliate_id,
    });
  }

  // Affiliate referral tag `[ref:CODE]` from a public property page CTA.
  // Resolution is best-effort: an unknown or malformed code is logged and
  // ignored so the conversation always continues normally.
  const refCode = extractRefCode(inboundText);
  let referral: InboundReferral | null = null;
  if (refCode && !explicitProperty) {
    referral = await resolveAffiliateReferral(admin, refCode);
    console.log("[whatsapp-webhook] inbound ref tag", {
      code: refCode,
      matched: !!referral,
      listing_id: referral?.listing_id ?? null,
      broker_id: referral?.broker_id ?? null,
    });
  }

  // === RESILIENT PIPELINE ===
  // Every DB mutation is wrapped in try/catch so a single failure (RLS,
  // workspace scoping, constraint) NEVER halts the AI reply path.
  // The inbox is restored by always inserting the message row with the
  // sender_phone in metadata, even when lead resolution fails.
  const LEAD_COLS = "id, full_name, ai_autopilot, rita_mode, phone_number, assigned_to, interest_tag, deal_type, preferences, gender, workspace_owner_id, lead_category";
  let lead: any = null;
  if (opts?.leadId && !explicitProperty) {
    try {
      const r = await admin.from("leads").select(LEAD_COLS).eq("id", opts.leadId).maybeSingle();
      lead = r.data;
    } catch (e) {
      console.warn("lead-by-id lookup threw:", e instanceof Error ? e.message : e);
    }
  }
  if (!lead?.id) {
    // Phone formats differ per gateway (972…, +972…, 05…) — match every variant
    // so an existing thread is never split or silently skipped.
    const digits = senderPhone.replace(/\D/g, "");
    const variants = Array.from(new Set([
      senderPhone,
      digits,
      `+${digits}`,
      digits.startsWith("972") ? `0${digits.slice(3)}` : digits,
      digits.startsWith("0") ? `972${digits.slice(1)}` : digits,
    ].filter(Boolean)));
    // The official WhatsApp number is shared by every workspace, so the same
    // phone can exist as a lead in several of them. Pick the tenant whose
    // conversation with this phone is the most recent (last outbound session).
    try {
      const ctx = await resolveWaContext(admin, senderPhone, inboundText);
      if (ctx.leadId) {
        const r = await admin.from("leads").select(LEAD_COLS).eq("id", ctx.leadId).maybeSingle();
        lead = r.data;
        if (lead?.id) console.log("[whatsapp-webhook] context routed lead", { reason: ctx.reason });
      }
    } catch (e) {
      console.warn("context routing threw:", e instanceof Error ? e.message : e);
    }
    if (!lead?.id && !explicitProperty) {
      try {
        const r = await admin
          .from("leads")
          .select(LEAD_COLS)
          .in("phone_number", variants)
          .limit(1)
          .maybeSingle();
        lead = r.data;
        if (r.error) console.warn("lead lookup soft-fail:", r.error.message);
      } catch (e) {
        console.warn("lead lookup threw:", e instanceof Error ? e.message : e);
      }
    }
  }


  // Auto-create lead from short-link inbound when none exists yet.
  if (!lead?.id && (shortLink || hasShortLinkSignature || referral || sharedContext || fromFbCampaign)) {
    const dealType = ((referral?.listing?.deal_type ?? shortLink?.deal_type ?? sharedContext?.deal_type) === "rent" ? "rent" : "sale");
    const category = dealType === "rent" ? "שוכר" : "קונה";
    let assignTo: string | null = referral?.broker_id ?? shortLink?.owner_id ?? sharedContext?.owner_id ?? null;
    if (!assignTo) {
      try {
        const { data: adminRow } = await admin
          .from("user_roles")
          .select("user_id")
          .in("role", ["super_admin", "admin"])
          .limit(1)
          .maybeSingle();
        assignTo = (adminRow as any)?.user_id ?? null;
      } catch (e) {
        console.warn("admin lookup soft-fail:", e instanceof Error ? e.message : e);
      }
    }
    try {
      const { data: created, error: createErr } = await admin
        .from("leads")
        .insert({
          phone_number: senderPhone,
          full_name: opts?.senderName?.trim() || "מתעניין/ת חדש/ה",
          city: referral?.listing?.city ?? shortLink?.city ?? sharedContext?.city ?? null,
          neighborhood: referral?.listing?.neighborhood ?? shortLink?.neighborhood ?? sharedContext?.neighborhood ?? null,
          interest_tag: referral?.listing_id ?? shortLink?.listing_id ?? sharedContext?.listing_id ?? null,
          deal_type: dealType,
          lead_stage: "engaging",
          // New contacts start with the digital agent ON.
          ai_autopilot: true,
          loyalty_tier: "Hot Lead",
          status: "contacted",
          sentiment: "positive",
          assigned_to: assignTo,
          ...(explicitProperty?.owner_id ?? referral?.broker_id ?? shortLink?.owner_id ?? sharedContext?.owner_id
            ? { workspace_owner_id: explicitProperty?.owner_id ?? referral?.broker_id ?? shortLink?.owner_id ?? sharedContext?.owner_id }
            : {}),
          preferences: {
            source: fromFbCampaign ? "shortlink" : "whatsapp",
            shortlink_origin: fromFbCampaign ? "facebook_campaign" : shortLink ? "shortlink" : sharedContext ? "property_share" : null,
            category,
            listing_id: referral?.listing_id ?? shortLink?.listing_id ?? sharedContext?.listing_id ?? null,
            referral_code: referral?.tracking_code ?? refCode ?? null,
            affiliate_id: referral?.affiliate_id ?? sharedContext?.affiliate_id ?? null,
            unresolved_listing: !shortLink && !referral && !sharedContext,
            inbound_excerpt: inboundText.slice(0, 240),
          },

          is_demo: false,
        })
        .select("id, full_name, ai_autopilot, rita_mode, phone_number, assigned_to, interest_tag, deal_type")
        .maybeSingle();
      if (createErr) console.warn("auto lead create soft-fail:", createErr.message);
      else {
        lead = created as any;
        // The WhatsApp profile picture is hydrated automatically: the
        // `trg_leads_wa_avatar_after_write` trigger on `leads` fires the
        // `fetch-wa-avatars` function for the new phone number.
      }
    } catch (e) {
      console.warn("auto lead create threw:", e instanceof Error ? e.message : e);
    }
  } else if (lead?.id && opts?.senderName?.trim() && (!lead.full_name || /@(?:whatsapp\.)?realtyz\.local$/i.test(String(lead.full_name)) || lead.full_name === "מתעניין/ת חדש/ה")) {
    try {
      await admin.from("leads").update({ full_name: opts.senderName.trim() }).eq("id", lead.id);
      lead.full_name = opts.senderName.trim();
    } catch (e) {
      console.warn("lead profile name update soft-fail:", e instanceof Error ? e.message : e);
    }
  }
  const tagSource = shortLink ?? sharedContext ?? null;
  if (lead?.id && tagSource && (explicitProperty || !lead.interest_tag)) {
    try {
      await admin
        .from("leads")
        .update({
          interest_tag: tagSource.listing_id,
          deal_type: tagSource.deal_type || lead.deal_type,
          last_interaction_at: new Date().toISOString(),
        })
        .eq("id", lead.id);
      lead.interest_tag = tagSource.listing_id;
      if (explicitProperty) lead.deal_type = explicitProperty.deal_type ?? lead.deal_type;
    } catch (e) {
      console.warn("lead tag update soft-fail:", e instanceof Error ? e.message : e);
    }
  }

  // Bind the contact, the property and the affiliate together, and open the
  // commission-tracking submission. Fully soft-failing (see affiliateRef.ts).
  if (referral) {
    try {
      await attachAffiliateReferral(admin, {
        referral,
        leadId: lead?.id ?? null,
        leadName: opts?.senderName ?? lead?.full_name ?? null,
        leadPhone: senderPhone,
        inboundText,
      });
      if (lead?.id) {
        lead.interest_tag = lead.interest_tag || referral.listing_id;
        lead.deal_type = lead.deal_type || referral.listing?.deal_type || lead.deal_type;
      }
    } catch (e) {
      console.warn("[whatsapp-webhook] referral attach threw:", e instanceof Error ? e.message : e);
    }
  }

  // ============================================================
  // DEDUP — the same inbound row is often already persisted upstream by
  // `meta-wa-webhook`. That is NOT a provider retry, so it must never cancel
  // the AI leg (that silently killed every Rita auto-reply). We only skip the
  // insert; the reply still runs. A true retry is one where the stored inbound
  // ALREADY has an outbound reply after it — only then do we bail out.
  // ============================================================
  let alreadyStored = false;
  if (!skipStore && lead?.id) {
    const findExisting = async () => {
      if (messageId) {
        const { data } = await admin
          .from("messages")
          .select("id, created_at")
          .eq("lead_id", lead.id)
          .eq("direction", "inbound")
          .contains("metadata", { message_id: messageId })
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data?.id) return data as { id: string; created_at: string };
      }
      if (!inboundText) return null;
      const since = new Date(Date.now() - 60_000).toISOString();
      const { data } = await admin
        .from("messages")
        .select("id, created_at")
        .eq("lead_id", lead.id)
        .eq("direction", "inbound")
        .eq("content", inboundText)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data as { id: string; created_at: string } | null) ?? null;
    };
    try {
      const existing = await findExisting();
      if (existing?.id) {
        alreadyStored = true;
        const { data: laterOutbound } = await admin
          .from("messages")
          .select("id")
          .eq("lead_id", lead.id)
          .eq("direction", "outbound")
          .gte("created_at", existing.created_at)
          .limit(1)
          .maybeSingle();
        if (laterOutbound?.id) {
          console.log("[autopilot] duplicate inbound already answered — skipping", { lead_id: lead.id });
          return { ok: true, duplicate: true, lead_id: lead.id };
        }
        console.log("[autopilot] inbound already stored upstream — continuing to AI leg", { lead_id: lead.id });
      }
    } catch (e) {
      console.warn("dup-check soft-fail:", e instanceof Error ? e.message : e);
    }
  }

  const now = new Date().toISOString();
  const metadata = {
    provider: "WBA",
    message_id: messageId ?? null,
    inbound_via: "whatsapp-webhook",
    sender_phone: senderPhone,
    unresolved_lead: !lead?.id,
    listing_id: shortLink?.listing_id ?? null,
  };


  // ALWAYS persist the inbound message row, even if lead_id is null.
  // The inbox UI falls back to a phone-anchored synthetic thread for these.
  if (!skipStore && !alreadyStored) {
    try {
      const { error: insertErr } = await admin.from("messages").insert({
        lead_id: lead?.id ?? null,
        channel: "whatsapp",
        platform: "whatsapp",
        content: inboundText,
        direction: "inbound",
        sender_type: "voter",
        metadata,
      });
      if (insertErr) console.warn("inbound message insert soft-fail:", insertErr.message);
    } catch (e) {
      console.warn("inbound message insert threw:", e instanceof Error ? e.message : e);
    }
  }


  if (lead?.id) {
    // Fire-and-forget bookkeeping — never block the reply on these writes.
    if (!alreadyStored) {
      Promise.resolve(admin.from("chat_history").insert({ lead_id: lead.id, role: "user", content: inboundText, is_demo: false }))
        .then(({ error }: any) => { if (error) console.warn("chat_history insert soft-fail:", error.message); })
        .catch((e: unknown) => console.warn("chat_history insert threw:", e));
    }
    Promise.resolve(admin.from("leads").update({ last_interaction_at: now, status: "contacted" }).eq("id", lead.id))
      .then(({ error }: any) => { if (error) console.warn("lead touch soft-fail:", error.message); })
      .catch((e: unknown) => console.warn("lead touch threw:", e));
    // Fire-and-forget AI metadata extraction from inbound text.
    extractAndApplyLeadMetadata(admin, lead, inboundText).catch((e) =>
      console.warn("[lead-metadata-extract] failed:", e instanceof Error ? e.message : e),
    );
  }


  // Without any lead row we cannot run autopilot (ai-agent + send require lead_id).
  if (!lead?.id) {
    console.warn("whatsapp-webhook stored inbound without lead row", { messageId });
    return { ok: true, stored: true, lead_id: null, auto_reply: "no_lead_row" };
  }

  // Explicit agent-tool commands bypass the autopilot gates: users typing
  // "find me a 4-room in Herzliya" or "add this lead" always get routed to
  // the AI agent so webtiv_search / Market Intel / CRM actions can run.
  const agentCommand = !explicitProperty && isAgentCommand(inboundText);

  // Rita's recruitment mode: this workspace only talks to agents/brokers, so a
  // reply to the outreach template is answered with the TORAFF pitch + Zoom ask
  // instead of property talk.
  const leadPrefs = ((lead as any)?.preferences ?? {}) as Record<string, unknown>;

  // Role recognition: if this phone belongs to a workspace owner / admin /
  // manager / team member, Rita must answer as an internal assistant and never
  // pitch a demo or qualify them like a new visitor.
  let senderRole: WaSenderRole | null = opts?.senderRole ?? null;
  if (!senderRole) {
    try {
      const resolved = await resolveWaSenderRole(admin as any, senderPhone);
      senderRole = resolved.isStaff ? resolved : null;
    } catch (e) {
      console.warn("[autopilot] sender role lookup soft-fail:", e instanceof Error ? e.message : e);
    }
  }
  const staffSender = !explicitProperty && senderRole?.isStaff ? senderRole : null;
  if (staffSender) {
    console.log("[autopilot] internal sender recognised", JSON.stringify({
      role: staffSender.label,
      reason: staffSender.reason,
      user_id: staffSender.userId,
    }));
  }

  // Rita's recruitment mode: this workspace only talks to agents/brokers, so a
  // reply to the outreach template is answered with the TORAFF pitch + Zoom ask
  // instead of property talk. Internal staff are never in recruitment mode.
  // Deterministic intent: a question about TORAFF itself never enters buyer qualification.
  const productInquiry = !explicitProperty && !staffSender && classifyInquiryIntent(stripRefTag(inboundText)) === "product";
  const recruitmentMode =
    !explicitProperty && !staffSender &&
    (BROKER_RECRUITMENT_WORKSPACE ||
      String(leadPrefs.lead_kind ?? "") === "broker" ||
      opts?.recruitment === true ||
      productInquiry);



  console.log("[autopilot] gates", JSON.stringify({
    lead_id: lead.id,
    lead_autopilot: lead.ai_autopilot,
    assigned_to: lead.assigned_to ?? null,
    agent_command: agentCommand,
  }));

  // Rita mode: off / autopilot / semi. In semi Rita only drafts a reply into
  // approval_queue for the broker; it is never sent without explicit approval.
  const semiOwnerId = explicitProperty?.owner_id ?? (lead.workspace_owner_id ? String(lead.workspace_owner_id) : lead.assigned_to ? String(lead.assigned_to) : "");
  let scopedKindMode: 'off' | 'semi' | 'autopilot' | null = null;
  if (!agentCommand && !recruitmentMode && !staffSender && !(lead as any).rita_mode && lead.ai_autopilot !== false && semiOwnerId) {
    const kind = String((lead as any).lead_category ?? leadPrefs.lead_kind ?? '');
    if (['buyer','seller','landlord','renter'].includes(kind)) {
      const { data: ps } = await admin.from('platform_settings').select('extra').eq('user_id', semiOwnerId).maybeSingle();
      const root = (ps as any)?.extra?.rita_client_kind_modes;
      const value = root && typeof root === 'object' && !Array.isArray(root) ? root[kind] : null;
      if (value === 'off' || value === 'semi' || value === 'autopilot') scopedKindMode = value;
    }
  }
  let semiDraft = false;
  if (!agentCommand && !recruitmentMode && !staffSender && (lead as any).rita_mode !== "off" && (lead as any).rita_mode !== "autopilot" && semiOwnerId) {
    if ((lead as any).rita_mode === "semi" || scopedKindMode === 'semi') semiDraft = true;
    else if (!scopedKindMode && lead.ai_autopilot !== false) {
      try {
        const { data: ps } = await admin.from("platform_settings").select("rita_mode").eq("user_id", semiOwnerId).maybeSingle();
        // No saved mode (or no settings row): semi automatic is the default for everyone.
        semiDraft = ((ps as any)?.rita_mode ?? "semi") === "semi";
      } catch (_) { /* fall back to the legacy gates */ }
    }
  }
  // A visitor asking about a listing on Rita's official WhatsApp (the WhatsApp button, or a reply after the form) gets her answer at once,
  // in her own name. Only a mode the broker set for this contact or this client kind keeps it a draft.
  if (semiDraft && (opts as any)?.officialPhoneNumberId && !(lead as any).rita_mode && scopedKindMode !== 'semi') {
    let inquiry = Boolean(explicitProperty);
    if (!inquiry) {
      const { count } = await admin.from('listing_inquiry_states').select('listing_id', { count: 'exact', head: true }).eq('lead_id', lead.id);
      inquiry = (count ?? 0) > 0;
    }
    if (inquiry) semiDraft = false;
  }
  if (!agentCommand && !semiDraft && (lead.ai_autopilot === false || (lead as any).rita_mode === "off" || (lead as any).rita_mode === "semi" || scopedKindMode === 'off')) {
    console.log("[autopilot] blocked: contact-level ai_autopilot is off", { lead_id: lead.id });
    return { ok: true, lead_id: lead.id, stored: true, auto_reply: "disabled" };
  }

  // Chat autopilot requires BOTH switches: the contact-level autopilot and the
  // global AI autopilot switch for the owning/assigned workspace user. Agent
  // commands skip this — a direct request is a direct request.
  const aiOwnerId = explicitProperty?.owner_id ?? (lead.workspace_owner_id ? String(lead.workspace_owner_id) : lead.assigned_to ? String(lead.assigned_to) : "");
  if (!aiOwnerId) {
    console.warn("[autopilot] blocked: lead has no assigned_to owner", { lead_id: lead.id });
    return { ok: true, lead_id: lead.id, stored: true, auto_reply: "missing_owner_for_ai_autopilot" };
  }
  // A direct reply to the broker outreach we sent ourselves must always be
  // answered by Rita, so it skips the workspace-wide autopilot switch. The
  // per-contact toggle above still applies.
  // An explicit per-contact autopilot overrides the workspace switch for that contact only.
  if (!agentCommand && !recruitmentMode && !semiDraft && (lead as any).rita_mode !== "autopilot" && scopedKindMode !== 'autopilot') {
    try {
      const { data: globalAutopilot, error: gErr } = await admin.rpc("is_ai_autopilot_enabled", { _user_id: aiOwnerId });
      if (gErr) {
        console.error("[autopilot] is_ai_autopilot_enabled RPC error:", gErr.message);
        await logIntegrationError({
          integration: "whatsapp",
          functionName: "whatsapp-webhook",
          errorMessage: `autopilot gate RPC failed: ${gErr.message}`,
          context: { lead_id: lead.id, owner_id: aiOwnerId },
        });
        return { ok: true, lead_id: lead.id, stored: true, auto_reply: "global_ai_autopilot_check_failed" };
      }
      if (!globalAutopilot) {
        console.log("[autopilot] blocked: workspace autopilot switch is off", { owner_id: aiOwnerId });
        return { ok: true, lead_id: lead.id, stored: true, auto_reply: "global_ai_autopilot_disabled" };
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[autopilot] global gate threw:", msg);
      await logIntegrationError({
        integration: "whatsapp",
        functionName: "whatsapp-webhook",
        errorMessage: `autopilot gate threw: ${msg}`,
        context: { lead_id: lead.id, owner_id: aiOwnerId },
      });
      return { ok: true, lead_id: lead.id, stored: true, auto_reply: "global_ai_autopilot_check_failed" };
    }
  }



  // Build persistent omnichannel context (best-effort). Use the unified
  // messages table so WhatsApp, Messenger, Instagram, email, SMS, etc. stay in
  // memory across sessions and channels.
  let aiMessages: Array<{ role: string; content: string }> = [{ role: "user", content: inboundText }];
  try {
    const { data: omni } = await admin
      .from("messages")
      .select("direction, sender_type, content, channel, platform, created_at")
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: false })
      .limit(agentCommand ? 60 : 24);
    const built = (omni ?? [])
      .reverse()
      .map((m: any) => {
        const role = m.direction === "outbound" || m.sender_type === "ai" || m.sender_type === "agent" ? "assistant" : "user";
        const channel = String(m.channel || m.platform || "whatsapp");
        return { role, content: `[${channel}] ${role === "assistant" ? stripStrayReplyPrefix(String(m.content ?? "")) : String(m.content ?? "")}`.trim() };
      })
      .filter((m: any) => m.content.trim());
    if (built.length) aiMessages = built;
  } catch (e) {
    console.warn("omnichannel history fetch soft-fail:", e instanceof Error ? e.message : e);
    try {
      const { data: hist } = await admin
        .from("chat_history")
        .select("role, content, created_at")
        .eq("lead_id", lead.id)
        .order("created_at", { ascending: false })
        .limit(80);
      const built = (hist ?? [])
        .reverse()
        .map((m: any) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content ?? "") }))
        .filter((m: any) => m.content.trim());
      if (built.length) aiMessages = built;
    } catch (inner) {
      console.warn("chat_history fallback fetch soft-fail:", inner instanceof Error ? inner.message : inner);
    }
  }

  // ── FAST LANE ──────────────────────────────────────────────────────────
  // Ordinary conversational replies go through a single Gemini Flash call with
  // the expert real-estate persona. This is what keeps the reply within a few
  // seconds instead of the multi-minute ai-agent pipeline. Only explicit agent
  // commands (property search, CRM actions, market intel) fall through to
  // ai-agent below.
  // Owner identity is resolved from the assigned workspace owner ONLY, so a
  // shared WhatsApp number never signs a reply with another office's name.
  let ownerIdentity: { name?: string | null; agency?: string | null } = {};
  let ownerDomain: "real_estate" | "software" | "generic" = "real_estate";
  // Latency: the persona and the owner's name are independent lookups.
  const [personaRes, ownerRes] = await Promise.allSettled([
    fetchWorkspacePersona(admin as any, aiOwnerId),
    admin.from("profiles").select("full_name, broker_byline").eq("id", aiOwnerId).maybeSingle(),
  ]);
  if (personaRes.status === "fulfilled") ownerDomain = personaRes.value.domain;
  if (ownerRes.status === "fulfilled") {
    const ownerProfile = (ownerRes.value as any)?.data;
    // A failed lookup keeps the generic office wording.
    ownerIdentity = {
      name: ownerProfile?.full_name ?? null,
      agency: ownerProfile?.broker_byline ?? null,
    };
  }

  // The raw inbound text carries internal markers (affiliate [ref:CODE] tags).
  // They must never reach the model prompt or be echoed back to a human.
  const promptInboundText = stripRefTag(inboundText).trim() || inboundText;

  let reply = "";
  const aiStartedAt = Date.now();
  // Shared with the rescue fast-lane call below so it never loses the property.
  let rescueContextBlock = "";
  let rescueFocusProperty = "";
  const ritaStateBlock = staffSender || recruitmentMode ? "" : renderRitaStateBlock(readRitaState(lead.preferences));
  if (!agentCommand) {
    let contextBlock = "";
    // Live CRM counters. Staff always get them (they manage the workspace), and
    // anyone explicitly asking "how many contacts do we have" gets the exact
    // number instead of a fallback sentence.
    const wantsCounts = !explicitProperty && (!!staffSender || asksForCrmCounts(inboundText));

    // FOCUS PROPERTY — the property this specific inbound message is about.
    // The current message always wins over the contact's older interest_tag,
    // otherwise a new enquiry about one address gets answered with another
    // property's price and link. Our own click-to-chat opener carries the
    // property type, street + house number and city, so the property is
    // resolved straight from the text and Rita never asks which one it is.
    const focusListingId =
      referral?.listing_id ?? shortLink?.listing_id ?? sharedContext?.listing_id ?? lead.interest_tag ?? null;

    // Latency: the CRM snapshot and the property lookup are independent.
    const [countsSnapshot, focusRow] = await Promise.all([
      wantsCounts
        ? fetchWorkspaceCrmCounts(admin as any, aiOwnerId).catch(() => null)
        : Promise.resolve(null),
      (async () => {
        try {
          if (explicitProperty) return explicitProperty.row;
          const matched = await matchListingFromText(admin as any, aiOwnerId, promptInboundText);
          if (matched) return matched;
          if (textNamesAddress(promptInboundText)) return null;
          // Follow-ups ("כמה חדרים יש בדירה הזאת?") carry no address: keep the
          // property identified earlier in this thread in focus.
          const priorText = aiMessages
            .filter((m: any) => m.role === "user")
            .slice(-8)
            .map((m: any) => String(m.content ?? ""))
            .reverse()
            .join("\n");
          if (priorText) {
            const prior = await matchListingFromText(admin as any, aiOwnerId, priorText);
            if (prior) return prior;
          }
          if (focusListingId) {
            const { data } = await admin
              .from("listings")
              .select(FOCUS_COLUMNS)
              .eq("id", focusListingId)
              .maybeSingle();
            return data ?? null;
          }
          return null;
        } catch (e) {
          console.warn("[autopilot] fast-lane listing context soft-fail:", e instanceof Error ? e.message : e);
          return null;
        }
      })(),
    ]);

    if (wantsCounts) {
      if (countsSnapshot?.ok) {
        contextBlock = renderCrmCountsBlock(countsSnapshot.counts);
      } else {
        await logIntegrationError({
          integration: "whatsapp",
          functionName: "whatsapp-webhook",
          errorCode: "crm_counts_failed",
          errorMessage: "live CRM counters unavailable for WhatsApp reply",
          context: { lead_id: lead.id, owner_id: aiOwnerId },
        });
      }
    }
    const focusProperty = productInquiry ? "" : renderFocusPropertyBlock(focusRow as any);
    if (explicitProperty) contextBlock += EXPLICIT_PROPERTY_PROMPT;
    let listingScreeningQuestion = '';
    if (!staffSender && !productInquiry && focusRow?.id) {
      try {
        listingScreeningQuestion = await processListingInquiry(admin, { listingId: focusRow.id, leadId: lead.id, ownerId: aiOwnerId, channel: 'whatsapp', history: aiMessages, affiliateId: referral?.affiliate_id ?? (lead.preferences as any)?.affiliate_id ?? null });
        if (listingScreeningQuestion) contextBlock += `\n[LISTING_SCREENING] Answer property questions directly and offer a visit first. Then ask this exact next question, without extra generic qualification: ${listingScreeningQuestion}\n`;
      } catch { /* Inquiry processing cannot interrupt the conversation. */ }
    }
    contextBlock += ritaStateBlock;
    if (productInquiry) contextBlock += PRODUCT_INQUIRY_BLOCK;
    else if (!focusRow && textNamesAddress(promptInboundText)) contextBlock += ADDRESS_NOT_FOUND_BLOCK;
    rescueContextBlock = contextBlock;
    rescueFocusProperty = focusProperty;
    // Direct fact questions ("כמה חדרים?") are answered straight from the listing.
    const factAnswer = !staffSender && !recruitmentMode ? answerPropertyFact(promptInboundText, focusRow as any, aiMessages as any) : null;
    if (factAnswer) {
      reply = [factAnswer, listingScreeningQuestion].filter(Boolean).join('\n\n');
      console.log("[autopilot] deterministic property-fact answer", { lead_id: lead.id });
    }

    // An internal user (owner / admin / manager / affiliate) writing through a
    // property link or referral tag is role-ambiguous: Rita clarifies once.
    const alreadyClarified = aiMessages.some(
      (m) => m.role === "assistant" && /כמתעניין|כמתווך|בודק את המערכת/.test(String(m.content ?? "")),
    );
    const roleAmbiguity = !!staffSender && !alreadyClarified &&
      !!(referral || shortLink || hasShortLinkSignature || focusListingId);

    const fast = reply ? { text: "", elapsedMs: 0, error: undefined as string | undefined } : await generateFastReply({
      owner: ownerIdentity,
      domain: ownerDomain,
      lead: {
        id: lead.id,
        full_name: lead.full_name,
        deal_type: lead.deal_type,
        interest_tag: lead.interest_tag,
        // Hebrew is gendered: Rita must address this contact correctly.
        gender: lead.gender ?? null,
        preferences: lead.preferences ?? null,
      },
      inboundText: promptInboundText,
      history: aiMessages,
      contextBlock,
      focusProperty: focusProperty || null,
      roleAmbiguity,
      recruitment: recruitmentMode,
      staff: staffSender ? { role: staffSender.label, name: staffSender.displayName } : null,
    });
    if (fast.text) {
      reply = sanitizeAiReply(fast.text);
      console.log("[autopilot] fast lane reply ready", { lead_id: lead.id, elapsedMs: fast.elapsedMs });
    } else if (!reply) {
      console.error("[autopilot] fast lane failed, falling back to ai-agent:", fast.error);
      await logIntegrationError({
        integration: "ai_gateway",
        functionName: "whatsapp-webhook",
        errorMessage: `fast-lane WhatsApp reply failed: ${fast.error ?? "empty"}`,
        context: { lead_id: lead.id, elapsedMs: fast.elapsedMs },
      });
    }
  }

  if (!reply) try {
    console.log("[autopilot] calling ai-agent", { lead_id: lead.id, history: aiMessages.length });

    const aiRes = await fetch(`${supabaseUrl}/functions/v1/ai-agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
      body: JSON.stringify({
        lead_id: lead.id,
        lead_name: lead.full_name,
        mode: "deal_room_reply",
        // System context: the webhook has no interactive user session, so we
        // hand ai-agent the verified workspace owner explicitly.
        workspace_owner_id: aiOwnerId || undefined,
        context: `Inbound WhatsApp reply from ${lead.full_name ?? "the lead"}: ${promptInboundText}${explicitProperty ? EXPLICIT_PROPERTY_PROMPT + renderFocusPropertyBlock(explicitProperty.row) : ""}${referral ? `\n[REFERRAL_CONTEXT] The contact arrived through an affiliate marketing link for this property: ${referralPropertyLabel(referral)}. It is ALREADY linked to their CRM card — never say you failed to find it. Greet warmly, confirm the property by name and offer a viewing.` : ""}${!referral && sharedContext ? `\n[SHARED_PROPERTY_CONTEXT] listing_id=${sharedContext.listing_id}. This contact received a link to THIS property from the office. It is already linked to their CRM card — never ask which property they mean and never say you could not find it. Confirm the property by name, answer about it, and offer a viewing.` : ""}${agentCommand ? " [AGENT_COMMAND: keep reply concise, WhatsApp-friendly — bullets + emojis]" : ""}`,
        messages: aiMessages,
        enable_research: agentCommand ? true : undefined,
      }),
    });
    const aiRaw = await aiRes.text();
    let aiJson: any = {};
    try { aiJson = JSON.parse(aiRaw); } catch { /* non-json */ }
    console.log("[autopilot] ai-agent responded", JSON.stringify({
      status: aiRes.status,
      elapsedMs: Date.now() - aiStartedAt,
      lead_id: lead.id,
    }));
    if (!aiRes.ok) {
      console.error(`[autopilot] ai-agent failed ${aiRes.status}:`, aiRaw.slice(0, 400));
      await logIntegrationError({
        integration: "ai_gateway",
        functionName: "whatsapp-webhook",
        errorCode: aiRes.status,
        errorMessage: `ai-agent failed for WhatsApp autopilot (${aiRes.status})`,
        context: { lead_id: lead.id, response: aiRaw.slice(0, 800) },
      });
    } else {
      reply = sanitizeAiReply(extractAiText(aiJson?.content ?? aiJson?.message ?? aiJson?.reply));
      // Append structured tool results in WhatsApp-friendly form so the lead
      // sees the actual property cards / market intel sources with the correct
      // images and links, not just narrative prose.
      const webtivTail = formatWebtivForWhatsApp(aiJson?.webtiv_results);
      const intelTail = formatMarketIntelForWhatsApp(aiJson?.market_intel);
      if (webtivTail) reply = (reply || "מצאתי כמה אופציות מתאימות:") + webtivTail;
      if (intelTail) reply = (reply || "הנה מה שמצאתי על השוק באזור:") + intelTail;
      // Repeat guard for the slower path: a verbatim repeat is dropped and the
      // fast lane (which has its own corrective retry) writes a fresh answer.
      if (!webtivTail && !intelTail && isRepeatReply(reply, aiMessages)) {
        console.warn("[autopilot] ai-agent reply repeats an earlier turn — regenerating", { lead_id: lead.id });
        reply = "";
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[autopilot] ai-agent call threw:", msg);
    await logIntegrationError({
      integration: "ai_gateway",
      functionName: "whatsapp-webhook",
      errorMessage: `ai-agent call threw during WhatsApp autopilot: ${msg}`,
      context: { lead_id: lead.id, elapsedMs: Date.now() - aiStartedAt },
    });
  }

  // Last-resort: ai-agent produced nothing (empty text / tool-only turn).
  // Rather than dropping the conversation, run the fast lane so the lead
  // always gets a professional, on-brand answer.
  if (!reply) {
    console.warn("[autopilot] ai-agent produced no text — using fast lane as fallback", { lead_id: lead.id });
    const rescue = await generateFastReply({
      owner: ownerIdentity,
      domain: ownerDomain,
      lead: { id: lead.id, full_name: lead.full_name, deal_type: lead.deal_type, gender: lead.gender ?? null, preferences: lead.preferences ?? null },
      inboundText: promptInboundText,
      history: aiMessages,
      contextBlock: rescueContextBlock || ritaStateBlock || undefined,
      focusProperty: rescueFocusProperty || null,
      recruitment: recruitmentMode,
      staff: staffSender ? { role: staffSender.label, name: staffSender.displayName } : null,
    });
    if (rescue.text) {
      reply = sanitizeAiReply(rescue.text);
      console.log("[autopilot] fast lane rescue reply ready", { lead_id: lead.id, elapsedMs: rescue.elapsedMs });
    }
  }

  // A prospect must NEVER receive an internal failure sentence. In recruitment
  // mode Rita always has something professional to say: acknowledge the reply,
  // state the all-in-one advantage, ask for a Zoom slot.
  if (recruitmentMode && looksLikeSystemErrorReply(reply)) {
    console.warn("[autopilot] replacing internal-failure text with Rita recruitment reply", {
      lead_id: lead.id,
    });
    await logIntegrationError({
      integration: "ai_gateway",
      functionName: "whatsapp-webhook",
      errorMessage: "AI autopilot produced an empty/internal-error reply — Rita fallback sent",
      context: { lead_id: lead.id, inbound_excerpt: inboundText.slice(0, 200) },
    });
    reply = ritaRecruitmentFallback(lead.full_name, resolveLeadGender(lead));
  }

  if (explicitProperty) reply = retainPropertyReply(reply, explicitProperty);

  if (!reply) {
    console.error("[autopilot] no AI text produced — nothing to send", { lead_id: lead.id });
    await logIntegrationError({
      integration: "ai_gateway",
      functionName: "whatsapp-webhook",
      errorMessage: "AI autopilot produced an empty reply",
      context: { lead_id: lead.id, inbound_excerpt: inboundText.slice(0, 200) },
    });
    return { ok: true, lead_id: lead.id, stored: true, auto_reply: "empty_ai_reply" };
  }

  // One-tap answers: the options Rita listed at the end become buttons or a list in WhatsApp.
  const ritaChoices = splitRitaChoices(reply);
  reply = ritaChoices.text;
  // A link becomes a button when there are no answer buttons (WhatsApp allows one kind per message).
  const ritaLink: { text: string; cta?: WhatsAppCta } = ritaChoices.choices.length ? { text: reply } : splitRitaLink(reply);
  if (ritaLink.cta) reply = ritaLink.text;
  if (!staffSender && !recruitmentMode) {
    void saveRitaState(admin as any, lead.id, lead.preferences, promptInboundText, reply);
  }


  if (semiDraft) {
    // Semi-auto: replace any older pending draft for this chat with the fresh one.
    await admin.from("approval_queue").update({ status: "rejected", rejected_at: new Date().toISOString(), rejection_reason: "superseded" })
      .eq("user_id", aiOwnerId).eq("target_lead_id", lead.id).eq("content_type", "chat_reply").eq("status", "pending");
    const { error: draftErr } = await admin.from("approval_queue").insert({
      user_id: aiOwnerId, content_type: "chat_reply", platform: "whatsapp", target_lead_id: lead.id,
      target_label: lead.full_name ?? null, title: `תשובה מוצעת ל${lead.full_name ?? "פנייה"}`,
      proposed_content: whatsappChoicesFallbackText(whatsappCtaFallbackText(reply, ritaLink.cta), ritaChoices.choices), status: "pending", created_by_ai: true, requires_human_review: true, confidence_score: 80,
      metadata: { inbound_excerpt: inboundText.slice(0, 500), rita_mode: "semi" },
    });
    if (draftErr) console.error("[semi] draft insert failed", draftErr.message);
    return { ok: true, lead_id: lead.id, stored: true, auto_reply: draftErr ? "semi_draft_failed" : "semi_draft_ready" };
  }

  let sendOk = false;
  let sentMessageId: string | null = null;
  try {
    const sendRes = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
      body: JSON.stringify({ lead_id: lead.id, tenant_id: aiOwnerId, force_official: true, official_phone_number_id: opts?.officialPhoneNumberId, message: reply, ...(ritaChoices.choices.length ? { choices: ritaChoices.choices, choices_multi: ritaChoices.multi } : {}), ...(ritaLink.cta ? { cta_url: ritaLink.cta.url, cta_label: ritaLink.cta.label } : {}), ai_assisted: true, disclosure_language: "he" }),
    });
    const sendRaw = await sendRes.text();
    let sendJson: any = {};
    try { sendJson = JSON.parse(sendRaw); } catch { /* non-json */ }
    if (!sendRes.ok || sendJson?.success === false) {
      console.error(`[autopilot] send-whatsapp failed ${sendRes.status}:`, sendRaw.slice(0, 400));
      await logIntegrationError({
        integration: "whatsapp",
        functionName: "whatsapp-webhook",
        errorCode: sendRes.status,
        errorMessage: `autopilot reply dispatch failed (${sendRes.status})`,
        context: { lead_id: lead.id, response: sendRaw.slice(0, 800) },
      });
    } else {
      sendOk = true;
      sentMessageId = sendJson?.message_id ?? null;
      console.log("[autopilot] reply sent via Cloud API", { lead_id: lead.id, message_id: sentMessageId });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[autopilot] send-whatsapp threw:", msg);
    await logIntegrationError({
      integration: "whatsapp",
      functionName: "whatsapp-webhook",
      errorMessage: `autopilot reply dispatch threw: ${msg}`,
      context: { lead_id: lead.id },
    });
  }


  if (sendOk) {
    try {
      await admin.from("chat_history").insert({ lead_id: lead.id, role: "assistant", content: reply, is_demo: false });
    } catch (e) {
      console.warn("assistant chat_history insert soft-fail:", e instanceof Error ? e.message : e);
    }
    try {
      const externalId = sentMessageId || `ai-autoreply:${messageId || crypto.randomUUID()}`;
      const { data: existing } = sentMessageId
        ? await admin.from("messages").select("id").eq("metadata->>message_id", sentMessageId).limit(1).maybeSingle()
        : { data: null } as any;
      if (!existing?.id) {
        await admin.rpc("record_interaction_message", {
          _lead_id: lead.id,
          _platform: "whatsapp",
          _direction: "outbound",
          _sender_type: "ai",
          _content: reply,
          _external_id: externalId,
          _created_at: new Date().toISOString(),
          _metadata: { provider: "send-whatsapp", message_id: sentMessageId, status: "sent", ai_assisted: true, fallback_logged_by: "whatsapp-webhook" },
        });
      }
    } catch (e) {
      console.warn("assistant message fallback insert soft-fail:", e instanceof Error ? e.message : e);
    }
  } else if (reply) {
    try {
      await admin.rpc("record_interaction_message", {
        _lead_id: lead.id,
        _platform: "whatsapp",
        _direction: "outbound",
        _sender_type: "ai",
        _content: reply,
        _external_id: `ai-send-failed:${messageId || crypto.randomUUID()}`,
        _created_at: new Date().toISOString(),
        _metadata: { status: "send_failed", ai_assisted: true, fallback_logged_by: "whatsapp-webhook" },
      });
    } catch (e) {
      console.warn("assistant failed-send bubble insert soft-fail:", e instanceof Error ? e.message : e);
    }
  }

  // Fire-and-forget hot-match scoring.
  fetch(`${supabaseUrl}/functions/v1/match-and-alert`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
    body: JSON.stringify({ lead_id: lead.id }),
  }).catch((e) => console.warn("[match-and-alert] failed", e));

  return { ok: true, lead_id: lead.id, stored: true, auto_reply: sendOk ? "sent" : "send_failed", message_id: sentMessageId };
}

async function ensurePhoneConversationLead(
  admin: SupabaseClient<any>,
  phone: string,
  ownerUserId: string | null,
  label?: string | null,
): Promise<string | null> {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  try {
    let query = admin
      .from("leads")
      .select("id")
      .in("phone_number", phoneVariants(normalized))
      .limit(1);
    if (ownerUserId) query = query.eq("assigned_to", ownerUserId);
    const existing = await query.maybeSingle();
    if (existing.data?.id) return existing.data.id as string;
  } catch (e) {
    console.warn("phone conversation lead lookup failed:", e instanceof Error ? e.message : e);
  }

  try {
    const { data, error } = await admin
      .from("leads")
      .insert({
        assigned_to: ownerUserId,
        full_name: label || null,
        phone_number: normalized,
        status: "contacted",
        lead_stage: "engaging",
        sentiment: "neutral",
        preferences: { source: "whatsapp_companion", owner_assistant_thread: true },
        is_demo: false,
      })
      .select("id")
      .maybeSingle();
    if (error) {
      console.warn("phone conversation lead create failed:", error.message);
      return null;
    }
    return (data?.id as string | undefined) ?? null;
  } catch (e) {
    console.warn("phone conversation lead create threw:", e instanceof Error ? e.message : e);
    return null;
  }
}

async function persistCompanionBubble(
  admin: SupabaseClient<any>,
  args: { phone: string; ownerUserId: string | null; label?: string | null; direction: "inbound" | "outbound"; content: string; messageId?: string | null; action?: string | null },
): Promise<string | null> {
  const leadId = await ensurePhoneConversationLead(admin, args.phone, args.ownerUserId, args.label);
  if (!leadId || !args.content.trim()) return leadId;
  try {
    await admin.rpc("record_interaction_message", {
      _lead_id: leadId,
      _platform: "whatsapp",
      _direction: args.direction,
      _sender_type: args.direction === "outbound" ? "ai" : "voter",
      _content: args.content.slice(0, 4096),
      _external_id: args.messageId || `companion:${args.direction}:${crypto.randomUUID()}`,
      _created_at: new Date().toISOString(),
      _metadata: {
        source: "whatsapp_companion",
        owner_id: args.ownerUserId,
        sender_phone: args.phone,
        action: args.action ?? null,
        status: args.direction === "outbound" ? "sent" : "received",
        ai_assisted: args.direction === "outbound",
      },
    });
  } catch (e) {
    console.warn("companion bubble persist failed:", e instanceof Error ? e.message : e);
  }
  return leadId;
}

// ---------- main handler ----------

Deno.serve(async (req) => {
  console.log("whatsapp-webhook hit", { method: req.method, contentType: req.headers.get("content-type") });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const __caller = await requireCaller(req, ["service", "cron"]);
  if (__caller instanceof Response) return __caller;
  if (req.method === "GET") {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
    // Meta Cloud API webhook verification handshake.
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode");
    const challenge = url.searchParams.get("hub.challenge");
    const verifyToken = url.searchParams.get("hub.verify_token");
    if (mode === "subscribe" && challenge) {
      const expected =
        Deno.env.get("META_WA_VERIFY_TOKEN") ??
        Deno.env.get("WA_VERIFY_TOKEN") ??
        Deno.env.get("MESSENGER_VERIFY_TOKEN") ??
        "";
      if (!expected || verifyToken === expected) {
        return new Response(challenge, {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "text/plain" },
        });
      }
      return new Response("forbidden", { status: 403, headers: corsHeaders });
    }
    return jsonResponse({
      ok: true,
      webhook_url: `${SUPABASE_URL}/functions/v1/whatsapp-webhook`,
      method: "POST",
      auth_required: false,
      accepts: ["application/json", "text/plain", "application/x-www-form-urlencoded", "application/octet-stream"],
    });
  }
  if (req.method !== "POST") return jsonResponse({ ok: true, ignored: "method_not_post" }, 200);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

  if (!SUPABASE_URL || !SERVICE_KEY) return jsonResponse({ error: "server_misconfigured" }, 500);
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  let payload: any;
  let rawBody = "";
  try {
    const parsed = await parseWebhookPayload(req);
    payload = parsed.payload;
    rawBody = parsed.rawBody;
    console.log("Webhook hit", { bytes: rawBody.length });
  } catch (e) {
    console.warn("whatsapp-webhook body parse threw:", e instanceof Error ? e.message : e);
    rawBody = "";
  }
  if (!payload) {
    // Could not parse the body at all — ack with 200 but do NOT insert
    // garbage rows. Only the typed inbound branch ever writes to messages.
    console.warn("whatsapp-webhook: unparseable payload", { bytes: rawBody.length });
    return jsonResponse({ ok: true, ignored: "unparseable_payload" }, 200);
  }

  // ================================================================
  // INTERNAL AUTOPILOT HOOK — meta-wa-webhook already persisted the
  // inbound row (and the lead) for official Cloud API traffic; it calls
  // us with autopilot_only so the AI assistant leg runs for EVERY
  // message in the thread, not just the first greeting.
  // ================================================================
  if (payload?.autopilot_only === true) {
    const senderPhone = String(payload?.sender_phone ?? "").replace(/\D/g, "");
    const text = String(payload?.text ?? "").trim();
    if (!senderPhone || !text) {
      console.warn("[autopilot] missing input", { has_phone: Boolean(senderPhone), has_text: Boolean(text) });
      return jsonResponse({ ok: true, ignored: "autopilot_missing_input" }, 200);
    }
    console.log("[autopilot] leg started", {
      from_last4: senderPhone.slice(-4),
      lead_id: payload?.lead_id ?? null,
      wamid: payload?.message_id ?? null,
    });
    try {
      const result = await handleLeadInboxInbound(
        admin,
        SUPABASE_URL,
        SERVICE_KEY,
        senderPhone,
        payload?.message_id ? String(payload.message_id) : undefined,
        text,
        {
          skipStore: true,
          leadId: payload?.lead_id ? String(payload.lead_id) : null,
          senderName: payload?.sender_name ? String(payload.sender_name) : null,
          ...(payload?.official_phone_number_id ? { officialPhoneNumberId: String(payload.official_phone_number_id) } : {}),
        },
      );
      console.log("[autopilot] leg finished", JSON.stringify(result));
      return jsonResponse({ ...result, mode: "autopilot_only" });
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown";
      console.error("[autopilot] leg crashed:", message, e instanceof Error ? e.stack : "");
      await logIntegrationError({
        integration: "whatsapp",
        functionName: "whatsapp-webhook",
        errorMessage: `autopilot leg crashed: ${message}`,
        context: { from_last4: senderPhone.slice(-4), lead_id: payload?.lead_id ?? null, wamid: payload?.message_id ?? null },
      });
      return jsonResponse({ ok: false, error: message, soft_fail: true }, 200);
    }
  }




  // ================================================================
  // OFFICIAL PROVIDER GATE (HARD) — WhatsApp chat/inbox runs exclusively on
  // the Official WhatsApp Business API (Meta Cloud API). Only Meta's official
  // webhook envelope is accepted here; legacy third-party provider payloads
  // (identified by their `typeWebhook` / `instanceData` envelope) are
  // acknowledged with 200 so the sender stops retrying, and dropped without
  // touching leads, `messages`, `chat_history` or the AI autopilot.
  // ================================================================
  const isOfficialMetaPayload =
    payload?.object === "whatsapp_business_account" || Array.isArray(payload?.entry);
  if (!isOfficialMetaPayload) {
    console.log("whatsapp-webhook: rejected non-Meta payload", {
      has_type_webhook: !!payload?.typeWebhook,
      keys: Object.keys(payload ?? {}).slice(0, 8),
    });
    return jsonResponse(
      { ok: true, ignored: "non_official_provider_payload", messaging_provider: "meta_cloud_api_only" },
      200,
    );
  }

  // ================================================================
  // META CLOUD API INBOUND — normalize the official WABA payload
  // (entry[].changes[].value.messages[]) into the internal envelope the
  // extractor below already understands. Status callbacks (`statuses[]`)
  // are telemetry and are acknowledged without persisting anything.
  // ================================================================
  if (payload?.object === "whatsapp_business_account" || Array.isArray(payload?.entry)) {
    const deliveryId = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawBody)))).map(byte => byte.toString(16).padStart(2, '0')).join('');
    const stored = await admin.rpc('record_rita_whatsapp_status', { _delivery_id: deliveryId, _payload: payload });
    if (stored.error) return jsonResponse({ error: 'Unable to persist WhatsApp delivery' }, 503);
    const value = payload?.entry?.[0]?.changes?.[0]?.value ?? {};

    // Delivery receipts: a send can return a wamid and still never arrive
    // (undelivered / blocked / outside the 24h window / template mismatch).
    // Persist the real state on the message row instead of dropping it.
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
                status_errors: (st as any)?.errors ?? null,
              },
            })
            .eq("id", row.id);
        }
        if (status === "failed") {
          console.error("whatsapp-webhook: delivery failed", JSON.stringify({ wamid, errors: (st as any)?.errors ?? null }));
        }
      } catch (stErr) {
        console.error("whatsapp-webhook: status handling error", stErr);
      }
    }

    const metaMsg = value?.messages?.[0];
    if (!metaMsg) {
      return jsonResponse({ ok: true, ignored: statuses.length ? "meta_status_only" : "meta_no_message" }, 200);
    }

    const from = String(metaMsg.from ?? "").replace(/\D/g, "");
    const text =
      metaMsg?.text?.body ??
      metaMsg?.button?.text ??
      metaMsg?.interactive?.button_reply?.title ??
      metaMsg?.interactive?.list_reply?.title ??
      metaMsg?.image?.caption ??
      metaMsg?.document?.caption ??
      "";
    if (!from || !String(text).trim()) {
      return jsonResponse({ ok: true, ignored: "meta_unsupported_message_type" }, 200);
    }
    payload = {
      typeWebhook: "incomingMessageReceived",
      idMessage: metaMsg.id,
      senderData: {
        sender: `${from}@c.us`,
        chatId: `${from}@c.us`,
        senderName: value?.contacts?.[0]?.profile?.name ?? undefined,
      },
      messageData: { textMessageData: { textMessage: String(text).trim() } },
    };
  }


  // ================================================================
  // TYPE-WEBHOOK GATE — GreenAPI fires many non-conversational events
  // (stateInstanceChanged, outgoingMessageStatus, deviceInfo, …). These
  // must never be persisted into `messages` / `chat_history` — they
  // are infra telemetry, not human chat. Ack 200 and exit cleanly.
  // ================================================================
  const typeWebhook = String(payload?.typeWebhook ?? "").trim();
  const ALLOWED_INBOUND_TYPES = new Set([
    "incomingMessageReceived",
    "incomingCall",
    // Some GreenAPI variants nest text under a generic envelope; allow it
    // through the extractor — extractor returns null if no message exists.
    "",
  ]);
  if (!ALLOWED_INBOUND_TYPES.has(typeWebhook)) {
    console.log(`whatsapp-webhook: discarding non-inbound typeWebhook='${typeWebhook}'`);
    return jsonResponse({ ok: true, ignored: "non_inbound_type", typeWebhook }, 200);
  }

  // Everything reaching this point came from the official Meta envelope, which
  // carries no third-party instance identifier — nothing further to observe.

  const extracted = extractNormalizedInboundMessage(payload);
  if (!extracted) {
    // Acknowledge but do NOT write a recovery row — only real human text
    // messages (with a clean sender phone and decoded text) belong in the inbox.
    console.warn("whatsapp-webhook: no extractable inbound message", { typeWebhook });
    return jsonResponse({ ok: true, ignored: "not_a_supported_inbound_message" }, 200);
  }

  const { senderPhone, senderName, messageId, extracted: msg } = extracted;

  if (msg.kind === "text" && !isKnowledgeCommand(msg.text)) {
    // ============================================================
    // CUSTOMER LEAD ANCHOR — if the text begins with the canonical
    // short-link greeting, it is a property inquiry from a prospective
    // client. Force-route it through the lead inbox pipeline and
    // bypass the owner command router entirely (even if the sender's
    // phone is whitelisted — common during broker self-tests).
    // ============================================================
    const LEAD_INQUIRY_ANCHOR = "אני פונה אליך לגבי הדירה";
    const normalizedInbound = (msg.text || "").trim();
    if (propertyIdsFromText(normalizedInbound).length || normalizedInbound.includes(LEAD_INQUIRY_ANCHOR)) {
      console.log(`[LEAD ANCHOR] Customer inquiry detected from [redacted] → lead pipeline`);
      try {
        const result = await handleLeadInboxInbound(
          admin,
          SUPABASE_URL,
          SERVICE_KEY,
          senderPhone,
          messageId,
          msg.text,
          { senderName },
        );
        return jsonResponse({ ...result, classified_as: "customer_lead_inquiry" });
      } catch (e) {
        const message = e instanceof Error ? e.message : "unknown";
        console.error("lead-anchor pipeline error:", message);
        return jsonResponse({ ok: false, error: message, soft_fail: true }, 200);
      }
    }

    // ============================================================
    // ROLE RECOGNITION — is this phone an internal owner / admin /
    // manager / team member? Resolved once here and reused by every
    // downstream branch so a manager is never treated as a new visitor.
    // ============================================================
    let senderRoleInfo: WaSenderRole | null = null;
    try {
      const resolved = await resolveWaSenderRole(admin as any, senderPhone);
      senderRoleInfo = resolved.isStaff ? resolved : null;
      console.log("[ROLE] inbound sender role", JSON.stringify({
        phone_tail: String(senderPhone ?? "").replace(/\D/g, "").slice(-3),
        role: resolved.label,
        reason: resolved.reason,
        user_id: resolved.userId,
      }));
    } catch (e) {
      console.warn("sender role lookup failed:", e instanceof Error ? e.message : e);
    }

    // ============================================================
    // RECRUITMENT REPLY ANCHOR — an agent answering the approved
    // broker-outreach template ("נשמע טוב") belongs to Rita, not to the
    // owner command router. Detected either by an active recruitment
    // thread or because the last outbound message to this phone WAS the
    // outreach itself. Rita then keeps the conversation in recruitment
    // mode: TORAFF all-in-one value + a short Zoom demo.
    // ============================================================
    // Internal staff are never recruitment targets.
    if (!senderRoleInfo) try {
      const replyToOutreach = await isReplyToRecruitmentOutreach(admin as any, senderPhone);
      const recruitmentThread =
        replyToOutreach || (await isRecruitmentThread(admin as any, senderPhone));
      if (recruitmentThread) {
        console.log(`[RECRUITMENT ANCHOR] agent reply from [redacted] → Rita recruitment pipeline`);
        const result = await handleLeadInboxInbound(
          admin,
          SUPABASE_URL,
          SERVICE_KEY,
          senderPhone,
          messageId,
          msg.text,
          { senderName, recruitment: true },
        );
        return jsonResponse({ ...result, classified_as: "broker_recruitment_reply" });
      }
    } catch (e) {
      console.warn("recruitment anchor check failed:", e instanceof Error ? e.message : e);
      // fall through to the standard routing
    }



    // ============================================================
    // GATEKEEPER — owner whitelist lookup runs FIRST and HARD BLOCKS
    // any lead/autopilot handling for whitelisted phones. A
    // whitelisted owner must NEVER be treated as a client lead.
    // ============================================================
    let ownerUserId: string | null = null;
    let ownerLabel: string | null = null;
    try {
      const wl = await admin
        .from("kb_whitelist")
        .select("user_id, label, phone_number")
        .in("phone_number", phoneVariants(senderPhone))
        .limit(1)
        .maybeSingle();
      ownerUserId = (wl.data?.user_id as string | undefined) ?? null;
      ownerLabel = (wl.data?.label as string | undefined) ?? null;
    } catch (e) {
      console.warn("wa-companion owner lookup failed:", e instanceof Error ? e.message : e);
    }

    // Any recognised internal user (owner / admin / manager) is treated as an
    // owner-companion sender even without a kb_whitelist row.
    if (!ownerUserId && senderRoleInfo?.userId && senderRoleInfo.kind !== "agent") {
      ownerUserId = senderRoleInfo.workspaceOwnerId ?? senderRoleInfo.userId;
      ownerLabel = senderRoleInfo.displayName ?? senderRoleInfo.label;
      console.log(`[ADMIN FLOW] Internal ${senderRoleInfo.label} matched by profile phone → companion routing`);
    }

    if (!ownerUserId) {
      console.log(`[ADMIN FLOW] No owner match for [redacted] → falling through to lead pipeline`);
    } else {
      console.log(`[ADMIN FLOW] Owner identified: ${ownerLabel ?? ownerUserId}`);
      await persistCompanionBubble(admin, {
        phone: senderPhone,
        ownerUserId,
        label: ownerLabel,
        direction: "inbound",
        content: msg.text,
        messageId,
        action: "owner_message",
      });

      // Continuous-learning capture: if the owner's text looks like an explicit
      // behavior rule ("מעכשיו...", "תמיד...", "אל תשתמש..."), fire-and-forget
      // it into ingest-system-rule. Does not block the reply.
      try {
        const { hasSystemRuleTrigger } = await import("../_shared/system-rules.ts");
        if (hasSystemRuleTrigger(msg.text)) {
          fetch(`${SUPABASE_URL}/functions/v1/ingest-system-rule`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${SERVICE_KEY}`,
              apikey: SERVICE_KEY,
            },
            body: JSON.stringify({
              text: msg.text,
              source: "whatsapp_text",
              role: "owner",
              workspace_owner_id: ownerUserId,
              actor_user_id: ownerUserId,
            }),
          }).catch((e) => console.warn("ingest-system-rule (text) dispatch failed:", e));
        }
      } catch (e) {
        console.warn("system-rule capture failed:", e instanceof Error ? e.message : e);
      }
      // RESEARCH INTERCEPTOR — fires BEFORE routeOwnerCommand. If the owner
      // texts a research directive ("תחקור את שכונת...", "תעשה לי דוח על..."),
      // bypass the standard router and execute the master-research engine
      // (Firecrawl + Gemini synthesis), then reply with the clean Hebrew brief.
      try {
        const { hasResearchTrigger, extractResearchSubject } = await import("../_shared/research-intel.ts");
        if (hasResearchTrigger(msg.text)) {
          const subject = extractResearchSubject(msg.text);
          if (subject) {
            await sendRawWhatsApp(
              SUPABASE_URL,
              SERVICE_KEY,
              senderPhone,
              `ריטה נכנסת לפעולה.\nמתחילה מחקר חי על: ${subject}.\nאחזור אליך תוך כמה רגעים עם דוח מובנה.`,
              { admin, ownerUserId, label: ownerLabel, action: "master_research_started", markAi: true },
            );
            const researchRes = await fetch(`${SUPABASE_URL}/functions/v1/master-research`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${SERVICE_KEY}`,
              },
              body: JSON.stringify({
                query: subject,
                mode: "neighborhood",
                workspace_owner_id: ownerUserId,
                persist: true,
              }),
            });
            const rj: any = await researchRes.json().catch(() => ({}));
            const brief = String(rj?.brief ?? "").trim();
            const sources: Array<{ url?: string; title?: string }> = Array.isArray(rj?.sources) ? rj.sources : [];
            let replyText: string;
            if (brief) {
              const srcLines = sources
                .slice(0, 5)
                .map((s, i) => `${i + 1}. ${(s.title || s.url || "").slice(0, 90)}${s.url ? `\n${s.url}` : ""}`)
                .join("\n");
              replyText = [
                `דוח מודיעין — ${subject}`,
                "",
                brief,
                srcLines ? "\n— מקורות —\n" + srcLines : "",
                "\nהדוח נשמר בזיכרון המשרד ויוטמע אוטומטית בפוסטים, תגובות ושיחות שיתייחסו לאזור הזה.",
              ].filter(Boolean).join("\n");
            } else {
              replyText = `לא הצלחתי להפיק דוח על "${subject}" כרגע. נסה ניסוח אחר או נסה שוב עוד מספר דקות.`;
            }
            await sendRawWhatsApp(SUPABASE_URL, SERVICE_KEY, senderPhone, replyText.slice(0, 3800), {
              admin,
              ownerUserId,
              label: ownerLabel,
              action: "master_research",
              markAi: true,
            });
            return jsonResponse({
              ok: true,
              companion: "master_research",
              owner_blocked_lead_autopilot: true,
              subject,
              persisted: rj?.persisted === true,
              source_count: sources.length,
            });
          }
        }
      } catch (e) {
        console.warn("master-research interceptor failed:", e instanceof Error ? e.message : e);
        // fall through to normal router
      }

      try {
        const routed = await routeOwnerCommand({
          admin,
          supabaseUrl: SUPABASE_URL,
          serviceKey: SERVICE_KEY,
          senderPhone,
          ownerUserId,
          text: msg.text,
        });
        let replyText = routed.handled ? routed.reply : "";
        let companionAction = routed.handled ? routed.action : "intelligence_agent";
        let meta: Record<string, unknown> | null = routed.handled ? (routed.meta ?? null) : null;

        if (!routed.handled) {
          const histLeadId = await ensurePhoneConversationLead(admin, senderPhone, ownerUserId, ownerLabel);
          const { data: histRows } = histLeadId
            ? await admin
                .from("messages")
                .select("direction, sender_type, content, channel, created_at")
                .eq("lead_id", histLeadId)
                .order("created_at", { ascending: false })
                .limit(100)
            : { data: [] } as any;
          const ownerMessages = ((histRows ?? []) as any[])
            .reverse()
            .map((m) => ({
              role: m.direction === "outbound" || m.sender_type === "ai" ? "assistant" : "user",
              content: `[${m.channel || "whatsapp"}] ${String(m.content ?? "")}`.trim(),
            }))
            .filter((m) => m.content);
          if (!ownerMessages.length) ownerMessages.push({ role: "user", content: msg.text });

          const aiRes = await fetch(`${SUPABASE_URL}/functions/v1/ai-agent`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${SERVICE_KEY}`,
              apikey: SERVICE_KEY,
            },
            body: JSON.stringify({
              mode: "master_agent",
              workspace_owner_id: ownerUserId,
              owner_phone: senderPhone,
              messages: ownerMessages,
              context: `WhatsApp owner command from ${ownerLabel ?? "workspace owner"}: ${msg.text}`,
              // Explicit research directives are already handled by the
              // master-research interceptor above. Running Firecrawl on every
              // owner message is what made replies take ~30-60 seconds.
              enable_research: false,
            }),
            // A slow model must never leave the owner waiting on a silent socket.
            signal: AbortSignal.timeout(20000),
          });
          const aiJson: any = await aiRes.json().catch(() => ({}));
          replyText = sanitizeAiReply(extractAiText(aiJson?.content ?? aiJson?.message ?? aiJson?.reply ?? aiJson));
          if (!aiRes.ok || !replyText) {
            replyText = "לא הצלחתי להשלים את הבקשה כרגע. אפשר לנסות שוב בניסוח קצר וממוקד.";
            companionAction = "intelligence_agent_soft_fallback";
          }
          meta = { ai_status: aiRes.status, sources: aiJson?.sources ?? null, research_sources: aiJson?.research_sources ?? null };
        }

        await sendRawWhatsApp(SUPABASE_URL, SERVICE_KEY, senderPhone, replyText, {
          admin,
          ownerUserId,
          label: ownerLabel,
          action: companionAction,
          markAi: true,
        });
        return jsonResponse({
          ok: true,
          companion: companionAction,
          owner_blocked_lead_autopilot: true,
          meta,
        });
      } catch (e) {
        const errMsg = e instanceof Error ? e.message : "unknown";
        console.error("wa-companion-router error (owner hard-block):", errMsg);
        // Even on internal error we DO NOT fall through to the lead pipeline.
        await sendRawWhatsApp(
          SUPABASE_URL,
          SERVICE_KEY,
          senderPhone,
          "נתקלתי בשגיאה זמנית בהפקת התוכן. נסה שוב בעוד רגע.",
          { admin, ownerUserId, label: ownerLabel, action: "owner_router_error", markAi: true },
        );
        return jsonResponse({ ok: false, owner_blocked_lead_autopilot: true, error: errMsg }, 200);
      }
    }

    // Non-owner → standard lead inbox pipeline.
    try {
      const result = await handleLeadInboxInbound(
        admin,
        SUPABASE_URL,
        SERVICE_KEY,
        senderPhone,
        messageId,
        msg.text,
        { senderName },
      );
      return jsonResponse(result);
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown";
      console.error("whatsapp-webhook inbox pipeline error:", message);
      await logIntegrationError({
        integration: "whatsapp",
        functionName: "whatsapp-webhook",
        errorMessage: message,
      });
      // Always 200 — never let an internal error trigger GreenAPI retry storms
      // or hide the inbound from the operator's monitoring.
      return jsonResponse({ ok: false, error: message, soft_fail: true }, 200);
    }
  }

  // 1. Whitelist check — only authorized Agents can feed the Strategy Bank.
  if (!LOVABLE_API_KEY) {
    await persistRawRecoveryMessage(admin, payload, rawBody, "lovable_api_key_missing");
    return jsonResponse({ ok: true, stored: true, ignored: "LOVABLE_API_KEY missing for knowledge pipeline" }, 200);
  }
  const { data: wl } = await admin
    .from("kb_whitelist")
    .select("user_id, label")
    .eq("phone_number", senderPhone)
    .maybeSingle();
  if (!wl) {
    return jsonResponse({ ok: true, ignored: "sender_not_whitelisted", phone: senderPhone });
  }
  const userId = wl.user_id as string;
  const senderLabel = (wl.label as string | null) ?? null;

  // 2. Per-type processing → produce { title, finalText, source_type, source_metadata }
  let title = "";
  let finalText = "";
  let sourceType: "text" | "audio" | "image" | "video" | "pdf" = "text";
  const sourceMetadata: Record<string, unknown> = {
    source: "WhatsApp",
    inbound_via: "whatsapp-webhook",
    sender_phone: senderPhone,
    sender_label: senderLabel,
    message_id: messageId ?? null,
  };
  let storedFilePath: string | null = null;

  try {
    if (msg.kind === "text") {
      finalText = msg.text;
      title = (msg.text.split(/\n|\. /)[0] || msg.text).slice(0, 120);
      sourceType = "text";
    } else if (msg.kind === "audio") {
      // Guard: MIME allow-list.
      if (!isSupportedMime(msg.mimeType, "audio")) {
        console.warn("whatsapp-webhook ignored unsupported audio", { messageId, mime: msg.mimeType });
        return jsonResponse({ ok: true, ignored: "unsupported_audio_mime", mime: msg.mimeType }, 200);
      }
      // Download → store private copy → transcribe → ingest text only.
      const { bytes, contentType } = await fetchBinary(msg.downloadUrl);
      // Guard: size cap (20MB).
      if (bytes.byteLength > MAX_FILE_BYTES) {
        console.warn("whatsapp-webhook ignored oversized audio", { messageId, bytes: bytes.byteLength });
        return jsonResponse({ ok: true, ignored: "audio_too_large", bytes: bytes.byteLength }, 200);
      }
      const ext = (msg.fileName?.match(/\.(\w+)$/i)?.[1] ?? "ogg").toLowerCase();
      const objectPath = `${userId}/whatsapp/${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const upload = await admin.storage
        .from(STORAGE_BUCKET)
        .upload(objectPath, bytes, {
          contentType: msg.mimeType ?? contentType ?? "audio/ogg",
          upsert: false,
        });
      if (!upload.error) storedFilePath = objectPath;
      else console.warn("storage upload failed (audio):", upload.error.message);

      finalText = await transcribeAudio(bytes, msg.mimeType ?? contentType ?? "audio/ogg", LOVABLE_API_KEY);
      title = `Voice Note · ${(finalText.split(/\n|\. /)[0] || "").slice(0, 110) || "WhatsApp"}`;
      sourceType = "audio";
      sourceMetadata.transcribed_via = "lovable-ai-gemini";
      if (msg.caption) sourceMetadata.caption = msg.caption;

      // Continuous-learning capture: if the transcript looks like an explicit
      // behavior rule, fire it into ingest-system-rule (fire-and-forget).
      try {
        const { hasSystemRuleTrigger } = await import("../_shared/system-rules.ts");
        if (hasSystemRuleTrigger(finalText)) {
          fetch(`${SUPABASE_URL}/functions/v1/ingest-system-rule`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${SERVICE_KEY}`,
              apikey: SERVICE_KEY,
            },
            body: JSON.stringify({
              text: finalText,
              source: "whatsapp_voice",
              role: "owner",
              workspace_owner_id: userId,
              actor_user_id: userId,
            }),
          }).catch((e) => console.warn("ingest-system-rule (voice) dispatch failed:", e));
        }
      } catch (e) {
        console.warn("voice rule capture failed:", e instanceof Error ? e.message : e);
      }
    } else {
      // media (image / video / document) — store privately, extract text via kb-ingest.
      // Guard: MIME allow-list per media kind.
      if (!isSupportedMime(msg.mimeType, msg.mediaKind)) {
        console.warn("whatsapp-webhook ignored unsupported media", { messageId, mime: msg.mimeType, kind: msg.mediaKind });
        return jsonResponse({ ok: true, ignored: "unsupported_media_mime", mime: msg.mimeType, kind: msg.mediaKind }, 200);
      }
      const { bytes, contentType } = await fetchBinary(msg.downloadUrl);
      // Guard: size cap (20MB).
      if (bytes.byteLength > MAX_FILE_BYTES) {
        console.warn("whatsapp-webhook ignored oversized media", { messageId, bytes: bytes.byteLength });
        return jsonResponse({ ok: true, ignored: "media_too_large", bytes: bytes.byteLength }, 200);
      }
      const safeName = (msg.fileName ?? "attachment").replace(/[^\w.\-]+/g, "_");
      const objectPath = `${userId}/whatsapp/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
      const upload = await admin.storage
        .from(STORAGE_BUCKET)
        .upload(objectPath, bytes, {
          contentType: msg.mimeType ?? contentType,
          upsert: false,
        });
      if (!upload.error) storedFilePath = objectPath;
      else console.warn("storage upload failed (media):", upload.error.message);

      // Hand off to kb-ingest, which already analyses media via Gemini and produces searchable text.
      const dataUrl = `data:${msg.mimeType ?? contentType};base64,${bytesToBase64(bytes)}`;
      title = msg.caption?.slice(0, 120) || (msg.fileName ?? `WhatsApp ${msg.mediaKind}`).slice(0, 120);
      sourceType = msg.mediaKind === "image" ? "image" : msg.mediaKind === "video" ? "video" : "pdf";

      const ingestRes = await fetch(`${SUPABASE_URL}/functions/v1/kb-ingest`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${SERVICE_KEY}`,
        },
        body: JSON.stringify({
          target_user_id: userId,
          title: `WhatsApp · ${title}`,
          file_data_url: dataUrl,
          mime_type: msg.mimeType ?? contentType,
          source_type: sourceType,
          source_metadata: {
            ...sourceMetadata,
            file_path: storedFilePath,
            original_filename: msg.fileName ?? null,
            media_kind: msg.mediaKind,
          },
        }),
      });
      const ingestJson = await ingestRes.json().catch(() => ({}));
      if (!ingestRes.ok) {
        throw new Error(`kb-ingest media failed: ${JSON.stringify(ingestJson).slice(0, 300)}`);
      }

      // Categorize using the title/caption as a proxy — full extracted text already lives in kb-ingest.
      const { tags, summary } = await categorizeContent(
        `${title}\n${msg.caption ?? ""}\n(media file: ${msg.fileName ?? "attachment"})`,
        LOVABLE_API_KEY,
      );
      // Patch the doc with tags + storage path.
      if (ingestJson?.document_id) {
        await admin
          .from("knowledge_documents")
          .update({
            file_path: storedFilePath,
            source_metadata: {
              ...sourceMetadata,
              file_path: storedFilePath,
              original_filename: msg.fileName ?? null,
              media_kind: msg.mediaKind,
              tags,
              summary,
            },
          })
          .eq("id", ingestJson.document_id);
      }

      // MASTER MULTIMODAL ANALYSIS — forward the binary as an attachment to
      // ai-agent so Rita produces a clean, structured Hebrew analysis
      // (key facts, action items, leads/listings to update) and reply with it
      // instead of a generic confirmation. Falls back to the standard
      // confirmation card if analysis fails.
      let masterReplyText = "";
      try {
        const analysisRes = await fetch(`${SUPABASE_URL}/functions/v1/ai-agent`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SERVICE_KEY}`,
            "x-actor-user-id": userId,
          },
          body: JSON.stringify({
            mode: "master_analysis",
            // Service-role dispatch: identify the workspace owner explicitly.
            workspace_owner_id: userId,
            context:
              `המשרד שלך קיבל קובץ ${sourceType === "image" ? "תמונה" : sourceType === "video" ? "וידאו" : "מסמך"} ב-WhatsApp` +
              (msg.caption ? ` עם הערה: "${msg.caption}"` : "") +
              `. נתח את הקובץ כקצין מודיעין: כותרת קצרה, 5-7 עובדות מרכזיות, פעולות מומלצות, וכל מספר/מחיר/כתובת שצריך לחלץ. עברית רהוטה, סעיפים נקיים, ללא em-dash.`,
            messages: [{
              role: "user",
              content: msg.caption || `נתח את הקובץ "${title}"`,
            }],
            attachments: [{
              name: msg.fileName ?? "attachment",
              mime: msg.mimeType ?? contentType,
              data_url: dataUrl,
            }],
          }),
        });
        const aj: any = await analysisRes.json().catch(() => ({}));
        const analysisText = String(aj?.content ?? aj?.message ?? "").trim();
        if (analysisRes.ok && analysisText) {
          masterReplyText = analysisText;
        } else {
          console.warn("master analysis non-fatal failure", analysisRes.status, JSON.stringify(aj).slice(0, 200));
        }
      } catch (e) {
        console.warn("master analysis dispatch threw:", e instanceof Error ? e.message : e);
      }

      if (masterReplyText) {
        const tagsLine = tags.length ? tags.map((t) => `#${t.replace(/\s+/g, "")}`).join(" ") : "#General";
        const header =
          sourceType === "image" ? "🖼️ ניתוח תמונה"
          : sourceType === "video" ? "🎬 ניתוח וידאו"
          : "📄 ניתוח מסמך";
        await sendRawWhatsApp(
          SUPABASE_URL, SERVICE_KEY, senderPhone,
          `${header} — ${title.slice(0, 80)}\n\n${masterReplyText.slice(0, 3400)}\n\nתיוג: ${tagsLine}\nהקובץ נשמר ב-Strategy Bank ויהיה זמין לפוסטים, תגובות ושיחות עתידיות.`,
        );
      } else {
        // Fallback to the standard confirmation card.
        await sendConfirmation(
          SUPABASE_URL,
          SERVICE_KEY,
          senderPhone,
          title,
          tags,
          sourceType,
        );
      }

      return jsonResponse({
        ok: true,
        document_id: ingestJson?.document_id,
        chunks: ingestJson?.chunks,
        tags,
        file_path: storedFilePath,
        master_analysis: !!masterReplyText,
      });
    }

    // Text + audio path → call kb-ingest with raw_text.
    const { tags, summary } = await categorizeContent(finalText, LOVABLE_API_KEY);

    const ingestRes = await fetch(`${SUPABASE_URL}/functions/v1/kb-ingest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SERVICE_KEY}`,
      },
      body: JSON.stringify({
        target_user_id: userId,
        title: `WhatsApp · ${title}`,
        raw_text: finalText,
        source_type: sourceType,
        source_metadata: {
          ...sourceMetadata,
          file_path: storedFilePath,
          tags,
          summary,
        },
      }),
    });
    const ingestJson = await ingestRes.json().catch(() => ({}));
    if (!ingestRes.ok) {
      throw new Error(`kb-ingest text/audio failed: ${JSON.stringify(ingestJson).slice(0, 300)}`);
    }

    // Patch file_path onto the document row for direct lookups.
    if (storedFilePath && ingestJson?.document_id) {
      await admin
        .from("knowledge_documents")
        .update({ file_path: storedFilePath })
        .eq("id", ingestJson.document_id);
    }

    await sendConfirmation(
      SUPABASE_URL,
      SERVICE_KEY,
      senderPhone,
      title,
      tags,
      sourceType,
    );

    return jsonResponse({
      ok: true,
      document_id: ingestJson?.document_id,
      chunks: ingestJson?.chunks,
      tags,
      file_path: storedFilePath,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "unknown";
    console.error("whatsapp-webhook pipeline error:", message);
    await logIntegrationError({
      integration: "whatsapp",
      functionName: "whatsapp-webhook",
      errorMessage: message,
    });
    // Acknowledge failures without sending a WhatsApp error reply. Returning 200
    // prevents provider retries from repeatedly notifying the owner.
    return jsonResponse({ ok: true, error: message, suppressed_reply: true }, 200);
  }
});

// ---------- confirmation helpers ----------

async function sendRawWhatsApp(
  supabaseUrl: string,
  serviceKey: string,
  phone: string,
  body: string,
  opts?: { admin?: SupabaseClient<any>; ownerUserId?: string | null; label?: string | null; action?: string | null; markAi?: boolean },
): Promise<void> {
  const leadId = opts?.admin
    ? await ensurePhoneConversationLead(opts.admin, phone, opts.ownerUserId ?? null, opts.label ?? null)
    : null;
  const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
    },
    body: JSON.stringify({
      phone_number: phone,
      lead_id: leadId ?? undefined,
      tenant_id: opts?.ownerUserId ?? undefined,
      force_official: true,
      body,
      ai_assisted: opts?.markAi === true,
      disclosure_language: opts?.markAi === true ? "he" : undefined,
    }),
  });
  const responseJson: any = await res.json().catch(() => ({}));
  if (!res.ok || responseJson?.success === false) {
    console.warn("send-whatsapp confirmation failed:", res.status, JSON.stringify(responseJson).slice(0, 200));
    await logIntegrationError({ integration: 'whatsapp', functionName: 'whatsapp-webhook', errorCode: res.status,
      errorMessage: 'Owner reply was not accepted', context: { reason: responseJson?.skipped ?? responseJson?.error ?? 'unknown', phone_last4: phone.slice(-4) } });
    throw new Error('owner_reply_not_accepted');
  }
  if (opts?.admin && opts.markAi && leadId) {
    const sentId = responseJson?.message_id ? String(responseJson.message_id) : null;
    try {
      if (sentId) {
        await opts.admin
          .from("messages")
          .update({ sender_type: "ai", ai_assisted: true })
          .eq("lead_id", leadId)
          .eq("metadata->>message_id", sentId);
      }
      const { data: existing } = sentId
        ? await opts.admin.from("messages").select("id").eq("metadata->>message_id", sentId).limit(1).maybeSingle()
        : { data: null } as any;
      if (!existing?.id) {
        await persistCompanionBubble(opts.admin, {
          phone,
          ownerUserId: opts.ownerUserId ?? null,
          label: opts.label ?? null,
          direction: "outbound",
          content: body,
          messageId: sentId || `companion-out:${crypto.randomUUID()}`,
          action: opts.action ?? null,
        });
      }
    } catch (e) {
      console.warn("companion outbound bubble correction failed:", e instanceof Error ? e.message : e);
    }
  }
}

async function sendConfirmation(
  supabaseUrl: string,
  serviceKey: string,
  phone: string,
  title: string,
  tags: string[],
  sourceType: string,
): Promise<void> {
  const tagsLine = tags.length ? tags.map((t) => `#${t.replace(/\s+/g, "")}`).join(" ") : "#General";
  const typeLabel =
    sourceType === "audio"
      ? "🎙️ הקלטה תומללה"
      : sourceType === "image"
      ? "🖼️ תמונה נותחה"
      : sourceType === "video"
      ? "🎬 וידאו נותח"
      : sourceType === "pdf"
      ? "📄 מסמך נקלט"
      : "✍️ הערה נשמרה";
  const body =
    `✅ נוסף ל-Strategy Bank\n` +
    `${typeLabel}\n` +
    `כותרת: ${title.slice(0, 120)}\n` +
    `תיוג: ${tagsLine}\n\n` +
    `הסוכן החכם יכול עכשיו ללמוד מזה ולהשתמש בזה בתשובות עתידיות.`;
  await sendRawWhatsApp(supabaseUrl, serviceKey, phone, body);
}
