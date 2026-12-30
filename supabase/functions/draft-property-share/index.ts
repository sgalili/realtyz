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
reportDeployed("draft-property-share", "2026-12-30a");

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
        .select("property_title, asking_price, city, neighborhood, rooms, sqm, floor, parking, elevator, features, attributes, additional_details, long_description, description")
        .eq("id", listing_id).maybeSingle();
      if (row) property = { ...property, title: row.property_title || property.title, price: row.asking_price ?? property.price, city: row.city || property.city,
        neighborhood: row.neighborhood || property.neighborhood, rooms: row.rooms ?? property.rooms, sqm: row.sqm ?? property.sqm, floor: row.floor, parking: row.parking, elevator: row.elevator,
        attributes: { ...(property.attributes ?? {}), ...((row.attributes as object) ?? {}), ...((row.additional_details as object) ?? {}), ...(((row.features as any)?.extras as object) ?? {}) },
        description: row.long_description || row.description || property.description };
    }

    // Load the lead + recent history for personalization
    const { data: lead } = await admin
      .from("leads")
      .select("id, full_name, city, interest_tag, preferences, lead_stage, loyalty_tier")
      .eq("id", lead_id)
      .maybeSingle();

    const { data: recentMsgs } = await admin
      .from("messages")
      .select("content, direction, created_at")
      .eq("lead_id", lead_id)
      .order("created_at", { ascending: false })
      .limit(8);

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
      "The buyer must feel you searched especially for them, not that they got an automatic message.",
      "Structure, exactly:",
      "1. One opening line by first name that ties the property to what this buyer is looking for (from their preferences and recent chat), e.g. 'היי הילה, מצאתי דירה במרכז הרצליה שנראית לי מתאימה למה שאת מחפשת.' Address the buyer in the right gender when the name makes it clear; otherwise use plural or neutral wording.",
      "2. A blank line, then 4 to 7 bullet lines starting with '• ': rooms and size, floor out of total floors, balcony, safe room (ממ״ד), elevator, parking, storage, building type or condition and other real advantages, then 'מחיר מבוקש: X ₪' as the last bullet. Only details present in the data; put first what matters most to this buyer.",
      "3. A blank line, then one or two sentences of honest professional opinion on why it is worth seeing for this buyer (address a drawback honestly if the data shows one), ending with a question proposing a viewing, e.g. 'מה דעתך שנקבע ביקור?'.",
      "Hard rules: never invent a fact, price, address or feature; never mention another broker, office, agency, phone or link; no street number; no emojis; no markdown; no signature (it is added after); output only the message.",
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
        `  Neighborhood: ${property.neighborhood || "—"}`,
        `  Floor: ${property.floor ?? (property.attributes?.floor ?? "—")}`,
        `  Parking: ${property.parking ?? "—"}  Elevator: ${property.elevator ?? "—"}`,
        `  Details (JSON): ${JSON.stringify(property.attributes || {}).slice(0, 1500)}`,
      ] : []),
      `  Description: ${(property.description || "").slice(0, 600)}`,
      ``,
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
