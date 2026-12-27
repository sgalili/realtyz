import { reportDeployed } from "../_shared/deployMark.ts";
import { contactBlocked, SUPPRESSED_ERROR } from "../_shared/contactSuppression.ts";
import { stripStrayReplyPrefix } from "../_shared/ritaReplyClean.ts";
reportDeployed("send-whatsapp", "2026-12-27b");
import { personalWaAccess } from '../_shared/personalWaTrialRuntime.ts';
import { missingTemplateValues } from "../_shared/templateComponentsCheck.ts";
/**
 * send-whatsapp
 * ─────────────
 * Official Meta WhatsApp Business Cloud API gateway (WBA only).
 * Every outbound message is dispatched with
 *   POST https://graph.facebook.com/{version}/{phone-number-id}/messages
 * using the workspace's authorized WABA access token + phone number ID.
 *
 * Credentials are resolved from (in order):
 *   1. `wa_providers` row with provider_name='WBA' scoped by tenant_id/user_id
 *   2. META_WA_PHONE_NUMBER_ID / META_WA_ACCESS_TOKEN environment secrets
 *      (legacy aliases META_PHONE_NUMBER_ID / META_WHATSAPP_TOKEN also work)
 *
 * There is NO unofficial/legacy provider fallback.
 *
 * Standardized response shape:
 * {
 *   success: boolean,
 *   provider: 'WBA',
 *   message_id: string | null,
 *   error?: string,
 *   details?: unknown
 * }
 */
import { canContinueBrokerInvitation, canReplyToSilentVisitor } from '../_shared/officialReplyPolicy.ts';
import { requireCaller, enforceRequestScope } from "../_shared/authz.ts";
import { selectedWaRecipient } from '../_shared/recipientScopePolicy.ts';
import { resolveGreenCreds } from "../_shared/greenApiCreds.ts";
import { sendGreenApiFileByUrl, sendGreenApiText } from "../_shared/greenApi.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3.25.76";
import { appendDisclosure } from "../_shared/compliance.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";
import { profileGenderByAddress, personalizeMessage } from '../_shared/personalLanguage.ts';
import { canUseWaTemplate } from '../_shared/waTemplateAccess.ts';
import { whatsappCtaFallbackText, whatsappCtaPayload, whatsappChoicesPayload, whatsappChoicesFallbackText } from '../_shared/whatsappCta.ts';
import { ritaImagePayload } from '../_shared/ritaOpeningFlow.ts';
import { isSignatureTemplateName } from '../_shared/signatureTemplates.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const safeErrorDetails = (error: unknown) => ({
  name: error instanceof Error ? error.name : typeof error,
  message: error instanceof Error ? error.message : String(error),
  stack: error instanceof Error ? error.stack?.slice(0, 4000) : undefined,
});

const envPresence = () => ({
  has_meta_wa_access_token: !!Deno.env.get("META_WA_ACCESS_TOKEN"),
  has_meta_whatsapp_token: !!Deno.env.get("META_WHATSAPP_TOKEN"),
  has_meta_wa_phone_number_id: !!Deno.env.get("META_WA_PHONE_NUMBER_ID"),
  has_meta_phone_number_id: !!Deno.env.get("META_PHONE_NUMBER_ID"),
  meta_wa_api_version: Deno.env.get("META_WA_API_VERSION") ?? null,
  meta_api_version: Deno.env.get("META_API_VERSION") ?? null,
  whatsapp_api_version: Deno.env.get("WHATSAPP_API_VERSION") ?? null,
});

const BodySchema = z
  .object({
    // Either lead_id (recipient resolved server-side) OR phone_number must be provided.
    lead_id: z.string().uuid().optional(),
    phone_number: z.string().min(8).max(20).optional(),
    // Free-text body. Required for non-template sends.
    message: z.string().min(1).max(4096).optional(),
    // Backward-compatible alias used by older UI callsites.
    body: z.string().min(1).max(4096).optional(),
    // Template id. When provided, sends a template message using
    // { template_id, language, components? } instead of free text.
    template_id: z.string().min(1).max(120).optional(),
    template_language: z.string().min(2).max(20).optional(),
    template_components: z.array(z.unknown()).optional(),
    // Dynamic template variables. Keys may be placeholder names
    // ({{first_name}}) or positional indexes ("1", "2"). Missing values are
    // auto-filled from the lead / listing / workspace branding.
    template_variables: z.record(z.string().max(600)).optional(),
    // Optional listing used to resolve property-address variables.
    listing_id: z.string().uuid().optional(),
    // Tenant-scoped routing override (looks up wa_providers by tenant_id).
    tenant_id: z.string().uuid().optional(),


    // Optional file attachment (base64) for unified file send.
    file: z
      .object({
        base64: z.string().min(50),
        file_name: z.string().min(1).max(160),
        caption: z.string().max(1000).optional(),
        mime_type: z.string().optional(),
      })
      .optional(),
    // Accepted for backward compatibility with older callers; only "WBA" is
    // ever honored because Meta Cloud API is the sole supported gateway.
    force_provider: z.literal("WBA").optional(),
    // Compliance: when true, the message was AI-drafted. We append a subtle
    // "תוכן בסיוע AI" footer to the outbound text and log it on the message
    // row + audit_logs so the agent can prove disclosure.
    ai_assisted: z.boolean().optional(),
    rita_action_id: z.string().uuid().optional(),
    disclosure_language: z.enum(["he", "en"]).optional(),
    // OTP / system messages: always leave through the official Meta number,
    // whatever transport the workspace selected.
    force_official: z.boolean().optional(),
    visitor_reply_message_id: z.string().min(1).max(250).optional(),
    broker_id: z.string().uuid().optional(),
    broker_outreach_id: z.string().min(1).max(300).optional(),
    official_phone_number_id: z.string().regex(/^\d{5,30}$/).optional(),
    audio_url: z.string().url().optional(),
    // Public immutable brand media only; no arbitrary URLs or caption field.
    image_url: z.string().url().refine(value => /^https:\/\/toraff\.co\.il\/og-(brokers|market)\.png(?:\?v=\d+)?$/.test(value), 'Invalid opening image').optional(),
    cta_url: z.string().url().max(600).refine(value => value.startsWith('https://'), 'CTA URL must use HTTPS').optional(),
    cta_label: z.string().trim().min(1).max(20).optional(),
    // One quick reply button under a free text message (official number only).
    // Login code requested by the person themselves (whatsapp-auth, service caller only).
    login_code: z.boolean().optional(),
    reply_button: z.object({ id: z.string().trim().min(1).max(200), title: z.string().trim().min(1).max(20) }).optional(),
    // Rita's one-tap answers: up to 3 become buttons, 4 to 10 a list (official number only; text list elsewhere).
    choices: z.array(z.string().trim().min(1).max(96)).max(10).optional(),
    choices_multi: z.boolean().optional(),
    // Chat attachments for the personal line: short-lived signed links, sent as real media (image, PDF, voice).
    media: z.array(z.object({ url: z.string().url().max(2000), file_name: z.string().min(1).max(160), path: z.string().max(300).optional() })).max(10).optional(),
  })
  .refine((v) => !!v.lead_id || !!v.phone_number, {
    message: "lead_id or phone_number is required",
  })
  .refine((v) => !!v.message || !!v.body || !!v.template_id || !!v.audio_url || !!v.image_url || !!v.media?.length, {
    message: "message or template_id is required",
  })
  .refine((v) => !!v.broker_id === !!v.broker_outreach_id, {
    message: "broker_id and broker_outreach_id are required together",
  })
  .refine((v) => !!v.cta_url === !!v.cta_label, {
    message: "cta_url and cta_label are required together",
  });

