// Smart Matchmaker — AI draft for sharing a property
//
// Drafts a professional WhatsApp message that introduces a specific property
// to a lead, weaving in a personal note based on their recent chat history.
// Uses Lovable AI Gateway (Gemini 2.5 Flash by default).
//
// Request body:
//   {
//     lead_id: uuid,
//     property: PropertyResult   // produced by homely-search
//   }
//
// Returns: { draft: string }

import { requireCaller, enforceRequestScope } from "../_shared/authz.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { loadAgentPersona, renderPersonaPrompt } from "../_shared/persona.ts";
import { enforceOwnerLaws, fetchOwnerBranding } from "../_shared/owner-laws.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
reportDeployed("draft-property-share", "2026-12-30c");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function formatPrice(price: number | null, currency = "₪") {
  if (!price) return "—";
  return `${currency}${Number(price).toLocaleString("he-IL")}`;
}

function localFallbackDraft(lead: any, property: any) {
  const name = lead?.full_name?.split(" ")?.[0] || "שלום";
  const title = property?.title || "נכס חדש";
  const price = formatPrice(property?.price, property?.currency || "₪");
  const desc = (property?.description || "").slice(0, 200);
  const lines = [
    `היי ${name},`,
    ``,
    `מצאתי נכס שעשוי להתאים לכם בדיוק:`,
    `🏡 ${title}`,
    `💰 ${price}`,
    property?.city ? `📍 ${property.city}` : null,
    property?.rooms ? `🛏️ ${property.rooms} חדרים` : null,
    desc ? `\n${desc}` : null,
    `\nאשמח לקבוע סיור — מתי נוח לכם?`,
  ].filter(Boolean);
  return lines.join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const __caller = await requireCaller(req, ["service", "user"]);
  if (__caller instanceof Response) return __caller;
  const __scope = await enforceRequestScope(req, __caller);
  if (__scope) return __scope;

  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Unauthorized" }, 401);

    const { lead_id, property: rawProperty, listing_id, style } = await req.json().catch(() => ({} as any));
    let property = rawProperty;
    if (!lead_id || !property) {
      return json({ error: "lead_id and property are required" }, 400);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    // A matched property for a buyer: the saved listing (current price and every detail) wins over what the match list carried.
    if (listing_id) {
      const { data: row } = await userClient.from("listings")
        .select("property_title, address, asking_price, city, neighborhood, rooms, sqm, floor, parking, elevator, features, attributes, additional_details, long_description, description")
        .eq("id", listing_id).maybeSingle();
      if (row) property = { ...property, street: String(row.address || property.address || '').replace(/\d+[א-ת]?/g, '').replace(/\s+/g, ' ').trim() || null, title: row.property_title || property.title, price: row.asking_price ?? property.price, city: row.city || property.city,
        neighborhood: row.neighborhood || property.neighborhood, rooms: row.rooms ?? property.rooms, sqm: row.sqm ?? property.sqm, floor: row.floor, parking: row.parking, elevator: row.elevator,
        attributes: { ...(property.attributes ?? {}), ...((row.attributes as object) ?? {}), ...((row.additional_details as object) ?? {}), ...(((row.features as any)?.extras as object) ?? {}) },
        description: row.long_description || row.description || property.description };
    }

    // Load the lead + recent history for personalization
    const { data: lead } = await admin
      .from("leads")
      .select("id, full_name, gender, city, interest_tag, preferences, lead_stage, loyalty_tier")
      .eq("id", lead_id)
      .maybeSingle();

    const { data: recentMsgs } = await admin
      .from("messages")
      .select("content, direction, created_at")
      .eq("lead_id", lead_id)
      .order("created_at", { ascending: false })
      .limit(8);

    // The buyer's requirements as the last match search resolved them, and what the client said about properties sent before.
    const { data: lastJob } = await admin.from("buyer_search_jobs").select("criteria").eq("lead_id", lead_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const { data: sentBefore } = await admin.from("lead_property_sends").select("snapshot, response, response_note").eq("lead_id", lead_id).order("sent_at", { ascending: false }).limit(10);
    const feedbackLines = (sentBefore || []).filter((s: any) => s.response !== "none" || s.response_note)
      .map((s: any) => `${s.response === "rejected" ? "rejected" : s.response === "interested" ? "interested" : "no answer"}: ${s.snapshot?.title || s.snapshot?.address || "property"}${s.response_note ? ` (client said: ${String(s.response_note).slice(0, 200)})` : ""}`);

    const historySummary = (recentMsgs || [])
      .reverse()
      .map((m) => `[${m.direction}] ${String(m.content || "").slice(0, 200)}`)
      .join("\n");

    // If the AI gateway isn't configured, return a polished fallback
    if (!LOVABLE_API_KEY) {
      return json({ draft: localFallbackDraft(lead, property) });
    }

    const persona = await loadAgentPersona(
      SUPABASE_URL,
      ANON_KEY,
      req.headers.get("Authorization") ?? "",
    );
    const personaBlock = renderPersonaPrompt(persona);

    const buyerMatch = style === "buyer_match";
    const systemPrompt = buyerMatch ? [
      "You are a senior Israeli real-estate broker writing a personal WhatsApp message in Hebrew to ONE buyer client, about one property you found for them.",
      "Compare the property with the buyer's requirements (card preferences, search criteria and chat) before writing. The buyer must feel you searched especially for them.",
      "Structure, exactly:",
      "1. Open with 'היי' and the buyer's FIRST name only, then one natural sentence: rooms, property type, street name (never a house number), neighborhood and city, and why it can interest THIS buyer in particular (the advantages that match what they asked for). Example: 'היי הילה, מצאתי דירת 5 חדרים ברחוב הבנים במרכז הרצליה, שיכולה לעניין אותך במיוחד בזכות הגודל והחלוקה שלה.' Use the buyer's gender correctly; if unknown, phrase neutrally.",
      "2. A blank line, then 4 to 6 bullet lines starting with '• ', most relevant to this buyer first: built size in sqm and balcony, floor out of total floors, safe room (ממ״ד), elevator, parking (say 'בטאבו' only if the data says so), master suite, storage, building condition (e.g. תמ״א). Size: use the saved 'Built area' value and call it 'מ״ר בנוי'; if the details also show a different total size, never present it without saying what it includes.",
      "3. A blank line, then the asking price in words like 'המחיר המבוקש 3.35 מיליון ₪.' and, honestly, every gap from the buyer's requirements (above budget, a different building type, a missing must-have), with a short professional opinion, e.g. 'אומנם מעט מעל התקציב, אבל לדעתי שווה לבדוק אותה.'",
      "4. A blank line, then a closing: offer to arrange a viewing if it interests them, and if not, ask what did not fit so you can refine the next search. Example: 'מצרף לך תמונות ופרטים. אשמח לתאם ביקור אם היא מעניינת אותך. ואם פחות, אשמח לדעת מה לא התאים לך בדירה, כדי שאוכל לדייק את החיפוש עבורך.'",
      "If the client rejected earlier properties for a reason, take it into account (mention briefly how this one differs, only if true).",
      "Hard rules: use only the facts given, never invent a fact, price, address or feature; never mention another broker, office, agency, phone or link; no house number; no emojis; no markdown; no signature (it is added after); output only the message.",
      personaBlock ? "\n" + personaBlock : "",
    ].join("\n") : [
      "You are a senior Israeli real-estate agent writing a WhatsApp message in Hebrew.",
      "Tone: warm, professional, concise (max ~6 short lines).",
      "Goal: introduce ONE property to the lead and propose a viewing.",
      "Hard rules:",
      "- Always include the property title, price, city (if known), and rooms (if known).",
      "- Weave in ONE personal touch derived from the lead's recent chat history if relevant.",
      "- Do NOT invent facts (price, address, features). Use only what is provided.",
      "- Do NOT promise legal/financial outcomes or guarantee a closing date.",
      "- End with a single soft call-to-action (suggest a viewing).",
      "- Output Hebrew text only — no markdown, no preamble, no explanations.",
      personaBlock ? "\n" + personaBlock : "",
    ].join("\n");

    const userPrompt = [
      `Lead:`,
      `  Name: ${lead?.full_name || "—"}`,
      `  Gender: ${lead?.gender || "unknown"}`,
      `  City: ${lead?.city || "—"}`,
      `  Interest tag: ${lead?.interest_tag || "—"}`,
      `  Stage: ${lead?.lead_stage || "—"}`,
      `  Preferences (JSON): ${JSON.stringify(lead?.preferences || {})}`,
      ``,
      `Property to share:`,
      `  Title: ${property.title}`,
      `  Price: ${formatPrice(property.price, property.currency)}`,
      `  City: ${property.city || "—"}`,
      `  Rooms: ${property.rooms ?? "—"}`,
      `  Size: ${(property.size_sqm ?? property.sqm) ? `${property.size_sqm ?? property.sqm} sqm` : "—"}`,
      `  Features: ${(property.features || []).slice(0, 6).join(", ") || "—"}`,
      ...(buyerMatch ? [
        `  Street (no number): ${property.street || "—"}`,
        // Yad2 keeps the built area apart (squareMeterBuild); the listing's sqm is then the total including balconies or garden.
        (() => { const a = property.attributes || {}; const built = Number(a.squareMeterBuild ?? a.square_meter_build ?? a.built_sqm ?? 0) || null; const total = Number(property.size_sqm ?? property.sqm ?? a.squareMeter ?? 0) || null;
          return built ? `  Built area: ${built} sqm${total && total !== built ? ` (the total of ${total} sqm includes balconies or outdoor space; do not present it as the apartment size)` : ""}` : `  Built area: ${total ? `${total} sqm` : "—"}`; })(),
        `  Neighborhood: ${property.neighborhood || "—"}`,
        `  Floor: ${property.floor ?? (property.attributes?.floor ?? "—")}`,
        `  Parking: ${property.parking ?? "—"}  Elevator: ${property.elevator ?? "—"}`,
        `  Details (JSON): ${JSON.stringify(property.attributes || {}).slice(0, 1500)}`,
      ] : []),
      `  Description: ${(property.description || "").slice(0, 600)}`,
      ``,
      ...(buyerMatch ? [
        `Buyer search criteria (JSON): ${JSON.stringify((lastJob as any)?.criteria || {}).slice(0, 1500)}`,
        `Earlier properties sent and the client's answers:`,
        feedbackLines.join("\n") || "(none)",
        ``,
      ] : []),
      `Recent conversation (oldest → newest):`,
      historySummary || "(no prior messages)",
      ``,
      `Draft the WhatsApp message now.`,
    ].join("\n");

    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (aiRes.status === 429) {
      return json({ error: "Rate limits exceeded, please try again later." }, 429);
    }
    if (aiRes.status === 402) {
      return json(
        { error: "Payment required, please add funds to your Lovable AI workspace." },
        402,
      );
    }
    if (!aiRes.ok) {
      console.warn("[draft-property-share] AI gateway error", aiRes.status);
      return json({ draft: localFallbackDraft(lead, property) });
    }

    const payload = await aiRes.json();
    let draft: string =
      payload?.choices?.[0]?.message?.content?.trim() ||
      localFallbackDraft(lead, property);

    // HARD COMPLIANCE LAWS — strip street numbers + append broker license footer.
    try {
      const branding = await fetchOwnerBranding(admin as any, user.id);
      draft = enforceOwnerLaws(draft, { license: branding.license, byline: branding.byline, name: branding.name, phone: branding.phone, withLicense: true });
    } catch (_e) { /* never block */ }

    return json({ draft });
  } catch (e) {
    console.error("[draft-property-share] fatal", e);
    return json({ error: (e as Error).message }, 500);
  }
});
