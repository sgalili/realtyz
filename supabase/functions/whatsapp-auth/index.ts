import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireCaller, isSuperAdmin } from "../_shared/authz.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";
import { sendSms019 } from "../_shared/sms019.ts";
import { verifiedPhoneSession } from "../_shared/phoneSession.ts";
import { invitedBrokerSession, requireInvitedBrokerPhone } from '../_shared/brokerInvitationAuth.ts';
import { LOGIN_CODE_PATTERN, newLoginCode, pairedWabaCredentials } from '../_shared/outboundSendPolicy.ts';

const OTP_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
// Wrong guesses allowed per phone number in 24 hours, across all of its codes.
const MAX_DAILY_FAILED_ATTEMPTS = 15;

/** True when this number used up its wrong guesses for the day; no new code is sent or checked. */
const phoneLocked = async (admin: any, phone: string): Promise<boolean> => {
  const { data, error } = await admin.from("whatsapp_login_otps").select("attempts").eq("phone_number", phone).gte("created_at", new Date(Date.now() - 86_400_000).toISOString()).limit(200);
  if (error) throw error;
  return ((data ?? []) as { attempts: number | null }[]).reduce((sum, row) => sum + Number(row.attempts ?? 0), 0) >= MAX_DAILY_FAILED_ATTEMPTS;
};
const LOCKED_MESSAGE = "בוצעו יותר מדי ניסיונות שגויים למספר הזה. אפשר לנסות שוב מחר";

const safeErrorDetails = (error: unknown) => ({
  name: error instanceof Error ? error.name : typeof error,
  message: error instanceof Error ? error.message : String(error),
  stack: error instanceof Error ? error.stack?.slice(0, 4000) : undefined,
});

const envPresence = () => ({
  has_meta_wa_otp_template_name: !!Deno.env.get("META_WA_OTP_TEMPLATE_NAME"),
  has_whatsapp_otp_template_name: !!Deno.env.get("WHATSAPP_OTP_TEMPLATE_NAME"),
  meta_wa_otp_template_language: Deno.env.get("META_WA_OTP_TEMPLATE_LANGUAGE") ?? null,
  whatsapp_otp_template_language: Deno.env.get("WHATSAPP_OTP_TEMPLATE_LANGUAGE") ?? null,
  has_meta_wa_access_token: !!Deno.env.get("META_WA_ACCESS_TOKEN"),
  has_meta_whatsapp_token: !!Deno.env.get("META_WHATSAPP_TOKEN"),
  has_meta_wa_phone_number_id: !!Deno.env.get("META_WA_PHONE_NUMBER_ID"),
  has_meta_phone_number_id: !!Deno.env.get("META_PHONE_NUMBER_ID"),
});

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const normalizeIsraeliPhone = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (/^05\d{8}$/.test(digits)) return `972${digits.slice(1)}`;
  if (/^9725\d{8}$/.test(digits)) return digits;
  return null;
};

// QA-only fictional test series: 050-0000001 .. 050-0999999. These numbers are
// never allocated to real subscribers, so no code is sent and the fixed test
// code verifies them. The series deliberately stops below 050-1000000, which
// falls inside a real 050-1 allocation block where actual subscribers exist.
const TEST_OTP_CODE = "932100";
// Fixed test codes are a sign-in backdoor in production, so they are disabled
// unless an operator explicitly enables them for an isolated QA environment.
const TEST_SERIES_ENABLED = Deno.env.get("ENABLE_TEST_OTP_SERIES") === "true";
const isTestSeriesPhone = (phone: string) => TEST_SERIES_ENABLED && (/^972500\d{6}$/.test(phone) || phone === MARKETING_DEMO_PHONE);
// Owner-approved marketing-company demo account: fixed number and code, isolated demo workspace only.
const MARKETING_DEMO_PHONE = "972501234567";
// Owner-approved exception (Yoav Cohen demo broker, the owner's own phone): the random login code goes by
// WhatsApp instead of SMS. Remove after the demo; every other number stays SMS only.
const WHATSAPP_OTP_PHONES = new Set(["972537759408"]);
const MARKETING_DEMO_CODE = "123400";