type StdResponse = {
  success: boolean;
  provider: "WBA" | "GREEN_API";
  message_id: string | null;
  error?: string;
  details?: unknown;
};

type MetaError = {
  code?: number;
  error_subcode?: number;
  message?: string;
  type?: string;
};

const json = (body: StdResponse | { error: string } | { success: false; skipped: string }, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function normalizePhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (/^05\d{8}$/.test(digits)) return `972${digits.slice(1)}`;
  if (/^9725\d{8}$/.test(digits)) return digits;
  if (/^\d{10,15}$/.test(digits)) return digits; // generic international
  return null;
}

interface ResolvedProvider {
  name: "WBA";
  is_official: true;
  config: Record<string, unknown>;
  source: "workspace" | "central";
}

/** Project-level (central platform) Meta Cloud API credentials. */
function centralMetaConfig(): Record<string, unknown> | null {
  const phoneNumberId = Deno.env.get("META_WA_PHONE_NUMBER_ID") ?? Deno.env.get("META_PHONE_NUMBER_ID") ?? "";
  const accessToken = Deno.env.get("META_WA_ACCESS_TOKEN") ?? Deno.env.get("META_WHATSAPP_TOKEN") ?? "";
  if (!phoneNumberId || !accessToken) return null;
  return {
    phone_number_id: phoneNumberId,
    access_token: accessToken,
    api_version:
      Deno.env.get("META_WA_API_VERSION") ??
      Deno.env.get("META_API_VERSION") ??
      Deno.env.get("WHATSAPP_API_VERSION") ??
      "v26.0",
  };
}

/**
 * Resolve the official Meta WBA credentials for this workspace.
 * Only `wa_providers` rows with provider_name='WBA' are considered; if none
 * exist we fall back to the project-level Meta env secrets.
 *
 * When the workspace is configured for 'official_meta' (`preferCentral`), the
 * central platform Meta Cloud API number is used first, and the workspace's
 * own registered WABA row is only a fallback.
 */
async function resolveProvider(
  admin: SupabaseClient<any>,
  userId: string | null,
  tenantId: string | null,
  preferCentral = false,
  expectedPhoneNumberId?: string,
): Promise<ResolvedProvider | null> {
  if (preferCentral) {
    const central = centralMetaConfig();
    if (central && (!expectedPhoneNumberId || central.phone_number_id === expectedPhoneNumberId)) return { name: "WBA", is_official: true, config: central, source: "central" };
  }
  const tryRows = async (column: "tenant_id" | "user_id", value: string) => {

    const { data: rows } = await admin
      .from("wa_providers")
      .select("provider_name, config, is_active, updated_at")
      .eq(column, value)
      .eq("provider_name", "WBA")
      .eq("is_active", true)
      .order("updated_at", { ascending: false });
    return (rows ?? []) as Array<{ config: Record<string, unknown> }>;
  };

  const pick = (list: Array<{ config: Record<string, unknown> }>): ResolvedProvider | null => {
    // Never stop at the newest row: partially-registered WABA rows (no
    // phone_number_id / access_token yet) must be skipped in favour of a row
    // that actually carries usable Cloud API credentials.
    for (const row of list) {
      const cfg = row?.config ?? {};
      if (cfg.phone_number_id && cfg.access_token && (!expectedPhoneNumberId || String(cfg.phone_number_id) === expectedPhoneNumberId)) {
        return { name: "WBA", is_official: true, config: cfg, source: "workspace" };
      }
    }
    return null;
  };



  const ids = [tenantId, userId].filter(Boolean) as string[];
  for (const id of ids) {
    const hit = pick(await tryRows("tenant_id", id)) ?? pick(await tryRows("user_id", id));
    if (hit) return hit;
  }

  // Team members don't own the WhatsApp Business number — fall back to the
  // workspace owner's credentials.
  for (const id of ids) {
    const { data: prof } = await admin
      .from("profiles")
      .select("active_workspace_owner_id, workspace_owner_id")
      .eq("id", id)
      .maybeSingle();
    const owner = ((prof as any)?.active_workspace_owner_id ?? (prof as any)?.workspace_owner_id) as string | null;
    if (owner && !ids.includes(owner)) {
      const hit = pick(await tryRows("tenant_id", owner)) ?? pick(await tryRows("user_id", owner));
      if (hit) return hit;
    }
  }

  // Shared platform number: the official Meta WABA number is the same for every
  // workspace, so a workspace whose own row is only partially registered (no
  // phone_number_id / access_token yet) must still send through the platform
  // row instead of failing with "WhatsApp not connected". This also covers
  // cron/server-to-server paths where no user JWT was present.
  {
    const { data: rows } = await admin
      .from("wa_providers")
      .select("provider_name, config, is_active, is_official, updated_at")
      .eq("provider_name", "WBA")
      .eq("is_active", true)
      .eq("is_official", true)
      .order("updated_at", { ascending: false })
      .limit(50);
    // Prefer authorized rows, but if none of them carry usable credentials fall
    // back to any official row that does (the official number is platform-wide).
    const authorized = (rows ?? []).filter((row: any) => row?.config?.authorized !== false);
    const hit = pick(authorized as Array<{ config: Record<string, unknown> }>) ?? pick((rows ?? []) as Array<{ config: Record<string, unknown> }>);
    if (hit) return hit;
  }

  // Project-level Meta Cloud API secrets.
  const central = centralMetaConfig();
  if (central && (!expectedPhoneNumberId || central.phone_number_id === expectedPhoneNumberId)) return { name: "WBA", is_official: true, config: central, source: "central" };

  return null;
}

/**
 * Resolve the workspace that owns this send. The transport itself is fixed:
 * WhatsApp always leaves through the official Meta Cloud API, so this only
 * resolves the owning workspace id used for provider credentials and logging.
 */
async function resolveWorkspaceOwner(
  admin: SupabaseClient<any>,
  userId: string | null,
  tenantId: string | null,
): Promise<{ mode: "official_meta" | "qr_session"; owner_id: string | null }> {
  const ids = [tenantId, userId].filter(Boolean) as string[];
  const candidates = [...ids];
  for (const id of ids) {
    const { data: prof } = await admin
      .from("profiles")
      .select("active_workspace_owner_id, workspace_owner_id")
      .eq("id", id)
      .maybeSingle();
    const owner = ((prof as any)?.active_workspace_owner_id ?? (prof as any)?.workspace_owner_id) as string | null;
    if (owner && !candidates.includes(owner)) candidates.push(owner);
  }
  for (const id of candidates) {
    const { data } = await admin
      .from("workspace_whatsapp_settings")
      .select("*")
      .eq("workspace_owner_id", id)
      .maybeSingle();
    if ((data as any)?.workspace_owner_id) {
      // The chosen default sender wins; older workspaces fall back to the connection type.
      const mode = String((data as any)?.default_sender ?? (data as any)?.connection_type ?? "official_meta") === "qr_session"
        ? "qr_session" as const
        : "official_meta" as const;
      return { mode, owner_id: id };
    }
  }
  return { mode: "official_meta", owner_id: candidates[0] ?? null };
}

/**
 * Meta rejects template parameters that are empty or contain newlines, tabs or
 * runs of 4+ spaces — such a send fails (or gets dropped) even though the API
 * may hand back a wamid. Normalize every value before it goes on the wire.
 */
