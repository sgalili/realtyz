import { reportDeployed } from "../_shared/deployMark.ts";
reportDeployed("send-message", "2026-12-27b");
import { whatsappSendApproved } from "../_shared/whatsappApproval.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3.25.76";
import { sendSms019 } from "../_shared/sms019.ts";
import { canSendForWorkspace, userFromRequest } from "../_shared/authz.ts";
import { leadInWorkspace, samePhone } from "../_shared/outboundSendPolicy.ts";

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toLocalIL(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = String(raw).replace(/\D/g, "");
  if (d.startsWith("972")) d = `0${d.slice(3)}`;
  else if (d.startsWith("5") && d.length === 9) d = `0${d}`;
  return /^05\d{8}$/.test(d) ? d : null;
}

function toIntlIL(raw: string | null | undefined): string | null {
  const local = toLocalIL(raw);
  return local ? `972${local.slice(1)}` : null;
}

async function sendSms(
  admin: ReturnType<typeof createClient>,
  phone: string,
  body: string,
  workspaceOwnerId?: string | null,
) {
  // 019 is the ONLY SMS gateway. The sender is resolved per workspace, so a
  // workspace never sends through another workspace's 019 account.
  return await sendSms019(admin as any, phone, body, workspaceOwnerId ?? null);
}

const WebhookPayload = z.object({
  lead_id: z.string().uuid().optional(),
  content: z.string().min(1).max(5000),
  channel: z.string().default("whatsapp"),
  phone_number: z.string().optional(),
  attachment: z.unknown().optional(),
  // Files the composer uploaded to the private chat-media bucket, sent as real media from the personal line.
  media: z.array(z.object({ path: z.string().min(3).max(300), name: z.string().min(1).max(160) })).max(10).optional(),
  invite_channel: z.string().optional(),
  whatsapp_approval: z.object({ lead_id: z.string().uuid().optional(), phone_number: z.string().max(30).optional(), content: z.string().min(1).max(5000) }).optional(),
  drip: z.object({
    enabled: z.boolean().default(false),
    daily_limit: z.number().int().min(1).max(1000).default(50),
    send_window_start: z.string().default("08:00"),
    send_window_end: z.string().default("20:00"),
    stagger_min_minutes: z.number().int().min(1).max(120).default(7),
    stagger_max_minutes: z.number().int().min(1).max(240).default(23),
  }).optional(),
}).refine((v) => !!v.lead_id || !!v.phone_number, {
  message: "lead_id or phone_number is required",
});

