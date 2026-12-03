/**
 * closing-doc-reminder-cron
 * -------------------------
 * Runs hourly. Finds closing_documents where:
 *   - status IN ('sent','viewed')
 *   - sent_at <= now() - 24 hours
 *   - reminder_sent_at IS NULL
 *
 * Sends a gentle WhatsApp reminder including the sign link, then sets
 * reminder_sent_at = now(). Documents past their expires_at are flipped
 * to status='expired' as a side effect.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireCaller } from "../_shared/authz.ts";
import { renderSignatureTemplate, SIGNATURE_TEMPLATE_NAMES } from "../_shared/signatureTemplates.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = Deno.env.get("SITE_URL") || "https://toraff.co.il";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const caller = await requireCaller(req, ["service", "cron"]);
  if (caller instanceof Response) return caller;

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
  const now = new Date();
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  // 1) Expire stale ones
  const { count: expiredCount } = await admin
    .from("closing_documents")
    .update({ status: "expired" })
    .in("status", ["sent", "viewed", "draft"])
    .lt("expires_at", now.toISOString())
    .select("id", { count: "exact", head: true });

  // 2) Find candidates needing reminders
  const { data: docs, error } = await admin
    .from("closing_documents")
    .select("id, lead_id, title, sign_token, sent_at, signer_name, workspace_owner_id, user_id")
    .in("status", ["sent", "viewed"])
    .is("reminder_sent_at", null)
    .lte("sent_at", cutoff)
    .limit(50);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let sent = 0;
  for (const doc of docs || []) {
    try {
      const signUrl = `${SITE_URL.replace(/\/$/, "")}/sign/${doc.sign_token}`;
      const templateVariables = { "1": doc.signer_name || "הלקוח", "2": doc.title, "3": signUrl };
      const message = renderSignatureTemplate(SIGNATURE_TEMPLATE_NAMES.reminder, templateVariables);
      const ownerId = String((doc as any).workspace_owner_id ?? (doc as any).user_id);

      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-whatsapp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${SERVICE_ROLE}`,
          apikey: SERVICE_ROLE,
        },
        body: JSON.stringify({
          lead_id: doc.lead_id,
          message,
          template_id: SIGNATURE_TEMPLATE_NAMES.reminder,
          template_language: "he",
          template_variables: templateVariables,
          force_official: true,
          tenant_id: ownerId,
          ai_assisted: false,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        await admin
          .from("closing_documents")
          .update({ reminder_sent_at: now.toISOString() })
          .eq("id", doc.id);
        sent++;
      } else {
        console.error("reminder send failed for", doc.id, json);
      }
    } catch (e) {
      console.error("reminder loop error for", doc.id, e);
    }
  }

  return new Response(
    JSON.stringify({ checked: docs?.length ?? 0, reminders_sent: sent, expired: expiredCount ?? 0 }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
