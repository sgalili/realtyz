// Lead wall for the public listings board.
//
// Flow (strict, auditable — this is the commission paper trail):
//   1. `register` — a visitor who taps favourite / full details / navigation /
//      contact leaves name + WhatsApp number. A CRM contact is
//      created inside the listing's workspace and an interest record is opened.
//   2. `rita`    — the visitor talks to Rita. The FIRST real turn marks the
//      record as engaged and unlocks the full details.
//   3. `details` — exact address and contact details, returned ONLY for an
//      unlocked record.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkGuard, geoOf, guardIdentity, recordGuard } from "./guard.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { normalizePhone } from "../_shared/leadIntake.ts";
import { toPublicCard } from "../_shared/publicMask.ts";
import { hasVerifiedCallbackPhone } from "../_shared/callbackVerification.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
reportDeployed("public-lead-gate", "2026-12-23b");
import { sendInquiryFollowup } from "../_shared/ritaInquiryFollowup.ts";

const OFFICIAL_WA = "972537983832";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const str = (v: unknown, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Charges the publisher's wallet for a lead of this level and pays the partner
 * 80% of it (20% stays with the platform). Extra screening questions beyond the
 * first three add 10 ILS each — priced inside charge_lead_commission().
 */
// deno-lint-ignore no-explicit-any
async function chargeLead(admin: any, listingId: string, tier: number, refCode: string, leadId: string | null = null) {
  let affiliateId: string | null = null;
  if (refCode && leadId && /^[a-z0-9]{4,32}$/i.test(refCode)) {
    const { data, error } = await admin.rpc('record_property_referral_inquiry', { _listing_id: listingId, _lead_id: leadId, _code: refCode });
    if (error) throw error;
    affiliateId = data ?? null;
  }
  const { data, error } = await admin.rpc("charge_lead_commission", {
    _listing_id: listingId,
    _tier: tier,
    _affiliate_id: affiliateId,
    _reference_id: leadId,
  });
  if (error) {
    console.error("[public-lead-gate] charge failed", error);
    return null;
  }
  return data;
}

/** True only when this phone completed the inquiry code challenge and the clearance is still valid. */
// deno-lint-ignore no-explicit-any
const SELF_PHONE_MESSAGE = "זה מספר הטלפון שלך במערכת. פנייה מהמספר שלך או של הצוות שלך לא נשמרת כלקוח.";
/** The workspace owner or a team member filling the form on their own listing. */
async function isMemberPhone(admin: any, ownerId: string, phone: string): Promise<boolean> {
  const { data, error } = await admin.rpc("is_workspace_member_phone", { _owner: ownerId, _phone: phone });
  if (error) { console.warn("[public-lead-gate] member phone check failed", error.message); return false; }
  return data === true;
}

async function phoneOwnershipProven(admin: any, phone: string): Promise<boolean> {
  const { data, error } = await admin.from('inquiry_guard_challenges').select('status,otp_verified_at,cleared_until').eq('phone', phone).eq('status', 'cleared').not('otp_verified_at', 'is', null).gt('cleared_until', new Date().toISOString()).limit(1);
  return !error && hasVerifiedCallbackPhone(data);
}

/**
 * An inquiry joins a customer already saved in the workspace only after the visitor proved this exact
 * phone with a code. A clearance earned by the same device or network for another phone never counts.
 */
// deno-lint-ignore no-explicit-any
async function existingLeadGate(admin: any, ownerId: string, phone: string, geo: ReturnType<typeof geoOf>, verification: unknown): Promise<{ leadId?: string; challenge?: Record<string, unknown> }> {
  const { data: existing } = await admin.from("leads").select("id").eq("workspace_owner_id", ownerId).eq("phone_number", phone).maybeSingle();
  const leadId = existing?.id as string | undefined;
  if (!leadId || await phoneOwnershipProven(admin, phone)) return { leadId };
  const challenge = await checkGuard(admin, { phone, device: null, ip: null }, geo, verification, ownerId, true);
  if (challenge) return { challenge };
  return (await phoneOwnershipProven(admin, phone)) ? { leadId } : { challenge: { blocked: true, error: "האימות אינו זמין כרגע. נסו שוב מאוחר יותר." } };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  try {
    const backendUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!backendUrl || !serviceKey) throw new Error("missing backend configuration");
    const admin = createClient(backendUrl, serviceKey);

    const body = await req.json().catch(() => ({}));
    // Brokers-only SaaS: inquiries go straight to the listing's own broker workspace,
    // with no partner attribution and no per-lead pricing requirement.
    const { data: modeRow } = await admin.from("platform_system_settings").select("platform_mode").eq("id", true).maybeSingle();
    const brokersOnly = modeRow?.platform_mode === "brokers_only";
    if (brokersOnly && body && typeof body === "object") (body as any).ref = null;
    const action = str(body?.action, 20) || "register";

    // ---------------------------------------------------------- register
    if (action === "register") {
      const listingId = str(body?.listing_id, 60);
      const name = str(body?.name, 80);
      const phone = normalizePhone(str(body?.phone, 30));
      const intent = str(body?.intent, 30) || "details";
      const comment = str(body?.comment, 1000);
      if (!listingId || !name || !phone) {
        return json({ error: "שם וטלפון תקין הם שדות חובה" }, 400);
      }

      const { data: listing, error: listingError } = await admin
        .from("listings")
        .select("id, city, address, neighborhood, deal_type, asking_price, workspace_owner_id, user_id, is_published, affiliate_enabled, affiliate_tier1_amount, contact_options, latitude, longitude")
        .eq("id", listingId)
        .maybeSingle();
      if (listingError) throw listingError;
      if (!listing || (!brokersOnly && (!(listing.is_published || listing.affiliate_enabled) || (intent === 'digital' && !(Number(listing.affiliate_tier1_amount) > 0))))) {
        return json({ error: "הנכס אינו זמין" }, 404);
      }
      const gid = await guardIdentity(req, body, phone);
      // A partner link can earn a reward, so the visitor must prove the phone with a code first.
      const referred = !brokersOnly && /^[a-z0-9]{4,32}$/i.test(str(body?.ref, 40));
      const guard = await checkGuard(admin, gid, geoOf(listing), body?.verification, listing.workspace_owner_id ?? listing.user_id, referred);
      if (guard) return json(guard, guard.blocked ? 429 : 200);
      const ownerId = listing.workspace_owner_id ?? listing.user_id;
      // The account owner and the team are never clients of their own workspace.
      if (await isMemberPhone(admin, ownerId, phone)) return json({ error: SELF_PHONE_MESSAGE }, 400);
      const known = await existingLeadGate(admin, ownerId, phone, geoOf(listing), body?.verification);
      if (known.challenge) return json(known.challenge, known.challenge.blocked ? 429 : 200);
      await recordGuard(admin, gid, listing.id, geoOf(listing), "register");
      // Publisher-defined extra form fields: validated against the stored
      // definition only, never against anything the visitor claims.
      const defs: any[] = Array.isArray((listing as any).contact_options?.form_fields) ? (listing as any).contact_options.form_fields.slice(0, 20) : [];
      const given = new Map<string, unknown>((Array.isArray(body?.form_answers) ? body.form_answers : []).slice(0, 20).map((a: any) => [String(a?.id ?? ""), a?.value]));
      const formAnswers: Array<{ label: string; value: string | string[] }> = [];
      if (intent === "digital") {
        for (const f of defs) {
          const opts: string[] = Array.isArray(f?.options) ? f.options.map(String) : [];
          const raw = given.get(String(f?.id ?? ""));
          let value: string | string[] = "";
          if (f?.type === "multi") value = (Array.isArray(raw) ? raw.map(String) : []).filter((v) => opts.includes(v));
          else {
            const v = typeof raw === "string" ? raw.trim().slice(0, 300) : "";
            if (f?.type === "single") value = opts.includes(v) ? v : "";
            else if (f?.type === "yesno") value = v === "כן" || v === "לא" ? v : "";
            else value = v;
          }
          const empty = Array.isArray(value) ? value.length === 0 : !value;
          if (f?.required && empty) return json({ error: `יש למלא: ${String(f?.label ?? "").slice(0, 120)}` }, 400);
          if (!empty) formAnswers.push({ label: String(f?.label ?? "").slice(0, 120), value });
        }
      }

      // CRM contact inside the listing's workspace (never a global contact).
      let leadId = known.leadId;
      // A verified returning visitor never modifies the existing CRM contact; the
      // inquiry is recorded as a new message/interest linked to it instead.
      if (!leadId) {
        const { data: inserted, error: insertError } = await admin
          .from("leads")
          .insert({
            workspace_owner_id: ownerId,
            phone_number: phone,
            full_name: name,
            city: listing.city ?? null,
            deal_type: listing.deal_type === "rent" ? "rent" : "sale",
            lead_stage: "new",
            status: "new",
            last_interaction_at: new Date().toISOString(),
          })
          .select("id")
          .single();
        if (insertError) throw insertError;
        leadId = inserted.id as string;
        // A new client from the "השארת פרטים" button gets Rita's handling the owner chose for it.
        await admin.rpc('apply_listing_contact_automation', { _owner: ownerId, _lead: leadId, _listing: listing.id, _button: 'digital' }).then(() => null, () => null);
      }

      const accessToken = crypto.randomUUID().replace(/-/g, "");
      const { error: interestError } = await admin.from("public_listing_interest").insert({
        listing_id: listing.id,
        lead_id: leadId,
        workspace_owner_id: ownerId,
        visitor_name: name,
        visitor_phone: phone,
        callback_window: null,
        access_token: accessToken,
        intent,
      });
      if (interestError) throw interestError;

      await admin.from("interaction_activity_log").insert({
        user_id: ownerId,
        workspace_owner_id: ownerId,
        thread_key: `public-board:${listing.id}:${phone}`,
        platform: "web",
        action_type: "lead_gate_registration",
        actor_type: "system",
        content: `${brokersOnly ? "פנייה חדשה מעמוד הנכס" : "מתעניין חדש מהלוח הציבורי"}: ${name} · ${phone}`,
        metadata: { listing_id: listing.id, lead_id: leadId, intent, comment: comment || null, form_answers: formAnswers },
      });

      const { error: stateError } = await admin.from('listing_inquiry_states').upsert({ listing_id: listing.id, lead_id: leadId, workspace_owner_id: ownerId, channel: 'web', verified_name: name, evidence_source: (await phoneOwnershipProven(admin, phone)) ? 'verified_phone_challenge' : 'submitted_name_phone', answers: formAnswers }, { onConflict: 'listing_id,lead_id,channel' });
      if (stateError) throw stateError;
      // Only verified name + phone qualifies here, never a screened tier.
      const billing = await chargeLead(admin, listing.id, 1, str(body?.ref, 40), leadId ?? null);
      // Rita writes to the visitor at once from the official WhatsApp, in her own name, and continues the screening there.
      const followup = await sendInquiryFollowup(admin, { phone, name, place: [listing.address, listing.city].filter(Boolean).join(', ') }).catch(() => ({ sent: false, reason: 'error' }));
      if (!followup.sent) console.warn(`[public-lead-gate] rita followup not sent: ${followup.reason}`);

      return json({
        token: accessToken,
        unlocked: false,
        greeting: `היי ${name}, אני ריטה. ספרי לי מה חשוב לך בנכס הזה ואשלח לך מיד את כל הפרטים המלאים.`,
      });
    }

    // ---------------------------------------------------------- callback
    // A visitor asked to be called back. The contact is saved EVERYWHERE first
    // (CRM contact, interest record, activity log, call task) and only then do we
    // try the automated AI call. A failed call is never shown to the visitor: it
    // is logged as a failed attempt that the partner can retry or call manually.
    if (action === "callback") {
      const listingId = str(body?.listing_id, 60);
      const name = str(body?.name, 80);
      const phone = normalizePhone(str(body?.phone, 30));
      if (!listingId || !name || !phone) return json({ error: "שם מלא ומספר טלפון תקין הם שדות חובה" }, 400);
      const { data: listing } = await admin.from("listings").select("id, city, address, house_number, property_title, deal_type, workspace_owner_id, user_id, contact_options, affiliate_enabled, is_published, affiliate_tier3_amount, latitude, longitude").eq("id", listingId).maybeSingle();
      if (!listing || (!brokersOnly && (!(listing.affiliate_enabled || listing.is_published) || !(Number(listing.affiliate_tier3_amount) > 0)))) return json({ error: "אפשרות השיחה אינה זמינה" }, 404);
      const gid = await guardIdentity(req, body, phone);
      const guard = await checkGuard(admin, gid, geoOf(listing), body?.verification, listing.workspace_owner_id ?? listing.user_id, true);
      if (guard) return json(guard, guard.blocked ? 429 : 200);
      const ownerId = listing.workspace_owner_id ?? listing.user_id;
      if (await isMemberPhone(admin, ownerId, phone)) return json({ error: SELF_PHONE_MESSAGE }, 400);
      const known = await existingLeadGate(admin, ownerId, phone, geoOf(listing), body?.verification);
      if (known.challenge) return json(known.challenge, known.challenge.blocked ? 429 : 200);
      await recordGuard(admin, gid, listing.id, geoOf(listing), "callback");
      const refCode = str(body?.ref, 40);
      let affiliateId: string | null = null;
      if (refCode) {
        const { data: referral } = await admin.from("affiliate_referrals").select("affiliate_id").eq('listing_id', listing.id).ilike("tracking_code", /^[a-z0-9]{4,32}$/i.test(refCode) ? refCode : 'invalid').maybeSingle();
        affiliateId = (referral?.affiliate_id as string | undefined) ?? null;
      }

      let leadId = known.leadId;
      if (!leadId) {
        const { data: inserted, error: insertError } = await admin.from("leads").insert({ workspace_owner_id: ownerId, phone_number: phone, full_name: name, city: listing.city ?? null, deal_type: listing.deal_type === "rent" ? "rent" : "sale", lead_stage: "new", status: "new", last_interaction_at: new Date().toISOString() }).select("id").single();
        if (insertError) throw insertError;
        leadId = inserted.id as string;
        // A new client from the phone button gets Rita's handling the owner chose for it.
        await admin.rpc('apply_listing_contact_automation', { _owner: ownerId, _lead: leadId, _listing: listing.id, _button: 'phone' }).then(() => null, () => null);
      }

      const addressLabel = [str(listing.address, 80), str(listing.house_number, 10)].filter(Boolean).join(" ") || str(listing.property_title, 80) || "נכס";
      await admin.from("public_listing_interest").insert({ listing_id: listing.id, lead_id: leadId, workspace_owner_id: ownerId, visitor_name: name, visitor_phone: phone, access_token: crypto.randomUUID().replace(/-/g, ""), intent: "phone" });
      await admin.from("interaction_activity_log").insert({
        user_id: ownerId,
        workspace_owner_id: ownerId,
        thread_key: `public-board:${listing.id}:${phone}`,
        platform: "phone",
        action_type: "callback_requested",
        actor_type: "system",
        content: `בקשת חזרה טלפונית: ${name} · ${phone} · ${addressLabel}`,
        metadata: { listing_id: listing.id, lead_id: leadId, affiliate_id: affiliateId },
      });
      // Call task for the workspace so a human can always take over.
      await admin.from("scheduled_items").insert({
        user_id: ownerId,
        workspace_owner_id: ownerId,
        title: `שיחה חוזרת: ${name}`,
        content: `${name} ביקש שיחה חוזרת לגבי ${addressLabel}. טלפון: ${phone}`,
        item_type: "call",
        channel: "phone",
        status: "pending",
        scheduled_for: new Date().toISOString(),
        metadata: { lead_id: leadId, listing_id: listing.id, phone, affiliate_id: affiliateId, origin: "public_phone_callback" },
      });

      const rawQuestions = listing.contact_options?.questions_phone ?? listing.contact_options?.questions;
      const questions = Array.isArray(rawQuestions) ? rawQuestions.filter((q: unknown) => typeof q === "string") : [];
      const instructions = ["השיחה מתייחסת אך ורק לנכס שנשלח אליך.", "בקש תחילה את השם המלא; מספר הטלפון כבר ידוע. לאחר מכן שאל את כל שאלות הסינון של המפרסם, אחת בכל פעם. תשובות חסרות, שליליות או לא ברורות אינן פנייה מסוננת.", ...questions.map((q: string, i: number) => `שאלה ${i + 1}: ${q}`)].join("\n");

      let callOk = false;
      let callError = "";
      let callId: string | null = null;
      let conversationId: string | null = null;
      let callContextId: string | null = null;
      // Rita may dial only after this phone completed the inquiry OTP challenge.
      // Otherwise the broker receives a callback task instead of an automated call.
      const { data: verifiedChallenge, error: verificationError } = await admin.from('inquiry_guard_challenges').select('status,otp_verified_at,cleared_until').eq('phone', phone).eq('status', 'cleared').not('otp_verified_at', 'is', null).gt('cleared_until', new Date().toISOString()).limit(1);
      const phoneVerified = !verificationError && hasVerifiedCallbackPhone(verifiedChallenge);
      if (!phoneVerified) callError = "awaiting_broker_callback";
      if (phoneVerified) try {
        const appUrl = (Deno.env.get("PUBLIC_SITE_URL") || "https://toraff.co.il").replace(/\/$/, "");
        const response = await fetch(`${appUrl}/api/public/rita/outbound`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` }, body: JSON.stringify({ lead_id: leadId, property_id: listing.id, instructions, workspace_owner_id: ownerId, call_role: "property_lead", source: "property_landing_callback", record_call: false }) });
        const callData = await response.json().catch(() => ({}));
        callOk = response.ok && !callData?.error;
        callError = callOk ? "" : str(callData?.error ?? `HTTP ${response.status}`, 400);
        callId = str(callData?.call_id ?? callData?.call?.callSid, 120) || null;
        conversationId = str(callData?.conversation_id, 160) || null;
        callContextId = str(callData?.context_id, 80) || null;
      } catch (callException) {
        callError = str((callException as Error)?.message, 400) || "call_failed";
      }

      // Attempt log — the partner dashboard reads failures from here.
      await admin.from("call_records").insert({
        user_id: ownerId,
        lead_id: leadId,
        caller_phone: phone,
        direction: "outbound",
        status: callOk ? "queued" : "failed",
        handled_by: "ai",
        needs_callback: !callOk,
        callback_reason: callOk ? null : callError.slice(0, 200),
        started_at: new Date().toISOString(),
        elevenlabs_conversation_id: conversationId,
        metadata: { listing_id: listing.id, affiliate_id: affiliateId, lead_name: name, address: addressLabel, provider: "elevenlabs", provider_call_id: callId, rita_call_context_id: callContextId, error: callOk ? null : callError },
      });
      if (!callOk && callError !== "awaiting_broker_callback") {
        console.error("[public-lead-gate] ai call failed", callError);
        await admin.from("integration_error_logs").insert({ integration: "elevenlabs", function_name: "rita-outbound", error_message: callError.slice(0, 500), context: { lead_id: leadId, listing_id: listing.id, workspace_owner_id: ownerId } }).then(() => {}, () => {});
      }

      const { error: stateError } = await admin.from('listing_inquiry_states').upsert({ listing_id: listing.id, lead_id: leadId, workspace_owner_id: ownerId, channel: 'phone', verified_name: str(body?.name, 80) || null, questions, answers: [], evidence_source: phoneVerified ? 'verified_phone_challenge' : 'callback_identity_only' }, { onConflict: 'listing_id,lead_id,channel' });
      if (stateError) throw stateError;
      // A callback request is identity capture, NOT a satisfactory conversation.
      const billing = await chargeLead(admin, listing.id, 1, refCode, leadId ?? null);
      // Always a success for the visitor.
      // Whatever happened with the call, Rita also writes on the official WhatsApp so the visitor is never left waiting.
      const followup = await sendInquiryFollowup(admin, { phone, name, place: [listing.address, listing.city].filter(Boolean).join(', ') }).catch(() => ({ sent: false, reason: 'error' }));
      if (!followup.sent) console.warn(`[public-lead-gate] rita followup after call not sent: ${followup.reason}`);
      return json({ success: true, call_initiated: callOk });
    }

    // ------------------------------------------------------------- rita
    if (action === "rita") {
      const token = str(body?.token, 80);
      const message = str(body?.message, 1200);
      if (!token || !message) return json({ error: "invalid request" }, 400);

      const { data: interest } = await admin
        .from("public_listing_interest")
        .select("id, lead_id, listing_id, workspace_owner_id, rita_engaged_at")
        .eq("access_token", token)
        .maybeSingle();
      if (!interest) return json({ error: "invalid token" }, 404);

      // Bound paid AI usage per inquiry: at most 20 assistant turns per token,
      // and no more than one turn every 3 seconds.
      const threadKey = `public-board:${interest.listing_id}:${interest.id}`;
      const { count: turns } = await admin
        .from("interaction_activity_log")
        .select("id", { count: "exact", head: true })
        .eq("thread_key", threadKey)
        .eq("action_type", "lead_gate_rita_turn");
      if ((turns ?? 0) >= 20) return json({ reply: "תודה! נציג יחזור אליך בהקדם עם כל הפרטים.", unlocked: true, limited: true });
      const { data: lastTurn } = await admin
        .from("interaction_activity_log")
        .select("created_at")
        .eq("thread_key", threadKey)
        .eq("action_type", "lead_gate_rita_turn")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (lastTurn?.created_at && Date.now() - new Date(String(lastTurn.created_at)).getTime() < 3000) {
        return json({ error: "too_many_requests" }, 429);
      }

      const now = new Date().toISOString();
      await admin
        .from("public_listing_interest")
        .update({
          rita_engaged_at: interest.rita_engaged_at ?? now,
          unlocked_at: now,
        })
        .eq("id", interest.id);

      // A first chat turn does not prove satisfactory screening.


      let reply = "תודה, קיבלתי. הפרטים המלאים של הנכס נפתחו עבורך למעלה.";
      try {
        const res = await fetch(`${backendUrl}/functions/v1/ai-agent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
          body: JSON.stringify({
            lead_id: interest.lead_id,
            workspace_owner_id: interest.workspace_owner_id,
            messages: [{ role: "user", content: message }],
          }),
        });
        const parsed = await res.json().catch(() => null);
        if (parsed?.content) reply = String(parsed.content);
      } catch (err) {
        console.error("[public-lead-gate] rita call failed", err);
      }

      await admin.from("interaction_activity_log").insert({
        user_id: interest.workspace_owner_id,
        workspace_owner_id: interest.workspace_owner_id,
        thread_key: `public-board:${interest.listing_id}:${interest.id}`,
        platform: "web",
        action_type: "lead_gate_rita_turn",
        actor_type: "ai_agent",
        content: message,
        metadata: { listing_id: interest.listing_id, lead_id: interest.lead_id },
      });

      return json({ reply, unlocked: true });
    }

    // ---------------------------------------------------------- details
    if (action === "details") {
      const token = str(body?.token, 80);
      if (!token) return json({ error: "invalid request" }, 400);

      const { data: interest } = await admin
        .from("public_listing_interest")
        .select("listing_id, unlocked_at, workspace_owner_id")
        .eq("access_token", token)
        .maybeSingle();
      if (!interest) return json({ error: "invalid token" }, 404);
      if (!interest.unlocked_at) {
        return json({ error: "locked", unlocked: false }, 403);
      }

      const { data: listing } = await admin
        .from("listings")
        .select("*")
        .eq("id", interest.listing_id)
        .maybeSingle();
      if (!listing) return json({ error: "not found" }, 404);

      const [{ data: profile }, { data: brand }] = await Promise.all([
        admin.from("profiles").select("full_name, broker_byline, broker_license_number").eq("id", interest.workspace_owner_id).maybeSingle(),
        admin.from("white_label_settings").select("agency_name, logo_url").eq("user_id", interest.workspace_owner_id).maybeSingle(),
      ]);

      const card = toPublicCard(listing as any);
      return json({
        unlocked: true,
        property: {
          ...card,
          masked: false,
          address: listing.address ?? null,
          house_number: listing.house_number ?? null,
          apartment_number: listing.apartment_number ?? null,
          latitude: listing.latitude ?? null,
          longitude: listing.longitude ?? null,
          project_name: listing.project_name ?? null,
          available_from: listing.available_from ?? null,
          parking: listing.parking ?? null,
          elevator: listing.elevator ?? null,
          features: listing.features ?? null,
          attributes: listing.attributes ?? null,
          description: listing.long_description || listing.description || card.description,
        },
        contact: {
          broker_name: profile?.broker_byline || profile?.full_name || null,
          office_name: brand?.agency_name || null,
          broker_license_number: profile?.broker_license_number || null,
          whatsapp_number: OFFICIAL_WA,
          whatsapp_url: `https://wa.me/${OFFICIAL_WA}`,
        },
      });
    }

    return json({ error: "unknown action" }, 400);
  } catch (error) {
    const e = error as { code?: string; message?: string; details?: string };
    console.error("[public-lead-gate] failed", { code: e?.code, message: e?.message, details: e?.details });
    const validation = e?.code === "23505" || e?.code === "23514" || e?.code === "22P02" || e?.code === "23502";
    return json({ error: validation ? "חלק מהפרטים אינם תקינים, אנא בדקו ונסו שוב" : "שליחת הפרטים נכשלה, אנא נסו שוב בעוד רגע", code: e?.code ?? "unknown" }, validation ? 400 : 500);
  }
});