function sanitizeTemplateParam(value: string): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{4,}/g, "   ")
    .trim()
    .slice(0, 1024);
}

/**
 * Build the Meta `components` payload for an approved template.
 *
 * Supports both positional ({{1}}) and named ({{first_name}}) placeholders —
 * named ones require `parameter_name` per Meta's Cloud API spec.
 * Returns the missing placeholder names so the caller can fail loudly instead
 * of shipping empty parameters that Meta silently refuses to deliver.
 */
function buildTemplateComponents(
  bodyText: string,
  values: Record<string, string>,
): { components: unknown[]; missing: string[] } {
  const keys: string[] = [];
  const re = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bodyText)) !== null) {
    if (!keys.includes(m[1])) keys.push(m[1]);
  }
  if (!keys.length) return { components: [], missing: [] };
  const missing: string[] = [];
  const parameters = keys.map((key) => {
    const text = sanitizeTemplateParam(values[key] ?? values[key.toLowerCase()] ?? "");
    if (!text) missing.push(key);
    return /^\d+$/.test(key)
      ? { type: "text", text }
      : { type: "text", parameter_name: key, text };
  });
  return { components: [{ type: "body", parameters }], missing };
}


/**
 * Collect the dynamic values a template may reference: lead name, property
 * address and the workspace's business name — merged with caller overrides.
 */
async function buildTemplateVariables(
  admin: SupabaseClient<any>,
  opts: {
    leadId?: string | null;
    listingId?: string | null;
    ownerId?: string | null;
    overrides?: Record<string, string>;
  },
): Promise<Record<string, string>> {
  const values: Record<string, string> = {};

  let leadName = "";
  let listingId = opts.listingId ?? null;
  if (opts.leadId) {
    const { data: lead } = await admin
      .from("leads")
      .select("full_name, city, linked_listing_id")
      .eq("id", opts.leadId)
      .maybeSingle();
    leadName = String((lead as any)?.full_name ?? "");
    listingId = listingId ?? ((lead as any)?.linked_listing_id ?? null);
  }

  let address = "";
  if (listingId) {
    const { data: listing } = await admin
      .from("listings")
      .select("address, house_number, apartment_number, city, property_title")
      .eq("id", listingId)
      .maybeSingle();
    const l = (listing ?? {}) as any;
    if (l) {
      const street = [l.address, l.house_number].filter(Boolean).join(" ").trim();
      address = [street, l.city].filter(Boolean).join(", ") || String(l.property_title ?? "");
    }
  }

  let businessName = "";
  if (opts.ownerId) {
    const { data: brand } = await admin
      .from("white_label_settings")
      .select("agency_name")
      .eq("user_id", opts.ownerId)
      .maybeSingle();
    businessName = String((brand as any)?.agency_name ?? "");
    if (!businessName) {
      const { data: prof } = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", opts.ownerId)
        .maybeSingle();
      businessName = String((prof as any)?.full_name ?? "");
    }
  }

  const first = leadName.trim().split(/\s+/)[0] ?? "";
  const assign = (keys: string[], value: string) => {
    if (!value) return;
    for (const k of keys) values[k] = value;
  };
  assign(["lead_name", "name", "full_name", "customer_name", "client_name"], leadName);
  assign(["first_name", "firstname"], first || leadName);
  assign(["property_address", "address", "property", "listing_address"], address);
  assign(["business_name", "agency_name", "company_name", "broker_name"], businessName);

  // Caller-supplied values always win.
  for (const [k, v] of Object.entries(opts.overrides ?? {})) {
    if (v != null && v !== "") values[k] = v;
  }

  // Positional fallback: {{1}}, {{2}}, {{3}} → lead name, address, business.
  const positional = [values.lead_name ?? first, values.property_address ?? "", values.business_name ?? ""];
  positional.forEach((v, i) => {
    const key = String(i + 1);
    if (values[key] == null && v) values[key] = v;
  });

  return values;
}


async function sendViaWba(
  cfg: Record<string, unknown>,
  phone: string,
  message: string | null,
  file?: { base64: string; file_name: string; caption?: string; mime_type?: string },
  template?: { id: string; language?: string; components?: unknown[] },
  cta?: { url: string; label: string },
  imageUrl?: string,
  replyButton?: { id: string; title: string },
  choices?: { items: string[]; multi: boolean },
): Promise<StdResponse> {
  const phoneNumberId = String(cfg.phone_number_id ?? "");
  const accessToken = String(cfg.access_token ?? "");
  const apiVersion = String(cfg.api_version ?? "v26.0");
  if (!phoneNumberId || !accessToken) {
    return {
      success: false,
      provider: "WBA",
      message_id: null,
      error: "WBA not configured",
    };
  }
  if (phoneNumberId.startsWith("+") || /[^0-9]/.test(phoneNumberId)) {
    return {
      success: false,
      provider: "WBA",
      message_id: null,
      error: "Invalid WBA phone_number_id",
      details: { error: { code: 100, message: "phone_number_id must be the numeric Meta node ID, not a phone number" } },
    };
  }
  const baseUrl = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;

  // Choose payload: template (preferred when provided) vs free-text.
  const payload = imageUrl ? ritaImagePayload(phone, imageUrl) : template
    ? {
        messaging_product: "whatsapp",
        to: phone,
        type: "template",
        template: {
          name: template.id,
          language: { code: template.language ?? "he" },
          components: template.components ?? [],
        },
      }
    : choices?.items.length && !cta && !replyButton ? whatsappChoicesPayload(phone, message ?? "", choices.items, choices.multi)
    : whatsappCtaPayload(phone, message ?? "", cta, replyButton);

  let textRes: Response;
  let textJson: any = {};
  try {
    textRes = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });
    textJson = await textRes.json().catch(() => ({}));
  } catch (error) {
    console.error("send-whatsapp Meta text request threw", {
      phone_number_id_last4: phoneNumberId.slice(-4),
      phone_last4: phone.slice(-4),
      api_version: apiVersion,
      error: safeErrorDetails(error),
    });
    return {
      success: false,
      provider: "WBA",
      message_id: null,
      error: "WBA network request failed",
      details: { error: safeErrorDetails(error) },
    };
  }
  if (!textRes.ok) {
    console.error("send-whatsapp Meta text rejected", {
      status: textRes.status,
      phone_number_id_last4: phoneNumberId.slice(-4),
      phone_last4: phone.slice(-4),
      api_version: apiVersion,
      meta_error: textJson?.error ?? textJson,
    });
    return {
      success: false,
      provider: "WBA",
      message_id: null,
      error: `WBA send failed (${textRes.status})`,
      details: textJson,
    };
  }
  const textMsgId = textJson?.messages?.[0]?.id ?? null;

  if (!file) {
    return { success: true, provider: "WBA", message_id: textMsgId };
  }

  // Upload media → send document. (Two-step per WBA spec.)
  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  const mime = file.mime_type ?? "application/octet-stream";
  const uploadForm = new FormData();
  uploadForm.append("messaging_product", "whatsapp");
  uploadForm.append("type", mime);
  uploadForm.append("file", new Blob([bytes], { type: mime }), file.file_name);

  let upRes: Response;
  let upJson: any = {};
  try {
    upRes = await fetch(
      `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/media`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: uploadForm,
      },
    );
    upJson = await upRes.json().catch(() => ({}));
  } catch (error) {
    console.error("send-whatsapp Meta media upload threw", {
      phone_number_id_last4: phoneNumberId.slice(-4),
      phone_last4: phone.slice(-4),
      api_version: apiVersion,
      error: safeErrorDetails(error),
    });
    return {
      success: false,
      provider: "WBA",
      message_id: textMsgId,
      error: "WBA media upload network request failed",
      details: { error: safeErrorDetails(error) },
    };
  }
  if (!upRes.ok || !upJson?.id) {
    console.error("send-whatsapp Meta media upload rejected", {
      status: upRes.status,
      phone_number_id_last4: phoneNumberId.slice(-4),
      phone_last4: phone.slice(-4),
      api_version: apiVersion,
      meta_error: upJson?.error ?? upJson,
    });
    return {
      success: false,
      provider: "WBA",
      message_id: textMsgId,
      error: `WBA media upload failed (${upRes.status})`,
      details: upJson,
    };
  }

  let docRes: Response;
  let docJson: any = {};
  try {
    docRes = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone,
        type: "document",
        document: {
          id: upJson.id,
          filename: file.file_name,
          caption: file.caption ?? undefined,
        },
      }),
    });
    docJson = await docRes.json().catch(() => ({}));
  } catch (error) {
    console.error("send-whatsapp Meta document request threw", {
      phone_number_id_last4: phoneNumberId.slice(-4),
      phone_last4: phone.slice(-4),
      api_version: apiVersion,
      error: safeErrorDetails(error),
    });
    return {
      success: false,
      provider: "WBA",
      message_id: textMsgId,
      error: "WBA document network request failed",
      details: { error: safeErrorDetails(error) },
    };
  }
  if (!docRes.ok) {
    console.error("send-whatsapp Meta document rejected", {
      status: docRes.status,
      phone_number_id_last4: phoneNumberId.slice(-4),
      phone_last4: phone.slice(-4),
      api_version: apiVersion,
      meta_error: docJson?.error ?? docJson,
    });
    return {
      success: false,
      provider: "WBA",
      message_id: textMsgId,
      error: `WBA document send failed (${docRes.status})`,
      details: docJson,
    };
  }

  return {
    success: true,
    provider: "WBA",
    message_id: docJson?.messages?.[0]?.id ?? textMsgId,
  };
}