async function buildInviteLink(
  supabase: ReturnType<typeof createClient>,
  channel: string,
): Promise<string | null> {
  // Look up the workspace's shared social profile to derive m.me / ig.me links.
  const { data: prof } = await supabase
    .from("workspace_social_profile")
    .select("facebook_page_id, facebook_page_name, connected_platforms")
    .eq("id", "00000000-0000-0000-0000-000000000001")
    .maybeSingle();
  const p: any = prof || {};
  const pageId = p.facebook_page_id || p.facebook_page_name;
  const connected: any = p.connected_platforms || {};
  const getConnected = (name: string) => {
    if (connected && !Array.isArray(connected) && typeof connected === "object") return connected[name] || null;
    if (Array.isArray(connected)) {
      return connected.find((item: any) => {
        if (typeof item === "string") return item.toLowerCase() === name;
        return String(item?.platform || item?.name || "").toLowerCase() === name;
      }) || null;
    }
    return null;
  };
  const ig = getConnected("instagram") || {};
  const tg = getConnected("telegram") || {};
  const li = getConnected("linkedin") || {};
  const igUser = ig?.username || ig?.handle;
  const tgBot = tg?.bot_username || tg?.username || tg?.handle;
  const liUrl = li?.url || li?.profile_url || li?.profileUrl || li?.company_url || li?.companyUrl;
  const liUser = li?.username || li?.handle || li?.vanity_name || li?.vanityName;
  switch (channel) {
    case "messenger":
    case "facebook":
      return pageId ? `https://m.me/${pageId}` : null;
    case "instagram":
      return igUser ? `https://ig.me/m/${igUser}` : null;
    case "telegram":
      return tgBot ? `https://t.me/${tgBot}` : null;
    case "linkedin":
      return liUrl ? String(liUrl) : (liUser ? `https://www.linkedin.com/in/${liUser}` : null);
    default:
      return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const parsed = WebhookPayload.safeParse(await req.json());
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: parsed.error.flatten().fieldErrors }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { lead_id, content, channel, phone_number, attachment, drip, invite_channel } = parsed.data;

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
      return new Response(JSON.stringify({ error: "נדרש חיבור משתמש כדי לשלוח לאישור" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Channel credentials (WhatsApp Business, SMS, ...) belong to the WORKSPACE
    // OWNER, not to each team member. Resolve the active workspace owner so a
    // collaborator's send is routed through the owner's authorized Meta number.
    let workspaceOwnerId = userData.user.id;
    try {
      const { data: prof } = await admin
        .from("profiles")
        .select("active_workspace_owner_id")
        .eq("id", userData.user.id)
        .maybeSingle();
      const owner = (prof as any)?.active_workspace_owner_id;
      if (owner) workspaceOwnerId = owner as string;
    } catch (_e) { /* fall back to self */ }

    // View-only demo accounts never send, and a workspace is used only by its owner
    // or a client-handling team member; anyone else sends from their own account.
    const verifiedCaller = await userFromRequest(req);
    if (!verifiedCaller || verifiedCaller.userId !== userData.user.id) {
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (workspaceOwnerId !== userData.user.id && !(await canSendForWorkspace(userData.user.id, workspaceOwnerId, admin as any))) workspaceOwnerId = userData.user.id;

    // The selected client must belong to the verified workspace, or be a client the
    // server itself linked to this partner. Anything else is refused before any send.
    let voter: { id: string; phone_number: string | null; full_name: string | null; workspace_owner_id: string | null } | null = null;
    if (lead_id) {
      const { data: row } = await admin.from("leads").select("id, phone_number, full_name, workspace_owner_id").eq("id", lead_id).maybeSingle();
      let allowed = leadInWorkspace(row as any, workspaceOwnerId);
      if (row && !allowed) {
        const { data: linked } = await supabase.rpc("affiliate_can_access_lead", { _lead_id: lead_id });
        allowed = linked === true;
      }
      if (!row || !allowed) {
        return new Response(JSON.stringify({ error: "recipient_not_authorized" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      voter = row as any;
    }

    // A direct phone number must be the selected client's number, a client of the verified workspace, or the caller's own.
    if (phone_number) {
      const tail = phone_number.replace(/\D/g, "").slice(-9);
      // Direct numbers must be valid Israeli mobiles; foreign numbers are never accepted.
      if (tail.length !== 9 || !toLocalIL(phone_number)) {
        return new Response(JSON.stringify({ error: "invalid_phone_number" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: me } = await admin.from("profiles").select("phone").eq("id", userData.user.id).maybeSingle();
      const mine = [me?.phone, userData.user.phone].some((p) => String(p ?? "").replace(/\D/g, "").endsWith(tail));
      if (!mine) {
        const { data: match } = voter
          ? { data: samePhone(voter.phone_number, phone_number) ? [voter] : [] }
          : await admin.from("leads").select("id").eq("workspace_owner_id", workspaceOwnerId).like("phone_number", `%${tail}`).limit(1);
        if (!match?.length) {
          return new Response(JSON.stringify({ error: "recipient_not_authorized" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
      }
    }

    // If this is an invite send, resolve the destination channel deep-link and
    // template {LINK} into the content.
    let finalContent = content;
    if (invite_channel && content.includes("{LINK}")) {
      const url = await buildInviteLink(admin, invite_channel);
      if (!url) {
        return new Response(JSON.stringify({ error: "invite_link_unavailable", details: "No invite link is configured for this channel" }), {
          status: 422,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      finalContent = content.replace(/\{LINK\}/g, url || "");
    }

    if (channel === 'whatsapp' && (!whatsappSendApproved(parsed.data.whatsapp_approval, { leadId: lead_id, phone: phone_number, content, finalContent }))) return new Response(JSON.stringify({ error: 'נדרש אישור מפורש לנמען ולתוכן המלא לפני שליחת וואטסאפ' }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    // Invites must be delivered immediately over WA/SMS. Do not put them in the
    // human approval queue, otherwise the broker sees "queued" and the lead never
    // receives the link that opens Messenger/Instagram.
    if (invite_channel && (channel === "whatsapp" || channel === "sms")) {
      const destinationPhone = phone_number || voter?.phone_number || "";
      if (!destinationPhone) {
        return new Response(JSON.stringify({ error: "missing_phone_number" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (channel === "whatsapp") {
        const intl = toIntlIL(destinationPhone);
        if (!intl) {
          return new Response(JSON.stringify({ error: "invalid_phone_number" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        const waRes = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceRoleKey}`,
            apikey: serviceRoleKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ lead_id, phone_number: intl, message: finalContent, tenant_id: workspaceOwnerId }),
        });
        const waText = await waRes.text();
        let waJson: any = null; try { waJson = waText ? JSON.parse(waText) : null; } catch { /* keep */ }
        if (!waRes.ok || waJson?.success === false) {
          return new Response(JSON.stringify({ error: waJson?.error || "whatsapp_invite_failed", details: waJson || waText }), {
            status: waRes.ok ? 502 : waRes.status,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ success: true, sent: true, provider: waJson?.provider || "whatsapp" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const sms = await sendSms(admin, destinationPhone, finalContent, workspaceOwnerId);
      if (!sms.ok) {
        return new Response(JSON.stringify({ error: "sms_invite_failed", details: sms.error }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      await admin.from("messages").insert({
        lead_id,
        content: finalContent,
        direction: "outbound",
        sender_type: "agent",
        channel: "sms",
        platform: "sms",
        metadata: { provider: sms.provider, message_id: sms.message_id, invite_channel },
      } as any);
      return new Response(JSON.stringify({ success: true, sent: true, provider: sms.provider }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Direct DM channels (Messenger / Instagram / raw Facebook DM) bypass the
    // approval queue: they send immediately through the official Meta Send API
    // and the outbound row is inserted by meta-dm-send.
    if (channel === "messenger" || channel === "instagram" || channel === "facebook") {
      if (!lead_id) {
        return new Response(JSON.stringify({ success: false, sent: false, fallback: true, error: "missing_lead_id", code: "missing_lead_id" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const dmRes = await fetch(`${supabaseUrl}/functions/v1/meta-dm-send`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ lead_id, content: finalContent, platform: channel }),
      });
      const dmText = await dmRes.text();
      let dmJson: any = null; try { dmJson = dmText ? JSON.parse(dmText) : null; } catch { /* keep */ }
      if (!dmRes.ok) {
        const isNoPsid = dmJson?.error === "no_recipient_psid" || dmJson?.code === "no_recipient_psid";
        // Return 200 with a fallback flag so the client's invoke() doesn't
        // treat this as a runtime error (which surfaces as a blank-screen crash).
        return new Response(JSON.stringify({
          success: false,
          sent: false,
          fallback: isNoPsid,
          error: dmJson?.error || `dm_send_failed_${dmRes.status}`,
          code: isNoPsid ? "no_recipient_psid" : (dmJson?.code || null),
          details: dmJson?.details || dmJson?.raw || dmText,
        }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      return new Response(JSON.stringify({ success: true, sent: true, provider: dmJson?.provider ?? null }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // WhatsApp from the inbox composer must be delivered NOW through the
    // official Meta WhatsApp Business API (send-whatsapp = Meta Cloud API only),
    // not parked in the human approval queue.
    if (channel === "whatsapp") {
      if (!whatsappSendApproved(parsed.data.whatsapp_approval, { leadId: lead_id, phone: phone_number, content, finalContent })) return new Response(JSON.stringify({ error: 'נדרש אישור מפורש לנמען ולתוכן המלא לפני שליחת וואטסאפ' }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      const destinationPhone = phone_number || voter?.phone_number || "";
      const intl = toIntlIL(destinationPhone) ?? (phone_number ? null : (destinationPhone.replace(/\D/g, "") || null));
      if (!intl) {
        return new Response(JSON.stringify({ error: "אין מספר טלפון תקין לשליחה" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Only the caller's own uploads are signed, for a few minutes, and handed to the sender.
      const media: { url: string; file_name: string; path: string }[] = [];
      for (const m of parsed.data.media ?? []) {
        if (!m.path.startsWith(`${userData.user.id}/`) || m.path.includes('..')) return new Response(JSON.stringify({ error: 'הקובץ המצורף אינו תקין' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        const { data: signed, error: signError } = await admin.storage.from('personal-wa-media').createSignedUrl(m.path, 900);
        if (signError || !signed?.signedUrl) return new Response(JSON.stringify({ error: 'הקובץ המצורף לא נמצא. צרפו אותו שוב' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        media.push({ url: signed.signedUrl, file_name: m.name, path: m.path });
      }
      // "📎" alone is the composer's mark for files without text: no separate text message is sent.
      const textToSend = media.length && finalContent.trim() === '📎' ? undefined : finalContent;
      const waRes = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          apikey: serviceRoleKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ lead_id, phone_number: intl, ...(textToSend ? { message: textToSend } : {}), ...(media.length ? { media } : {}), tenant_id: workspaceOwnerId }),
      });
      const waText = await waRes.text();
      let waJson: any = null; try { waJson = waText ? JSON.parse(waText) : null; } catch { /* keep raw */ }
      if (!waRes.ok || waJson?.success === false) {
        // send-whatsapp already returns a short, human-readable Hebrew reason.
        // Never leak the raw provider payload to the UI.
        return new Response(JSON.stringify({
          error: waJson?.error || "שליחת ההודעה בוואטסאפ נכשלה — נסה שוב",
          code: (waJson?.details as any)?.code ?? null,
        }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({
        success: true,
        sent: true,
        provider: waJson?.provider || "WBA",
        message_id: waJson?.message_id ?? null,
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // SMS from the inbox composer must be delivered now, not queued for human

    // approval. Try the configured SMS gateways and persist the outbound row.
    if (channel === "sms") {
      const destinationPhone = phone_number || voter?.phone_number || "";
      if (!destinationPhone) {
        return new Response(JSON.stringify({ error: "missing_phone_number" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const sms = await sendSms(admin, destinationPhone, finalContent, workspaceOwnerId);
      if (!sms.ok) {
        return new Response(JSON.stringify({ error: "sms_send_failed", details: sms.error }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { error: recordError } = await admin.rpc("record_interaction_message", {
        _lead_id: lead_id,
        _platform: "sms",
        _direction: "outbound",
        _sender_type: "agent",
        _content: finalContent,
        _external_id: sms.message_id ?? `sms-out:${crypto.randomUUID()}`,
        _created_at: new Date().toISOString(),
        _metadata: { provider: sms.provider },
      });
      if (recordError) throw recordError;
      return new Response(JSON.stringify({ success: true, sent: true, provider: sms.provider }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: approval, error: dbError } = await supabase
      .from("approval_queue")
      .insert({
        user_id: userData.user.id,
        content_type: "outbound_message",
        platform: channel,
        target_lead_id: lead_id,
        target_label: voter?.full_name || phone_number || voter?.phone_number || null,
        title: `הודעה ממתינה לאישור - ${voter?.full_name || channel}`,
        proposed_content: finalContent,
        confidence_score: 100,
        requires_human_review: true,
        source_citations: [],
        metadata: { phone_number: phone_number || voter?.phone_number, attachment, drip_feed: drip || { enabled: false }, invite_channel: invite_channel || null },
        created_by_ai: false,
      })
      .select()
      .single();

    if (dbError) {
      console.error("DB insert error:", dbError);
      return new Response(
        JSON.stringify({
          error: "Failed to queue message",
          code: (dbError as any).code,
          details: dbError.message,
          hint: (dbError as any).hint,
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        queued: true,
        approval_id: approval.id,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Unexpected error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