const hashCode = async (phone: string, code: string) => {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "realtyz-auth";
  const data = new TextEncoder().encode(`${phone}:${code}:${secret}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** Ordered, unique placeholder keys in a template body ({{1}} or {{name}}). */
const templateVariableKeys = (body: string): string[] => {
  const keys: string[] = [];
  for (const m of String(body ?? "").matchAll(/\{\{\s*([^{}\s][^{}]*?)\s*\}\}/g)) {
    const key = m[1].trim();
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
};

/**
 * Builds body components where the OTP code is ALWAYS the first variable
 * ({{1}} / first named placeholder) and any remaining variables are padded so
 * Meta never rejects the send for a parameter-count mismatch.
 */
const buildOtpComponents = (bodyText: string, code: string, varCount: number): unknown[] => {
  const keys = templateVariableKeys(bodyText);
  const count = Math.max(keys.length, varCount || 0);
  if (count === 0) return [];
  const parameters = Array.from({ length: count }, (_, i) => {
    const text = i === 0 ? code : "TORAFF";
    const key = keys[i];
    return key && !/^\d+$/.test(key)
      ? { type: "text", parameter_name: key, text }
      : { type: "text", text };
  });
  return [{ type: "body", parameters }];
};

/** Configurable preferred template names (comma separated), highest priority first. */
const preferredOtpTemplateNames = (): string[] =>
  [
    Deno.env.get("META_WA_OTP_TEMPLATE_NAME") ?? "",
    Deno.env.get("WHATSAPP_OTP_TEMPLATE_NAME") ?? "",
    Deno.env.get("META_WA_OTP_TEMPLATE_FALLBACKS") ?? "sit_property,st_template",
  ]
    .join(",")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

type LiveTemplate = {
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  parameterFormat: string;
};

/**
 * Reads the templates that ACTUALLY exist on the connected WABA.
 *
 * The local `wa_message_templates` cache went stale (it held templates from a
 * previous WABA), and Meta answers a send for an unknown template/language pair
 * with a bare `(#100) Invalid parameter`, which is exactly why every OTP silently
 * degraded to SMS. Always trust the live list.
 */
const fetchLiveTemplates = async (admin: any): Promise<LiveTemplate[]> => {
  const creds = await resolveWabaCreds(admin);
  if (!creds) return [];
  try {
    const res = await fetch(
      `https://graph.facebook.com/${creds.apiVersion}/${creds.wabaId}/message_templates?limit=200&fields=name,language,status,category,parameter_format,components`,
      { headers: { Authorization: `Bearer ${creds.token}` } },
    );
    const payload = await res.json().catch(() => ({} as any));
    if (!res.ok || payload?.error) {
      console.error("whatsapp-auth live template list failed", {
        status: res.status,
        message: payload?.error?.message ?? null,
      });
      return [];
    }
    return (Array.isArray(payload?.data) ? payload.data : [])
      .filter((t: any) => t?.name && String(t?.status ?? "").toUpperCase() === "APPROVED")
      .map((t: any) => {
        const body = (Array.isArray(t.components) ? t.components : []).find(
          (c: any) => String(c?.type ?? "").toUpperCase() === "BODY",
        );
        return {
          name: String(t.name),
          language: String(t.language ?? "he"),
          category: String(t.category ?? "").toUpperCase(),
          status: "APPROVED",
          bodyText: String(body?.text ?? ""),
          parameterFormat: String(t.parameter_format ?? "").toUpperCase(),
        } as LiveTemplate;
      });
  } catch (error) {
    console.error("whatsapp-auth live template list threw", safeErrorDetails(error));
    return [];
  }
};

/** hello_world can only be sent from Meta test numbers — never usable for OTP. */
const isUsableForOtp = (t: LiveTemplate) =>
  t.name.toLowerCase() !== "hello_world" && templateVariableKeys(t.bodyText).length > 0;

/**
 * Resolves the Meta template used to deliver the login code, verified against
 * the live WABA. Order: configured names -> AUTHENTICATION (copy-code button)
 * -> UTILITY -> MARKETING -> null (free text, 24h window only).
 */
const resolveOtpTemplate = async (admin: any, code: string) => {
  const live = await fetchLiveTemplates(admin);
  if (live.length === 0) return null;

  const pick = (row: LiveTemplate) => {
    const keys = templateVariableKeys(row.bodyText);
    // Positional templates must NOT carry `parameter_name`; named ones must.
    const named = row.parameterFormat === "NAMED" || keys.some((k) => !/^\d+$/.test(k));
    const parameters = keys.map((key, i) => {
      const text = i === 0 ? code : "TORAFF";
      return named ? { type: "text", parameter_name: key, text } : { type: "text", text };
    });
    if (parameters.length === 0) return null;
    return {
      name: row.name,
      language: row.language,
      category: row.category,
      components: [{ type: "body", parameters }] as unknown[],
    };
  };

  const candidates = live.filter(isUsableForOtp);

  // 1. Explicitly configured template names.
  for (const wanted of preferredOtpTemplateNames()) {
    const row = candidates.find((r) => r.name.toLowerCase() === wanted.toLowerCase());
    const hit = row ? pick(row) : null;
    if (hit) return hit;
  }

  // 2. Dedicated AUTHENTICATION template (carries the copy-code button).
  const auth = live.find((r) => r.category === "AUTHENTICATION");
  if (auth) {
    const base = pick(auth) ?? {
      name: auth.name,
      language: auth.language,
      category: "AUTHENTICATION",
      components: [{ type: "body", parameters: [{ type: "text", text: code }] }] as unknown[],
    };
    return {
      ...base,
      components: [
        ...base.components,
        {
          type: "button",
          sub_type: "copy_code",
          index: "0",
          parameters: [{ type: "coupon_code", coupon_code: code }],
        },
      ],
    };
  }

  // No borrowing of other templates: a tour confirmation or property links template would arrive as
  // "שלום 6246 ... בתאריך TORAFF". Without an authentication template the code goes as free text
  // (open 24h window), then by SMS.
  return null;
};





const OTP_TEMPLATE_NAME = "realtyz_login_code";
const OTP_TEMPLATE_LANGUAGE = "he";

/** WABA credentials able to manage templates (waba_id + token). */
const resolveWabaCreds = async (admin: any): Promise<{ wabaId: string; token: string; apiVersion: string } | null> => {
  const envToken = Deno.env.get("META_WA_ACCESS_TOKEN") ?? Deno.env.get("META_WHATSAPP_TOKEN") ?? "";
  const envWaba = Deno.env.get("META_WABA_ID") ?? "";
  try {
    const { data } = await admin
      .from("wa_providers")
      .select("config, updated_at")
      .eq("provider_name", "WBA")
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(10);
    for (const row of (data ?? []) as any[]) {
      const cfg = (row?.config ?? {}) as Record<string, unknown>;
      // A saved account id is used only with its own saved token, never with the platform token.
      if (!cfg.waba_id && !cfg.access_token) continue;
      const own = pairedWabaCredentials(cfg, {});
      if (own) return { ...own, apiVersion: String(cfg.api_version ?? "v21.0") };
    }
  } catch { /* fall through to env */ }
  if (envWaba && envToken) return { wabaId: envWaba, token: envToken, apiVersion: "v21.0" };
  return null;
};

/**
 * Guarantees an APPROVED AUTHENTICATION template exists for login codes.
 * Meta refuses free-text sends outside an open 24h window, so without this
 * template every OTP silently degraded to the SMS fallback. Creates
 * `realtyz_login_code` (copy-code button, 10-minute expiry) when missing and
 * mirrors the result into `wa_message_templates`.
 */
const ensureOtpTemplate = async (
  admin: any,
): Promise<{ ok: boolean; status?: string; name?: string; language?: string; error?: string }> => {
  const creds = await resolveWabaCreds(admin);
  if (!creds) return { ok: false, error: "חסרים פרטי WABA (waba_id / access token) ליצירת תבנית אימות" };
  const { wabaId, token, apiVersion } = creds;
  const base = `https://graph.facebook.com/${apiVersion}`;

  const cacheTemplate = async (name: string, language: string, status: string) => {
    try {
      const { data: owners } = await admin
        .from("wa_providers")
        .select("user_id")
        .eq("provider_name", "WBA")
        .eq("is_active", true)
        .limit(10);
      const rows = ((owners ?? []) as any[])
        .map((o) => String(o?.user_id ?? "").trim())
        .filter(Boolean)
        .map((ownerId) => ({
          owner_user_id: ownerId,
          name,
          language,
          category: "AUTHENTICATION",
          status: status.toUpperCase(),
          body_text: "{{1}}",
          variable_count: 1,
          has_header_variable: false,
          synced_at: new Date().toISOString(),
        }));
      if (rows.length > 0) {
        await admin.from("wa_message_templates").upsert(rows, { onConflict: "owner_user_id,name,language" });
      }
    } catch { /* cache write is best-effort */ }
  };

  // 1. Already exists on the WABA?
  try {
    const listRes = await fetch(
      `${base}/${wabaId}/message_templates?limit=200&fields=name,language,status,category`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const list = await listRes.json().catch(() => ({} as any));
    const existing = (Array.isArray(list?.data) ? list.data : []).find(
      (t: any) => String(t?.category ?? "").toUpperCase() === "AUTHENTICATION",
    );
    if (existing?.name) {
      const status = String(existing.status ?? "").toUpperCase();
      await cacheTemplate(String(existing.name), String(existing.language ?? OTP_TEMPLATE_LANGUAGE), status);
      return { ok: status === "APPROVED", status, name: String(existing.name), language: String(existing.language ?? OTP_TEMPLATE_LANGUAGE) };
    }
  } catch (error) {
    console.error("whatsapp-auth template list failed", safeErrorDetails(error));
  }

  // 2. Create it.
  const createRes = await fetch(`${base}/${wabaId}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: OTP_TEMPLATE_NAME,
      language: OTP_TEMPLATE_LANGUAGE,
      category: "AUTHENTICATION",
      message_send_ttl_seconds: 600,
      components: [
        { type: "BODY", add_security_recommendation: true },
        { type: "FOOTER", code_expiration_minutes: OTP_TTL_MINUTES },
        { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE" }] },
      ],
    }),
  });
  const created = await createRes.json().catch(() => ({} as any));
  if (!createRes.ok || created?.error) {
    const message = String(created?.error?.message ?? "יצירת תבנית האימות ב-Meta נכשלה");
    console.error("whatsapp-auth template create failed", { message, status: createRes.status });
    return { ok: false, error: message };
  }
  const status = String(created?.status ?? "PENDING").toUpperCase();
  await cacheTemplate(OTP_TEMPLATE_NAME, OTP_TEMPLATE_LANGUAGE, status);
  console.info("whatsapp-auth OTP template provisioned", { name: OTP_TEMPLATE_NAME, status });
  return { ok: status === "APPROVED", status, name: OTP_TEMPLATE_NAME, language: OTP_TEMPLATE_LANGUAGE };
};

/**
 * Which workspace owns this phone number, so the SMS fallback uses that
 * workspace's own 019 sender instead of another workspace's number.
 */
const resolveWorkspaceOwnerForPhone = async (admin: any, phone: string): Promise<string | null> => {
  try {
    const { data } = await admin
      .from("profiles")
      .select("id, active_workspace_owner_id")
      .eq("phone", phone)
      .maybeSingle();
    const row: any = data;
    if (!row?.id) return null;
    return String(row.active_workspace_owner_id || row.id);
  } catch {
    return null;
  }
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let challengeConsumed = false;
  try {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch (error) {
      console.error("whatsapp-auth invalid JSON body", safeErrorDetails(error));
      return json({ error: "Invalid JSON body" }, 400);
    }
    let action = String(body.action ?? "send");
    const phone = normalizeIsraeliPhone(String(body.phone ?? ""));
    if (!phone) {
      console.warn("whatsapp-auth rejected invalid phone", { action });
      return json({ error: "מספר WhatsApp לא תקין" }, 400);
    }
    if (action === "send_sms" && WHATSAPP_OTP_PHONES.has(phone)) action = "send";

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("whatsapp-auth missing backend env", {
        has_supabase_url: !!supabaseUrl,
        has_service_role_key: !!serviceRoleKey,
        env: envPresence(),
      });
      return json({ error: "Backend environment is not configured" }, 500);
    }
    const admin = createClient(supabaseUrl, serviceRoleKey);
    const invitedBrokerId = typeof body.broker_id === 'string' ? body.broker_id : null;
    let bindInvitedBroker = false;
    if (invitedBrokerId) {
      if (!['send', 'send_sms', 'verify'].includes(action)) return json({ error: 'פעולה לא נתמכת בקישור ההזמנה' }, 400);
      try { bindInvitedBroker = await requireInvitedBrokerPhone(admin, invitedBrokerId, phone); }
      catch (error) { return json({ error: error instanceof Error ? error.message : 'לא ניתן לאמת את פרטי ההזמנה' }, 400); }
    }

    // SMS login code: dispatched straight through the 019 gateway (never the
    // built-in phone provider, which is not configured). Credentials resolve
    // per workspace with the shared platform 019 account as fallback, so every
    // workspace can send codes while its data stays isolated.
    if (action === "send_sms") {
      await admin.rpc("cleanup_expired_whatsapp_login_otps");
      if (isTestSeriesPhone(phone)) {
        console.info("whatsapp-auth test-series code requested (no SMS sent)", { phone_last4: phone.slice(-4) });
        return json({ success: true, channel: "sms", test: true });
      }
      if (await phoneLocked(admin, phone)) return json({ error: LOCKED_MESSAGE, code: "otp_locked" }, 429);
      const code = newLoginCode(crypto.getRandomValues(new Uint32Array(1))[0]);
      const codeHash = await hashCode(phone, code);
      const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString();
      const owner = await resolveWorkspaceOwnerForPhone(admin, phone);
      // The last line lets Android Chrome fill the code automatically (WebOTP).
      const smsText = `${body.purpose === 'personal_wa' ? `קוד האימות שלך לטוראף הוא: ${code}` : `קוד האימות שלך ל-TORAFF: ${code}`}\n\n@toraff.co.il #${code}`;
      const sms = await sendSms019(admin, phone, smsText, owner, 'authentication');
      if (!sms.ok) {
        console.error("whatsapp-auth SMS OTP send failed", { phone_last4: phone.slice(-4), error: sms.error, scope: sms.scope ?? null });
        await logIntegrationError({
          integration: "sms",
          functionName: "whatsapp-auth",
          errorMessage: String(sms.error ?? "019 SMS OTP send failed"),
          context: { phone_last4: phone.slice(-4), scope: sms.scope ?? null },
        });
        return json({ error: sms.error ?? "שליחת קוד ב-SMS נכשלה" }, 502);
      }
      const { error: insertError } = await admin.from("whatsapp_login_otps").insert({
        phone_number: phone,
        code_hash: codeHash,
        expires_at: expiresAt,
        delivery_channel: 'sms',
      });
      if (insertError) throw insertError;
      console.info("whatsapp-auth SMS OTP delivered", { phone_last4: phone.slice(-4), scope: sms.scope ?? null });
      return json({ success: true, channel: "sms" });
    }

    if (action === "send") {
      console.info("whatsapp-auth OTP send requested", { phone_last4: phone.slice(-4), env: envPresence() });
      await admin.rpc("cleanup_expired_whatsapp_login_otps");
      if (isTestSeriesPhone(phone)) {
        console.info("whatsapp-auth test-series code requested (no message sent)", { phone_last4: phone.slice(-4) });
        return json({ success: true, test: true });
      }
      if (await phoneLocked(admin, phone)) return json({ error: LOCKED_MESSAGE, code: "otp_locked" }, 429);
      const code = newLoginCode(crypto.getRandomValues(new Uint32Array(1))[0]);
      const codeHash = await hashCode(phone, code);
      const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString();

      let template = await resolveOtpTemplate(admin, code);
      if (!template) {
        // No approved AUTHENTICATION template cached — provision one on Meta so
        // codes can reach users who have no open 24h conversation window.
        const provisioned = await ensureOtpTemplate(admin);
        console.info("whatsapp-auth OTP template provisioning", provisioned);
        if (provisioned.ok) template = await resolveOtpTemplate(admin, code);
      }
      const payload: Record<string, unknown> = template
        ? {
            phone_number: phone,
            force_official: true,
            login_code: true,
            template_id: template.name,
            template_language: template.language,
            template_components: template.components,
          }
        : {
            phone_number: phone,
            force_official: true,
            login_code: true,
            message: `קוד האימות שלך ל-TORAFF: ${code}`,
          };

      let sendResponse: Response;
      let sendPayload: any = {};
      try {
        sendResponse = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceRoleKey}`,
            apikey: serviceRoleKey,
          },
          body: JSON.stringify(payload),
        });
        sendPayload = await sendResponse.json().catch(() => ({}));
      } catch (error) {
        console.error("whatsapp-auth internal send-whatsapp request threw", {
          phone_last4: phone.slice(-4),
          template: template?.name ?? null,
          error: safeErrorDetails(error),
          env: envPresence(),
        });
        await logIntegrationError({
          integration: "whatsapp",
          functionName: "whatsapp-auth",
          errorMessage: error instanceof Error ? error.message : "send-whatsapp network request failed",
          context: { phone_last4: phone.slice(-4), template: template?.name ?? null, error: safeErrorDetails(error), env: envPresence() },
        });
        return json({ error: error instanceof Error ? error.message : "שליחת קוד האימות נכשלה" }, 502);
      }
      if (!sendResponse.ok || sendPayload?.success === false || !sendPayload?.message_id) {
        console.error("whatsapp-auth OTP send failed", {
          status: sendResponse.status,
          phone_last4: phone.slice(-4),
          template: template?.name ?? null,
          response_error: sendPayload?.error ?? null,
          response_details: sendPayload?.details ?? null,
          env: envPresence(),
        });
        await logIntegrationError({
          integration: "whatsapp",
          functionName: "whatsapp-auth",
          errorMessage: String(sendPayload?.error ?? "WhatsApp OTP send failed"),
          context: {
            status: sendResponse.status,
            code: sendPayload?.details?.code ?? null,
            subcode: sendPayload?.details?.subcode ?? null,
            phone_last4: phone.slice(-4),
            template: template?.name ?? null,
            env: envPresence(),
          },
        });

        // Template parameter/category mismatch: retry once as free text (works
        // inside an open 24h window) before dropping to SMS. Never throws.
        if (template) {
          try {
            const retryRes = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${serviceRoleKey}`,
                apikey: serviceRoleKey,
              },
              body: JSON.stringify({ phone_number: phone, force_official: true, login_code: true, message: `קוד האימות שלך ל-TORAFF: ${code}` }),
            });
            const retryPayload: any = await retryRes.json().catch(() => ({}));
            if (retryRes.ok && retryPayload?.message_id) {
              const { error: retryInsertError } = await admin.from("whatsapp_login_otps").insert({
                phone_number: phone,
                code_hash: codeHash,
                expires_at: expiresAt,
              });
              if (retryInsertError) throw retryInsertError;
              console.info("whatsapp-auth OTP delivered via free-text retry", { phone_last4: phone.slice(-4) });
              return json({ success: true, channel: "whatsapp" });
            }
            await logIntegrationError({
              integration: "whatsapp",
              functionName: "whatsapp-auth",
              errorMessage: `OTP free-text retry failed: ${String(retryPayload?.error ?? retryRes.status).slice(0, 300)}`,
              context: { phone_last4: phone.slice(-4), status: retryRes.status, skipped: retryPayload?.skipped ?? null },
            });
          } catch (retryError) {
            console.warn("whatsapp-auth free-text retry failed", safeErrorDetails(retryError));
          }
        }

        // Reliability guarantee: if WhatsApp cannot deliver the code, fall back
        // to the workspace's own 019 SMS number (isolated per workspace, with
        // the shared platform 019 account as a last resort).
        const owner = await resolveWorkspaceOwnerForPhone(admin, phone);
        const sms = await sendSms019(admin, phone, `קוד האימות שלך ל-TORAFF: ${code}\n\n@toraff.co.il #${code}`, owner, 'authentication');

        if (sms.ok) {
          const { error: smsInsertError } = await admin.from("whatsapp_login_otps").insert({
            phone_number: phone,
            code_hash: codeHash,
            expires_at: expiresAt,
          });
          if (smsInsertError) throw smsInsertError;
          console.info("whatsapp-auth OTP delivered via 019 SMS fallback", {
            phone_last4: phone.slice(-4),
            scope: sms.scope ?? null,
          });
          return json({ success: true, channel: "sms" });
        }

        const templateHint = template ? "תבנית קוד האימות ב-Meta נכשלה" : "נדרשת תבנית אימות מאושרת ב-Meta לשליחת קוד כניסה";
        return json({ error: sendPayload?.error ?? templateHint, sms_error: sms.error ?? null }, 502);
      }

      const { error: insertError } = await admin.from("whatsapp_login_otps").insert({
        phone_number: phone,
        code_hash: codeHash,
        expires_at: expiresAt,
      });
      if (insertError) throw insertError;

      console.info("whatsapp-auth OTP accepted by WhatsApp", {
        phone_last4: phone.slice(-4),
        template: template?.name ?? null,
        message_id_present: !!sendPayload?.message_id,
      });

      // The screen names the channel the code went out on.
      return json({ success: true, channel: "whatsapp" });
    }

    if (action === "provision_template") {
      // Template provisioning is an internal/admin operation only.
      const caller = await requireCaller(req, ["service", "cron", "user"]);
      if (caller instanceof Response) return caller;
      if (caller.kind === "user" && !(await isSuperAdmin(caller.userId))) return json({ error: "forbidden" }, 403);
      const provisioned = await ensureOtpTemplate(admin);
      return json({ ...provisioned }, provisioned.ok ? 200 : 200);
    }

    // Personal WhatsApp: confirms the signed-in user owns the number, never signs anyone in.
    if (action === "personal_wa_verify") {
      const code = String(body.code ?? "").replace(/\D/g, "");
      if (!LOGIN_CODE_PATTERN.test(code)) return json({ error: "יש להזין קוד בן 6 ספרות" }, 400);
      const { data: auth, error: authError } = await admin.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
      if (authError || !auth.user) return json({ error: 'יש להתחבר לחשבון האישי' }, 401);
      const { data: row, error: rowError } = await admin.from("whatsapp_login_otps").select("id, code_hash, attempts").eq("phone_number", phone).is("consumed_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (rowError) throw rowError;
      if (!row) return json({ error: "תוקף הקוד פג. יש לבקש קוד חדש" }, 400);
      if (await phoneLocked(admin, phone)) return json({ error: LOCKED_MESSAGE, code: "otp_locked" }, 429);
      // Every guess is counted in the database before the comparison, so parallel requests cannot share one attempt.
      const { data: claimed, error: claimError } = await admin.rpc("claim_whatsapp_login_attempt", { _id: row.id, _max: MAX_ATTEMPTS });
      if (claimError) throw claimError;
      if (typeof claimed !== "number") return json({ error: "נוצלו כל הניסיונות. יש לבקש קוד חדש" }, 400);
      if (await hashCode(phone, code) !== row.code_hash) return json({ error: "הקוד שהוזן שגוי" }, 400);
      const { data: used } = await admin.from("whatsapp_login_otps").update({ consumed_at: new Date().toISOString() }).eq("id", row.id).is("consumed_at", null).select("id");
      if (!used?.length) return json({ error: "הקוד כבר נוצל" }, 400);
      const { error: saveError } = await admin.from("personal_wa_phone_verifications").upsert({ user_id: auth.user.id, phone, verified_at: new Date().toISOString() });
      if (saveError) throw saveError;
      return json({ success: true, verified: true });
    }

    if (action === "verify" || action === "broker_verify") {
      const code = String(body.code ?? "").replace(/\D/g, "");
      if (!LOGIN_CODE_PATTERN.test(code)) return json({ error: "יש להזין קוד בן 6 ספרות" }, 400);

      // Fictional QA test series: fixed code, no OTP row needed. Real phone
      // numbers always go through the stored-code check below.
      if (!invitedBrokerId && action !== 'broker_verify' && isTestSeriesPhone(phone) && code === (phone === MARKETING_DEMO_PHONE ? MARKETING_DEMO_CODE : TEST_OTP_CODE)) {
        const testPublishableKey = Deno.env.get('SUPABASE_ANON_KEY');
        if (!testPublishableKey) throw new Error('Phone authentication is not configured');
        const testClient = createClient(supabaseUrl, testPublishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
        console.info("whatsapp-auth test-series code accepted", { phone_last4: phone.slice(-4) });
        return json({ success: true, ...await verifiedPhoneSession(admin, testClient, phone, 'whatsapp_wba') });
      }

      const { data: otpRow, error: otpError } = await admin
        .from("whatsapp_login_otps")
        .select("id, code_hash, attempts, expires_at, consumed_at, delivery_channel")
        .eq("phone_number", phone)
        .is("consumed_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (otpError) throw otpError;
      if (!otpRow) {
        console.warn("whatsapp-auth verify: no active code", { phone_last4: phone.slice(-4) });
        return json({ error: "תוקף הקוד פג. יש לבקש קוד חדש", code: "otp_expired" }, 400);
      }
      if (await phoneLocked(admin, phone)) return json({ error: LOCKED_MESSAGE, code: "otp_locked" }, 429);
      // Every guess is counted in the database before the comparison, so parallel requests cannot share one attempt.
      const { data: claimed, error: claimError } = await admin.rpc("claim_whatsapp_login_attempt", { _id: otpRow.id, _max: MAX_ATTEMPTS });
      if (claimError) throw claimError;
      if (typeof claimed !== "number") return json({ error: "נוצלו כל הניסיונות. יש לבקש קוד חדש", code: "otp_attempts" }, 400);

      const expectedHash = await hashCode(phone, code);
      if (expectedHash !== otpRow.code_hash) {
        console.warn("whatsapp-auth verify: code mismatch", { phone_last4: phone.slice(-4), attempt: claimed });
        const left = MAX_ATTEMPTS - claimed;
        return json({ error: left > 0 ? `הקוד שהוזן שגוי. נותרו ${left} ניסיונות` : "הקוד שגוי. יש לבקש קוד חדש", code: "otp_mismatch" }, 400);
      }

      let brokerUserId: string | null = null;
      if (action === 'broker_verify') {
        const { data: auth, error: authError } = await admin.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
        if (authError || !auth.user) return json({ error: 'יש להתחבר לחשבון האישי' }, 401);
        const ownPhone = normalizeIsraeliPhone(auth.user.phone ?? '');
        if (ownPhone && ownPhone !== phone) return json({ error: 'יש לאמת את מספר הטלפון של החשבון האישי' }, 403);
        if (otpRow.delivery_channel !== 'sms') return json({ error: 'נדרש קוד שנשלח ב-SMS' }, 403);
        brokerUserId = auth.user.id;
      }
      const { data: consumed, error: consumeError } = await admin.from("whatsapp_login_otps").update({ consumed_at: new Date().toISOString() }).eq("id", otpRow.id).is('consumed_at', null).select('id');
      if (consumeError || !consumed?.length) return json({ error: 'הקוד כבר נוצל', code: 'otp_consumed' }, 400);
      challengeConsumed = true;
      if (brokerUserId) {
        const { error: phoneError } = await admin.auth.admin.updateUserById(brokerUserId, { phone: `+${phone}`, phone_confirm: true });
        if (phoneError) return json({ error: 'לא ניתן לשייך את הטלפון לחשבון זה', code: 'otp_consumed' }, 403);
        const { error: evidenceError } = await admin.from('broker_sms_verifications').upsert({ user_id: brokerUserId, phone_number: phone, verified_at: new Date().toISOString() });
        if (evidenceError) throw evidenceError;
        return json({ success: true, account_verified: true });
      }
      if (invitedBrokerId && bindInvitedBroker) return json({ success: true, ...await invitedBrokerSession(admin, invitedBrokerId, phone) });

      const publishableKey = Deno.env.get('SUPABASE_ANON_KEY');
      if (!publishableKey) throw new Error('Phone authentication is not configured');
      const client = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
      return json({ success: true, ...await verifiedPhoneSession(admin, client, phone, otpRow.delivery_channel === 'sms' ? 'sms_019' : 'whatsapp_wba') });
    }

    return json({ error: "פעולה לא נתמכת" }, 400);
  } catch (error) {
    console.error("whatsapp-auth unhandled error", safeErrorDetails(error));
    await logIntegrationError({
      integration: "whatsapp",
      functionName: "whatsapp-auth",
      errorMessage: error instanceof Error ? error.message : "Unhandled whatsapp-auth error",
      context: { error: safeErrorDetails(error), env: envPresence() },
    });
    return json({ error: error instanceof Error ? `שגיאת שרת: ${error.message}` : "שגיאת שרת", ...(challengeConsumed ? { code: 'otp_consumed' } : {}) }, 500);
  }
});