/**
 * Classify a Meta failure into an actionable category so permission /
 * token-scope problems are never buried inside a generic "send failed".
 */
type WaErrorCategory =
  | "permission_scope"
  | "token_expired"
  | "token_invalid"
  | "config"
  | "template"
  | "session_window"
  | "recipient"
  | "rate_limit"
  | "account_suspended"
  | "network"
  | "unknown";

function classifyMetaError(
  raw: string,
  meta: MetaError = {},
): { category: WaErrorCategory; hebrew: string } {
  const code = Number(meta?.code ?? 0);
  const subcode = Number(meta?.error_subcode ?? 0);
  const msg = `${meta?.message ?? ""} ${raw ?? ""}`;

  // ── Token scope / permission failures ──────────────────────────────
  if (/whatsapp_business_messaging/i.test(msg)) {
    return {
      category: "permission_scope",
      hebrew:
        "חסרה ההרשאה whatsapp_business_messaging לטוקן של Meta — יש להוסיף את ההרשאה לאפליקציה ולהנפיק טוקן חדש",
    };
  }
  if (/whatsapp_business_management/i.test(msg)) {
    return {
      category: "permission_scope",
      hebrew:
        "חסרה ההרשאה whatsapp_business_management לטוקן של Meta — יש להוסיף את ההרשאה בהגדרות האפליקציה ולחבר מחדש",
    };
  }
  if (code === 190) {
    if (subcode === 463 || /expired/i.test(msg)) {
      return {
        category: "token_expired",
        hebrew:
          "טוקן הגישה של Meta פג תוקף (ככל הנראה טוקן בדיקה זמני) — יש להנפיק טוקן קבוע (System User) ולחבר מחדש בהגדרות",
      };
    }
    if (subcode === 467) {
      return {
        category: "token_invalid",
        hebrew: "טוקן הגישה של Meta אינו תקף יותר — יש לחבר מחדש את חשבון וואטסאפ העסקי",
      };
    }
    return {
      category: "token_expired",
      hebrew: "פג תוקף ההרשאה של Meta — יש לחבר מחדש את חשבון וואטסאפ העסקי",
    };
  }
  if (code === 200 || code === 299 || code === 10 || code === 3 || code === 4001) {
    return {
      category: "permission_scope",
      hebrew:
        "לטוקן של Meta אין הרשאה לשלוח מהמספר הזה — יש לוודא שהמשתמש/האפליקציה מורשים ל-WABA ושכל ההרשאות (whatsapp_business_messaging) אושרו",
    };
  }
  if (code === 100 && (subcode === 33 || /does not exist|cannot be loaded|permission/i.test(msg))) {
    return {
      category: subcode === 33 ? "config" : "permission_scope",
      hebrew:
        subcode === 33
          ? "Phone Number ID שגוי — יש להזין את מזהה המספר המספרי מ-Meta, לא את מספר הטלפון"
          : "אין גישה למשאב הזה ב-Meta — הטוקן אינו מורשה ל-Phone Number ID / WABA שהוגדרו",
    };
  }

  switch (code) {
    case 131008:
      return { category: "template", hebrew: "חסר פרמטר בתבנית וואטסאפ — בדוק את משתני התבנית המאושרת" };
    case 131047:
      return {
        category: "session_window",
        hebrew: "חלון 24 השעות נסגר — אפשר לשלוח רק תבנית מאושרת עד שהלקוח יגיב שוב",
      };
    case 131026:
      return { category: "recipient", hebrew: "המספר אינו רשום בוואטסאפ או שאינו יכול לקבל הודעות" };
    case 131058:
      return {
        category: "template",
        hebrew:
          "התבנית hello_world נתמכת רק במספרי הבדיקה של Meta. מהמספר העסקי שלך יש לשלוח תבנית מאושרת משלך (סנכרן תבניות בהגדרות ובחר אחת מהן)",
      };
    case 132000:
    case 132001:
    case 132012:
      return { category: "template", hebrew: "תבנית הוואטסאפ אינה מאושרת או שאינה תואמת לשפה/משתנים שהוגדרו" };

    case 131051:
      return { category: "unknown", hebrew: "סוג ההודעה אינו נתמך על ידי וואטסאפ" };
    case 100:
      return { category: "config", hebrew: "פרטי החשבון שגויים — יש לוודא Phone Number ID ו-WABA ID בהגדרות" };
    case 80007:
    case 130429:
      return { category: "rate_limit", hebrew: "חריגה ממכסת השליחה של Meta — נסה שוב בעוד מספר דקות" };
    case 131031:
      return { category: "account_suspended", hebrew: "חשבון וואטסאפ העסקי מושהה על ידי Meta" };
    default:
      break;
  }

  if (/OAuth|access token|token scope|permission/i.test(msg)) {
    return {
      category: "permission_scope",
      hebrew: "בעיית הרשאות בטוקן של Meta — יש לבדוק את ההרשאות ולהנפיק טוקן חדש",
    };
  }
  if (/phone_number_id/i.test(raw)) {
    return {
      category: "config",
      hebrew: "Phone Number ID שגוי — יש להזין את מזהה המספר המספרי מ-Meta, לא את מספר הטלפון",
    };
  }
  if (/not configured|No active WhatsApp provider/i.test(raw)) {
    return {
      category: "config",
      hebrew: "חשבון וואטסאפ העסקי אינו מחובר — יש להתחבר בהגדרות הערוצים",
    };
  }
  if (/network request failed/i.test(raw)) {
    return { category: "network", hebrew: "השרת של Meta לא זמין כרגע — נסה שוב בעוד רגע" };
  }
  if (/Invalid phone number/i.test(raw)) return { category: "recipient", hebrew: "מספר טלפון לא תקין" };
  if (/Lead not found/i.test(raw)) return { category: "recipient", hebrew: "לא נמצא מספר טלפון למתעניין הזה" };
  return { category: "unknown", hebrew: "שליחת ההודעה בוואטסאפ נכשלה — נסה שוב" };
}

/**
 * Translate a raw Meta failure into a short Hebrew sentence the
 * broker can act on. The raw provider payload is never shown in the UI.
 */
function humanizeWaError(raw: string, meta: MetaError = {}): string {
  return classifyMetaError(raw, meta).hebrew;
}


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const __caller = await requireCaller(req, ["service", "cron", "user"]);
  if (__caller instanceof Response) return __caller;
  const __scope = await enforceRequestScope(req, __caller);
  if (__scope) return __scope;
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    let rawBody: unknown = null;
    try {
      rawBody = await req.json();
    } catch {
      return json({
        success: false,
        provider: "WBA",
        message_id: null,
        error: "Invalid JSON body",
      }, 400);
    }
    const parsed = BodySchema.safeParse(rawBody);
    if (!parsed.success) {
      const flat = parsed.error.flatten();
      const formMsg = flat.formErrors?.[0];
      const fieldMsg = Object.entries(flat.fieldErrors)
        .map(([k, v]) => `${k}: ${(v as string[])?.[0]}`)
        .join("; ");
      const errMsg = formMsg || fieldMsg || "Invalid request body";
      console.error("send-whatsapp validation failed:", errMsg, flat);
      return json({
        success: false,
        provider: "WBA",
        message_id: null,
        error: errMsg,
        details: flat,
      }, 400);
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
      console.error("send-whatsapp missing backend env", {
        has_supabase_url: !!SUPABASE_URL,
        has_service_role_key: !!SERVICE_ROLE_KEY,
        has_anon_key: !!ANON_KEY,
      });
      return json({
        success: false,
        provider: "WBA",
        message_id: null,
        error: "Backend environment is not configured",
      }, 500);
    }
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    const profileReader: Parameters<typeof profileGenderByAddress>[0] = {
      from: () => ({ select: () => ({ eq: (field, value) => ({ maybeSingle: async () => {
        const { data, error } = await admin.from('profiles').select('gender').eq(field, value).maybeSingle();
        return { data: data ? { gender: data.gender } : null, error };
      } }) }) }),
    };

    // Caller identification:
    //  - If a Bearer JWT is supplied, resolve the user.
    //  - If the service-role key is supplied (server-to-server), trust the caller
    //    and use the explicit tenant_id/lead_id only.
    let userId: string | null = null;
    const authHeader = req.headers.get("Authorization") ?? "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (bearer && bearer !== SERVICE_ROLE_KEY) {
      try {
        const userClient = createClient(SUPABASE_URL, ANON_KEY, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data } = await userClient.auth.getUser();
        userId = data.user?.id ?? null;
      } catch {
        userId = null;
      }
    }

    // A selected lead owns both the destination and the routing workspace.
    let rawPhone = parsed.data.phone_number ?? "";
    let routingTenantId = parsed.data.tenant_id ?? null;
    if (parsed.data.lead_id) {
      const { data: lead, error: leadErr } = await admin
        .from("leads")
        .select("phone_number, workspace_owner_id")
        .eq("id", parsed.data.lead_id)
        .maybeSingle();
      if (leadErr) return json({ success: false, error: 'lead_lookup_failed' }, 503);
      const recipient = selectedWaRecipient(lead, parsed.data.phone_number, routingTenantId, normalizePhone);
      if ('error' in recipient) {
        return json({ success: false, provider: 'WBA', message_id: null, error: recipient.error }, 403);
      }
      rawPhone = recipient.phone;
      routingTenantId = recipient.workspace;
    }

    const phone = normalizePhone(rawPhone);
    if (!phone) {
      return json({
        success: false,
        provider: "WBA",
        message_id: null,
        error: "Invalid phone number",
      }, 400);
    }
    // Removal list: an answer goes out only while the person wrote to us in the last 24 hours.
    if (await contactBlocked(admin, phone, { allowReply: true })) {
      return json({ success: false, provider: "WBA", message_id: null, error: SUPPRESSED_ERROR }, 409);
    }

    // Signed-in callers may only message a contact they are authorized for:
    // a lead (lead_id is scope-checked above) or a phone that belongs to a lead
    // in a workspace they can access, or their own number. Super Admins and
    // internal service/cron callers keep full routing.
    if (__caller.kind === "user" && !parsed.data.lead_id) {
      const uid = __caller.userId;
      const { data: sa } = await admin.from("user_roles").select("role").eq("user_id", uid).eq("role", "super_admin").limit(1).maybeSingle();
      if (!sa) {
        const local = phone.startsWith("972") ? `0${phone.slice(3)}` : phone;
        const variants = Array.from(new Set([phone, local, `+${phone}`]));
        const { data: own } = await admin.from("profiles").select("id").eq("id", uid).in("phone", variants).limit(1).maybeSingle();
        let allowed = !!own;
        if (!allowed) {
          const { data: mems } = await admin.from("workspace_memberships").select("workspace_owner_id").eq("user_id", uid).limit(200);
          const owners = Array.from(new Set([uid, ...((mems ?? []) as any[]).map((m) => String(m.workspace_owner_id))]));
          const { data: hit } = await admin.from("leads").select("id").in("workspace_owner_id", owners).in("phone_number", variants).limit(1).maybeSingle();
          allowed = !!hit;
        }
        if (!allowed) return json({ success: false, provider: "WBA", message_id: null, error: "ניתן לשלוח רק לליד במרחב העבודה" }, 403);
      }
    }

    // Also fence the already-published voice adapter while its draft-only UI is awaiting publication.
    if (__caller.kind === 'service' && (parsed.data.template_id === 'rita_property_links_v1' || (parsed.data.message ?? parsed.data.body ?? '').includes('בהמשך לבקשה בשיחה, אלו הקישורים לנכסים שעליהם דיברנו:'))) return json({ success: false, error: 'קישורי ריטה בשיחה קולית נשמרים כטיוטה בלבד ונדרשים לאישור מפורש בחלון הלקוחות' }, 409);
    if (parsed.data.ai_assisted === true) {
      if (__caller.kind !== 'service' || !parsed.data.rita_action_id || !parsed.data.lead_id) return json({ success: false, error: 'נדרש אישור מפורש לנמען ולתוכן המלא לפני שליחת וואטסאפ על ידי ריטה' }, 409);
      const action = await admin.from('rita_conversation_actions').select('status,workspace_owner_id,requested_by,result').eq('id', parsed.data.rita_action_id).eq('status', 'running').maybeSingle();
      const approved = action.data?.result as { approved_target?: string; approved_content?: string; approved_by?: string } | null;
      if (action.error || !action.data || !approved || approved.approved_target !== parsed.data.lead_id || approved.approved_content !== (parsed.data.message ?? parsed.data.body) || approved.approved_by !== action.data.requested_by || action.data.workspace_owner_id !== routingTenantId) return json({ success: false, error: 'אישור השליחה אינו תואם לנמען ולתוכן המדויקים' }, 409);
    }
    // Owning workspace (credentials + logging). Transport is always Meta Cloud.
    const { data: silent, error: silenceError } = await admin.rpc('admin_onboarding_recipient_silent', { _phone: phone });
    if (silenceError) return json({ success: false, error: 'onboarding_delivery_guard_unavailable' }, 503);
    if (__caller.kind === 'user' && (parsed.data.visitor_reply_message_id || parsed.data.broker_id || parsed.data.broker_outreach_id || parsed.data.official_phone_number_id || parsed.data.image_url)) return json({ success: false, error: 'Internal reply routing only' }, 403);
    if (parsed.data.image_url && (!parsed.data.force_official || parsed.data.message || parsed.data.body || parsed.data.template_id || parsed.data.file || parsed.data.audio_url || parsed.data.cta_url)) return json({ error: 'Opening image must be a separate official message without a caption' }, 400);
    // A login code the person just asked for is not onboarding outreach, so silence never blocks it.
    if (silent === true && !(__caller.kind === 'service' && parsed.data.login_code === true)) {
      // Silence blocks automatic onboarding outreach, not a claimed customer-initiated reply.
      let visitorReply = false;
      if (__caller.kind === 'service' && parsed.data.force_official && parsed.data.visitor_reply_message_id) {
        const { data: inbound, error: inboundError } = await admin.from('visitor_whatsapp_messages')
          .select('message_id,phone,state,created_at').eq('message_id', parsed.data.visitor_reply_message_id).eq('phone', phone)
          .eq('state', 'claimed').gte('created_at', new Date(Date.now() - 86400000).toISOString()).maybeSingle();
        if (inboundError) return json({ success: false, error: 'visitor_reply_guard_unavailable' }, 503);
        visitorReply = canReplyToSilentVisitor({ serviceCaller: true, forceOfficial: true, phone, messageId: parsed.data.visitor_reply_message_id, record: inbound, now: Date.now() });
      }
      let brokerInvitationReply = false;
      if (__caller.kind === 'service' && parsed.data.force_official && parsed.data.broker_id && parsed.data.broker_outreach_id) {
        const [contactResult, journeyResult] = await Promise.all([
          admin.from('broker_whatsapp_contacts').select('broker_id,workspace_owner_id,whatsapp_phone')
            .eq('broker_id', parsed.data.broker_id).eq('workspace_owner_id', parsed.data.broker_id).eq('whatsapp_phone', phone).maybeSingle(),
          admin.from('broker_outreach_journeys').select('broker_id,outreach_message_id,outreach_channel,enabled,interested_at,opted_out_at')
            .eq('broker_id', parsed.data.broker_id).eq('outreach_message_id', parsed.data.broker_outreach_id).maybeSingle(),
        ]);
        if (contactResult.error || journeyResult.error) return json({ success: false, error: 'broker_invitation_reply_guard_unavailable' }, 503);
        brokerInvitationReply = canContinueBrokerInvitation({
          serviceCaller: true, forceOfficial: true, phone, brokerId: parsed.data.broker_id, outreachId: parsed.data.broker_outreach_id,
          contact: contactResult.data, journey: journeyResult.data, now: Date.now(),
        });
      }
      if (!visitorReply && !brokerInvitationReply) return json({ success: false, skipped: 'admin_onboarding_silent' });
    }
    const routing = await resolveWorkspaceOwner(admin, userId, routingTenantId);
    if (parsed.data.template_id === 'invitation_to_realestate_brokers') {
      let templateOwner = routingTenantId;
      if (bearer !== SERVICE_ROLE_KEY) {
        if (!userId) return json({ error: 'Authentication required' }, 401);
        const scoped = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
        const { data: activeOwner, error } = await scoped.rpc('current_workspace_owner');
        if (error) return json({ error: 'Workspace authorization required' }, 403);
        templateOwner = activeOwner;
      }
      if (!canUseWaTemplate(parsed.data.template_id, templateOwner)) return json({ error: 'התבנית זמינה רק בסביבת העבודה של ריטה' }, 403);
      routing.owner_id = templateOwner;
    }
    // Audio-only IVR copies: authenticated, workspace-authorized and inside Meta's session window.
    if (parsed.data.audio_url) {
      if (!userId || !parsed.data.lead_id) return json({ error: 'Authenticated workspace lead required' }, 403);
      const scoped = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
      const { data: owner } = await scoped.rpc('current_workspace_owner');
      const { data: lead } = await scoped.from('leads').select('id').eq('id', parsed.data.lead_id).eq('workspace_owner_id', owner).maybeSingle();
      if (!owner || !lead) return json({ error: 'Lead outside workspace' }, 403);
      const audio = new URL(parsed.data.audio_url);
      if (audio.origin !== new URL(SUPABASE_URL).origin || !audio.pathname.startsWith(`/storage/v1/object/sign/ivr-audio/${owner}/`)) return json({ error: 'Audio outside workspace' }, 403);
      const { data: inbound } = await scoped.from('messages').select('id').eq('lead_id', lead.id).eq('direction', 'inbound').eq('channel', 'whatsapp').gte('created_at', new Date(Date.now() - 86400000).toISOString()).limit(1);
      if (!inbound?.length) return json({ error: 'חלון 24 השעות סגור; לא ניתן לשלוח קובץ אודיו' }, 400);
      const official = await resolveProvider(admin, userId, owner, true);
      if (!official) return json({ error: 'Official WhatsApp unavailable' }, 503);
      const cfg = official.config;
      const response = await fetch(`https://graph.facebook.com/${cfg.api_version ?? 'v26.0'}/${cfg.phone_number_id}/messages`, {
        method: 'POST', headers: { Authorization: `Bearer ${cfg.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'audio', audio: { link: parsed.data.audio_url } }),
      });
      const result = await response.json();
      if (!response.ok) return json({ success: false, provider: 'WBA', message_id: null, error: `WhatsApp audio failed (${response.status})`, details: result }, response.status);
      if (result.messages?.[0]?.id) { const { error: logError } = await admin.rpc('record_rita_whatsapp_message', { _phone: phone, _role: 'assistant', _content: '🎤 הודעה קולית', _external_id: result.messages[0].id, _kind: 'voice' }); if (logError) console.error('[rita-transcript] audio', logError.message); }
      return json({ success: true, provider: 'WBA', message_id: result.messages?.[0]?.id ?? null });
    }

    // ARCHITECTURE (HARD): WhatsApp messaging is Meta Cloud API only. There is
    // no alternative gateway and no fallback transport — every outbound message
    // (free text, media, approved template) leaves through graph.facebook.com.
    // Workspace-selected transport: the personal QR-linked number is used for
    // plain-text sends when the workspace chose it. OTP/system messages
    // (force_official) and approved templates always stay on Meta Cloud.
    const wantsPersonal = routing.mode === "qr_session" && !parsed.data.force_official &&
      !parsed.data.template_id && !parsed.data.file;
    const personalLine = wantsPersonal && routing.owner_id ? await resolveGreenCreds(admin, routing.owner_id) : null;
    // The personal line is used only by its own workspace and only with an active trial or subscription.
    // Otherwise an ordinary message leaves from the official number instead of being refused.
    const greenCreds = personalLine && routing.owner_id && personalLine.owner_id === routing.owner_id
      && (await personalWaAccess(admin, routing.owner_id, personalLine.instance_id)) ? personalLine : null;
    const usePersonal = !!greenCreds;

    const provider = await resolveProvider(admin, userId, routingTenantId, true, parsed.data.official_phone_number_id);

    if (!provider && !usePersonal) {
      console.error("send-whatsapp no active WBA provider", {
        user_routed: !!userId,
        tenant_routed: !!routingTenantId,
        env: envPresence(),
      });
      return json({
        success: false,
        provider: "WBA",
        message_id: null,
        error: humanizeWaError("No active WhatsApp provider configured"),
      }, 500);
    }

    // Compliance: append the "AI-assisted content" disclosure footer when
    // requested by the caller. We do this AFTER body validation but BEFORE
    // dispatching, so the lead sees the same text we audit.
    // A free text never opens with a bare status circle (the model copied it from Rita's benefit list).
    const cleanOutbound = (v: string | null | undefined) => (v && !parsed.data.template_id ? stripStrayReplyPrefix(v) : v ?? null);
    let outboundMessage = cleanOutbound(parsed.data.message ?? parsed.data.body ?? null);
    // System-authored dynamic slots only. Never modify approved fixed template text.
    if (bearer === SERVICE_ROLE_KEY && outboundMessage?.includes('{{gender:') && !parsed.data.template_id) {
      const normalizedRecipient = normalizePhone(rawPhone);
      const localRecipient = normalizedRecipient?.startsWith('9725') ? `0${normalizedRecipient.slice(3)}` : normalizedRecipient;
      const gender = localRecipient ? await profileGenderByAddress(profileReader, 'phone', localRecipient) : null;
      outboundMessage = personalizeMessage(outboundMessage, gender);
    }
    let disclosureAppended = false;
    if (outboundMessage && parsed.data.ai_assisted) {
      const r = appendDisclosure(
        outboundMessage,
        true,
        parsed.data.disclosure_language ?? "he",
      );
      outboundMessage = r.text;
      disclosureAppended = r.appended;
    }
    if (parsed.data.ai_assisted && outboundMessage !== cleanOutbound(parsed.data.message ?? parsed.data.body)) return json({ success: false, error: 'התוכן השתנה לאחר האישור. נדרש אישור חדש לתוכן המלא' }, 409);

    // Template dispatch. When the caller didn't pre-build `components`, we
    // look up the approved template body from the synced cache and map the
    // dynamic variables (lead name, property address, business name) into the
    // Meta payload before sending.
    let template:
      | { id: string; language?: string; components?: unknown[] }
      | undefined;
    if (parsed.data.template_id) {
      let language = parsed.data.template_language;
      let components = parsed.data.template_components;

      if (!components || components.length === 0) {
        let bodyText = "";
        const signatureTemplate = isSignatureTemplateName(parsed.data.template_id);
        const tplQuery = admin
          .from("wa_message_templates")
          .select("name, language, body_text, owner_user_id, status")
          .eq("name", parsed.data.template_id)
          .order("synced_at", { ascending: false })
          .limit(10);
        const { data: tplRows } = await tplQuery;
        const rows = ((tplRows ?? []) as any[]).filter(row => !signatureTemplate || String(row.status ?? '').toUpperCase() === 'APPROVED');
        if (signatureTemplate && rows.length === 0) {
          return json({
            success: false,
            provider: "WBA",
            message_id: null,
            error: "תבנית החתימה של ריטה טרם אושרה ב-Meta. יש לאשר את התבנית ולסנכרן תבניות לפני השליחה",
          }, 400);
        }
        const sameLang = language ? rows.filter((r) => String(r.language) === language) : [];
        const pool = sameLang.length ? sameLang : rows;
        const row =
          pool.find((r) => routing.owner_id && r.owner_user_id === routing.owner_id) ?? pool[0];
        if (row) {
          bodyText = String(row.body_text ?? "");
          // The approved template's own language ALWAYS wins. Guessing "he" for
          // a template that Meta only approved in "en" makes the Cloud API
          // reject the send (132001) or drop it after handing back a wamid.
          language = String(row.language ?? language ?? "he");
        }

        if (bodyText && /\{\{\s*[A-Za-z0-9_]+\s*\}\}/.test(bodyText)) {
          const values = await buildTemplateVariables(admin, {
            leadId: parsed.data.lead_id ?? null,
            listingId: parsed.data.listing_id ?? null,
            ownerId: routing.owner_id,
            overrides: parsed.data.template_variables,
          });
          if (bearer === SERVICE_ROLE_KEY && Object.values(values).some(value => typeof value === 'string' && value.includes('{{gender:'))) {
            const recipient = normalizePhone(rawPhone);
            const gender = recipient ? await profileGenderByAddress(profileReader, 'phone', recipient) : null;
            for (const key of Object.keys(values)) {
              if (typeof values[key] === 'string') values[key] = personalizeMessage(values[key], gender);
            }
          }
          const built = buildTemplateComponents(bodyText, values);
          if (built.missing.length) {
            return json({
              success: false,
              provider: "WBA",
              message_id: null,
              error: `חסרים משתנים בתבנית "${parsed.data.template_id}": ${built.missing.join(", ")}`,
              details: { missing_variables: built.missing, template: parsed.data.template_id },
            }, 400);
          }
          components = built.components;
        }
      } else {
        // Prebuilt components never reach Meta with a placeholder left empty or as an unreplaced tag.
        const { data: tplRows } = await admin.from("wa_message_templates").select("body_text, language").eq("name", parsed.data.template_id).order("synced_at", { ascending: false }).limit(5);
        const rows = (tplRows ?? []) as Array<{ body_text?: string; language?: string }>;
        const row = rows.find((r) => !language || r.language === language) ?? rows[0];
        const missing = row ? missingTemplateValues(String(row.body_text ?? ""), components) : [];
        if (missing.length) {
          return json({
            success: false,
            provider: "WBA",
            message_id: null,
            error: `חסרים פרטים בתבנית "${parsed.data.template_id}": ${missing.join(", ")}. יש להשלים אותם לפני השליחה`,
            details: { missing_variables: missing, template: parsed.data.template_id },
          }, 400);
        }
      }

      template = {
        id: parsed.data.template_id,
        language,
        components,
      };
    }



    let result: StdResponse;
    const media = parsed.data.media ?? [];
    // Attachments leave only from the personal line (Green API sends real files); the official number cannot take them here.
    if (media.length && !usePersonal) return json({ success: false, provider: 'WBA', message_id: null, error: 'שליחת תמונות וקבצים מהצ׳אט זמינה דרך הוואטסאפ האישי. יש לחבר אותו בהגדרות הערוצים' }, 400);
    const mediaSent: { file_name: string; path?: string; message_id: string | null }[] = [];
    if (usePersonal && greenCreds?.owner_id && (outboundMessage || media.length)) {
      if (!(await personalWaAccess(admin,greenCreds.owner_id,greenCreds.instance_id,true))) return json({success:false,provider:'GREEN_API',error:'תקופת הניסיון הסתיימה. יש להפעיל מנוי של 59 ש״ח לחודש'},403);
      const creds = { instance_id: greenCreds.instance_id, token: greenCreds.token };
      let sent: { success: boolean; message_id: string | null; error?: string; details?: unknown } = { success: true, message_id: null };
      if (outboundMessage) sent = await sendGreenApiText(
        creds,
        phone,
        whatsappChoicesFallbackText(whatsappCtaFallbackText(outboundMessage, parsed.data.cta_url && parsed.data.cta_label ? { url: parsed.data.cta_url, label: parsed.data.cta_label } : undefined, parsed.data.reply_button), parsed.data.choices ?? []),
      );
      // Each attachment goes as its own real file message, in the order they were added.
      for (const item of media) {
        if (!sent.success) break;
        const file = await sendGreenApiFileByUrl(creds, phone, item.url, item.file_name);
        if (!file.success) { sent = { ...file, error: 'הקובץ לא נשלח. נסו שוב' }; break; }
        mediaSent.push({ file_name: item.file_name, path: item.path, message_id: file.message_id });
        sent = { success: true, message_id: file.message_id };
      }
      result = {
        success: sent.success,
        provider: "GREEN_API",
        message_id: sent.message_id,
        error: sent.error,
        details: sent.details,
      };
    } else {
      result = await sendViaWba(
        provider!.config,
        phone,
        outboundMessage,
        parsed.data.file,
        template,
        parsed.data.cta_url && parsed.data.cta_label ? { url: parsed.data.cta_url, label: parsed.data.cta_label } : undefined,
        parsed.data.image_url,
        parsed.data.reply_button,
        parsed.data.choices?.length ? { items: parsed.data.choices, multi: !!parsed.data.choices_multi } : undefined,
      );
    }

    // Invitation/onboarding transcript in Rita's chats; the server ignores numbers that are not invited brokers.
    if (result.success && result.message_id) {
      const shown = outboundMessage || (parsed.data.image_url ? '🖼️ תמונה' : template?.id ? `[תבנית ${template.id}]` : '');
      if (shown) { const { error: logError } = await admin.rpc('record_rita_whatsapp_message', { _phone: phone, _role: 'assistant', _content: shown, _external_id: result.message_id, _kind: template?.id ? 'template' : 'text' }); if (logError) console.error('[rita-transcript] outbound', logError.message); }
    }
    // Compliance audit + message-row logging. Best-effort; never blocks the send.
    const effectiveProvider = result.provider ?? provider?.name ?? "WBA";
    const actorId = userId ?? parsed.data.tenant_id ?? null;
    try {
      // Only persist the chat bubble when the gateway actually accepted the
      // message — a failed send must never look delivered in the inbox.
      if (result.success && parsed.data.lead_id) for (const m of mediaSent) {
        await admin.rpc("record_interaction_message", {
          _lead_id: parsed.data.lead_id,
          _platform: "whatsapp",
          _direction: "outbound",
          _sender_type: "agent",
          _content: `📎 ${m.file_name}`,
          _external_id: m.message_id || `send-whatsapp:${crypto.randomUUID()}`,
          _created_at: new Date().toISOString(),
          _metadata: { provider: "GREEN_API", message_id: m.message_id, status: "sent", media_path: m.path ?? null, file_name: m.file_name, sender_phone: phone },
        });
      }
      if (result.success && parsed.data.lead_id && outboundMessage) {
        await admin.rpc("record_interaction_message", {
          _lead_id: parsed.data.lead_id,
          _platform: "whatsapp",
          _direction: "outbound",
          _sender_type: parsed.data.ai_assisted ? "ai" : "agent",
          _content: outboundMessage,
          _external_id: result.message_id || `send-whatsapp:${crypto.randomUUID()}`,
          _created_at: new Date().toISOString(),
          _metadata: {
            provider: effectiveProvider,
            message_id: result.message_id,
            status: "sent",
            ai_assisted: !!parsed.data.ai_assisted,
            disclosure_appended: disclosureAppended,
            // Recorded so the inbound webhook can recognise a reply to the
            // approved broker-recruitment template and hand it to Rita.
            template_name: template?.id ?? null,
            recruitment_outreach: template?.id === "invitation_to_realestate_brokers",
            sender_phone: phone,
          },
        });
      }
      if (actorId) {
        await admin.from("audit_logs").insert({
        actor_id: actorId,
          action: parsed.data.ai_assisted ? "ai_message_sent" : "message_sent",
          target_table: parsed.data.lead_id ? "leads" : null,
          target_id: parsed.data.lead_id ?? null,
          details: {
            provider: effectiveProvider,
            success: result.success,
            disclosure_appended: disclosureAppended,
            has_attachment: !!parsed.data.file,
            phone_last4: phone.slice(-4),
            tenant_routed: !!routingTenantId,
          },
        });
      }
    } catch (logErr) {
      console.warn("send-whatsapp audit/log failed:", logErr);
    }

    if (!result.success) {
      const meta = (result.details as any)?.error ?? {};
      const rawError = result.error ?? "";
      const classified = classifyMetaError(rawError, meta);
      const isAuthIssue =
        classified.category === "permission_scope" ||
        classified.category === "token_expired" ||
        classified.category === "token_invalid";
      result = {
        ...result,
        error: classified.hebrew,
        details: {
          code: meta?.code ?? null,
          subcode: meta?.error_subcode ?? null,
          type: meta?.type ?? null,
          category: classified.category,
          meta_message: meta?.message ?? null,
          meta_details: meta?.error_data?.details ?? null,
          raw_error: rawError || null,
        },
      };
      if (isAuthIssue) {
        console.error("send-whatsapp Meta permission/token failure", {
          category: classified.category,
          meta_code: meta?.code ?? null,
          meta_subcode: meta?.error_subcode ?? null,
          meta_type: meta?.type ?? null,
          meta_message: meta?.message ?? null,
          hebrew: classified.hebrew,
          env: envPresence(),
        });
      }
      try {
        await logIntegrationError({
          integration: "whatsapp",
          functionName: "send-whatsapp",
          errorCode: meta?.code != null
            ? `${classified.category}:${meta.code}${meta?.error_subcode ? `/${meta.error_subcode}` : ""}`
            : classified.category,
          errorMessage: classified.hebrew,
          context: {
            provider: effectiveProvider,
            category: classified.category,
            auth_issue: isAuthIssue,
            meta_code: meta?.code ?? null,
            meta_subcode: meta?.error_subcode ?? null,
            meta_type: meta?.type ?? null,
            meta_message: meta?.message ?? null,
            raw_error: rawError,
            phone_last4: phone.slice(-4),
            tenant_routed: !!routingTenantId,
            template: parsed.data.template_id ?? null,
            env: envPresence(),
          },
        });
      } catch (_e) { /* best-effort */ }
    } else {

      console.info("send-whatsapp accepted by Meta", {
        provider: effectiveProvider,
        phone_last4: phone.slice(-4),
        message_id_present: !!result.message_id,
        connection_mode: routing.mode,
        creds_source: provider?.source,
        tenant_routed: !!routingTenantId,
        template: parsed.data.template_id ?? null,
      });
    }


    return json(result, result.success ? 200 : 502);
  } catch (e) {
    console.error("send-whatsapp unhandled error", safeErrorDetails(e));
    await logIntegrationError({
      integration: "whatsapp",
      functionName: "send-whatsapp",
      errorMessage: e instanceof Error ? e.message : "Internal error",
      context: { error: safeErrorDetails(e), env: envPresence() },
    });
    return json({
      success: false,
      provider: "WBA",
      message_id: null,
      error: e instanceof Error ? `שליחת ההודעה בוואטסאפ נכשלה: ${e.message}` : "שליחת ההודעה בוואטסאפ נכשלה — נסה שוב",
    }, 500);
  }
});
