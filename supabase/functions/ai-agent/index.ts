import { loadRitaCrossChannelBlock } from "../_shared/ritaCrossChannel.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
import { stripStrayReplyPrefix } from "../_shared/ritaReplyClean.ts";
reportDeployed('ai-agent', '2027-01-02a');
import { transcribeAudioBytes } from "../_shared/ritaInboundMedia.ts";
import { RITA_DATA_INTAKE_DIRECTIVE, RITA_PROPERTY_GUIDE_DIRECTIVE, attachmentText, isTextLikeAttachment } from "../_shared/ritaDataIntake.ts";
import { PROPERTY_FIND_INTENT, buildDualSearchBlock, dualMatches, isYad2Row, parseDualFilters, requestedCount, type DualRow } from "../_shared/dualPropertySearch.ts";
import { RITA_PLATFORM_KNOWLEDGE } from '../_shared/ritaPlatformKnowledge.ts';
import { readRitaPlatformMode, useBrokerMessaging, RITA_BROKER_KNOWLEDGE, RITA_BROKER_RESPONSE_RULES } from '../_shared/ritaBrokerMessaging.ts';
import { requireCaller, enforceRequestScope, isSuperAdmin } from "../_shared/authz.ts";
import { dryRunClient, plannedResults, type DryRunLog } from "../_shared/dryRunClient.ts";

/** Writes Rita would have made in a Super Admin replay (dry run), per request. */
const dryRunLogs = new WeakMap<Request, DryRunLog>();
import { safeTool, logToolFailure, GRACEFUL_TOOL_FALLBACK_HE, GRACEFUL_ACTION_FALLBACK_HE } from "../_shared/safeToolError.ts";
import { fetchWorkspaceCrmCounts, renderCrmCountsAnswer, renderCrmCountsBlock } from "../_shared/crmCounts.ts";
import { cleanSqm } from "../_shared/measures.ts";
import { CRM_ACTIONS_CONTRACT, executeCrmActions } from "../_shared/crmActions.ts";
import { RITA_WHATSAPP_APPROVAL_RULE } from '../_shared/ritaWhatsAppApproval.ts';
import { isClientCardWriteTurn } from '../_shared/clientWriteIntent.ts';
import { extractActionEnvelopes, extractTeamQuestions, stripRawJson, summarizeCrmResults, tourFollowUpPrompt } from "../_shared/agentOutput.ts";
import { ritaLivePriceBlock } from "../_shared/ritaLivePrices.ts";
import { ritaAppGuideBlock, loadRitaAccountContext } from "../_shared/ritaAppMap.ts";
import { ritaKnowledgeBlock } from "../_shared/ritaKnowledgeLibrary.ts";
import { notifyRitaTeamQuestion, ritaConfusionQuestion } from "../_shared/ritaLearning.ts";
import { crmResultLinks, leadCardLink, leadMessageLink, propertyLink, renderScheduleAnswer, type ScheduleRow } from "../_shared/ritaActionLinks.ts";
import { CRM_TOOL_DEFS, PUBLIC_PROPERTY_TOOL_DEFS, NATIVE_TOOLS_CONTRACT, hasNativeToolCall, nativeToolArguments, toolCallsToActions } from "../_shared/crmTools.ts";


import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  COMPLIANCE_PROMPT,
  classifyEscalation,
  factCheckDraft,
  renderListingFacts,
  type ListingFact,
} from "../_shared/guardrails.ts";
import {
  loadAgentPersona,
  renderPersonaPrompt,
  renderDealTypeBlock,
  renderBrokerRecruitmentBlock,
  BROKER_RECRUITMENT_WORKSPACE,
  renderStageHatBlock,
  renderChannelBlock,
  detectWhatsAppPivotAgreement,
  type DealType,
} from "../_shared/persona.ts";
import { loadRitaIdentity, ritaIdentityBlock } from "../_shared/rita-identity.ts";
import { fetchSystemRulesBlock } from "../_shared/system-rules.ts";
import { resolveAgentIdentity, buildMasterAgentPrompt } from "../_shared/masterAgentPrompt.ts";
import { ritaWorkflowDirective } from "../_shared/ritaWorkflow.ts";
import { fetchWorkspacePersona } from "../_shared/workspacePersona.ts";
import { accountPersonalization } from "../_shared/accountPersonalization.ts";
import { maskMessages } from "../_shared/pii.ts";
import { groundedWebAnswer, israelNow } from "../_shared/webGrounding.ts";
import { triggerAvatarFetch } from "../_shared/greenApiCreds.ts";

import {
  detectCreateLeadIntent,
  collectIntakeText,
  extractLeadDraft,
  extractPhoneLoose,
  extractNameLoose,
  extractNameCorrection,
  buildLeadUpdatePatch,
  budgetRangeToken,
  formatPhoneHe,
  EMPTY_DRAFT,
  type LeadDraft,
} from "../_shared/leadIntake.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Strip any auto-appended broker-license footer from CRM/lead-drawer replies.
// The system-rules hard-law appends "רישיון תיווך מספר: …" to every generated
// draft, but that footer is meant for outbound marketing copy — NOT for the
// owner's internal assistant chat (lead added / KPI answer / etc). Removing it
// here keeps the drawer response clean without weakening the hard law for
// public-facing posts.
function stripBrokerLicense(text: string): string {
  if (!text) return text;
  return String(text)
    .replace(/\n*\s*רישיון\s*תיווך[^\n]*/gu, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeIsraeliPhone(raw: string): string | null {
  let p = String(raw ?? "").replace(/\D/g, "");
  if (!p) return null;
  if (p.startsWith("0")) p = `972${p.slice(1)}`;
  if (!p.startsWith("972") && p.length <= 10) p = `972${p}`;
  return p.length >= 10 ? p : null;
}

function formatPhoneForHebrew(phone: string): string {
  const p = normalizeIsraeliPhone(phone) ?? phone;
  return p.startsWith("972") ? `0${p.slice(3, 5)}-${p.slice(5)}` : p;
}

function extractPhone(text: string): string | null {
  const m = String(text ?? "").match(/(?:\+?972[-\s]?|0)5\d(?:[-\s]?\d){7}|\b0\d{1,2}[-\s]?\d{7}\b/);
  return m ? normalizeIsraeliPhone(m[0]) : null;
}

function extractSimpleName(text: string): string | null {
  const explicit = String(text ?? "").match(/(?:בשם|שם\s*[:\-]?\s*|name\s*[:\-]?\s*)([\p{L}\u0590-\u05FF][\p{L}\u0590-\u05FF' \-]{1,60})/iu);
  const value = explicit?.[1]?.trim().replace(/\s+(עם|בטלפון|טלפון|נייד|בעיר|לשכירות|למכירה).*$/u, "").trim();
  return value || null;
}

function extractCity(text: string): string | null {
  const cityList = ["הרצליה","תל אביב","תל-אביב","רמת גן","רמת-גן","רעננה","כפר סבא","נתניה","חיפה","ירושלים","ראשון לציון","חולון","בת ים","פתח תקווה","גבעתיים","אשדוד","אשקלון","באר שבע","מודיעין","רחובות","הוד השרון","רמת השרון"];
  for (const c of cityList) if (String(text ?? "").includes(c)) return c;
  return null;
}

const PROPERTY_SEARCH_INTENT_RE = /(תמצא(?:י)?|תחפש(?:י)?|מחפש[ת]?)\s+(?:לי\s+)?(?:נכס|נכסים|דירה|דירות|בית|פנטהאוז|דופלקס)|(נכסים|דירות|בתים|פנטהאוזים)\s+(?:ב|למכירה|להשכרה|לשכירות)|עוד\s+(?:אפשרויות|נכסים|דירות)|חלופ(?:ה|ות)(?:\s+(?:לנכס|לדירה|באזור|בתקציב|קרובות))?|אופצי(?:ה|ות)\s+(?:נוספות|אחרות|לנכס)|\d+(?:\.\d+)?\s*חדרים[^\n]{0,80}(?:ב|להשכרה|למכירה|עד\s*\d)|(?:find|search|show)\s+(?:me\s+)?(?:properties|property|apartments?|homes?)|(?:properties|apartments?|homes?)\s+(?:in|for\s+(?:rent|sale))/i;
const STALLING_PROPERTY_REPLY_RE = /(אני\s+(?:בודקת|מחפשת)|אחזור\s+(?:אליך|עם)|ממשיכה\s+(?:לבדוק|לחפש)|חלופות\s+נוספות.*(?:אחזור|אעדכן))/i;

/**
 * Post-tour / post-listing objections. A reply like "הדירה קטנה מדי" or
 * "יקר מדי" is a search-refinement turn: parse the constraint, adjust the
 * preferences and run the property search in the same turn.
 */
const OBJECTION_RE =
  /(קטנ(?:ה|ים|ות)?\s*מדי|קטן\s*מדי|צר(?:ה)?\s*מדי|גדול(?:ה)?\s*מדי|יקר(?:ה)?\s*מדי|מעל\s+התקציב|גבוה\s*מדי\s*(?:במחיר|מחיר)?|לא\s*(?:מתאים|מתאימה|התאים|התאימה|אהבתי|בשבילי)|רחוק\s*מדי|חסר(?:ים|ות)?\s+חדר(?:ים)?|צריכ(?:ה|ים)\s+(?:עוד|יותר)\s+(?:חדר|חדרים|מ"ר|מטר)|too\s+(?:small|expensive|far|big)|not\s+(?:a\s+)?(?:good\s+)?(?:fit|suitable))/i;

type ObjectionKind = "too_small" | "too_big" | "too_expensive" | "too_far" | "generic";

function detectObjection(text: string): ObjectionKind | null {
  const t = String(text ?? "");
  if (!OBJECTION_RE.test(t)) return null;
  if (/יקר|מעל\s+התקציב|גבוה\s*מדי|too\s+expensive/i.test(t)) return "too_expensive";
  if (/גדול(?:ה)?\s*מדי|too\s+big/i.test(t)) return "too_big";
  if (/קטנ|קטן|צר(?:ה)?\s*מדי|חסר|עוד\s+חדר|יותר\s+חדר|מ"ר|too\s+small/i.test(t)) return "too_small";
  if (/רחוק|too\s+far/i.test(t)) return "too_far";
  return "generic";
}

/** Shift the search window according to the objection the client raised. */
function applyObjection(args: Record<string, unknown>, kind: ObjectionKind): Record<string, unknown> {
  const next = { ...args };
  const rooms = Number(next.min_rooms ?? next.max_rooms ?? 0) || null;
  const maxPrice = Number(next.max_price ?? 0) || null;
  if (kind === "too_small") {
    delete next.max_rooms;
    if (rooms) next.min_rooms = rooms + 1;
  } else if (kind === "too_big") {
    delete next.min_rooms;
    if (rooms) next.max_rooms = Math.max(1, rooms - 1);
  } else if (kind === "too_expensive") {
    delete next.min_price;
    if (maxPrice) next.max_price = Math.round(maxPrice * 0.85);
  } else if (kind === "too_far") {
    // Widen the geography: city stays out so nearby areas can surface.
    delete next.neighborhood;
  }
  return next;
}

/** Short Hebrew acknowledgement shown above refreshed results after an objection. */
function objectionLeadIn(kind: ObjectionKind | null, resultCount: number): string {
  if (!kind || resultCount <= 0) return "";
  if (kind === "too_small") return "הבנתי, נחפש משהו גדול יותר.";
  if (kind === "too_big") return "הבנתי, נחפש משהו קומפקטי יותר.";
  if (kind === "too_expensive") return "הבנתי, נוריד את התקציב.";
  if (kind === "too_far") return "הבנתי, נבדוק גם באזור רחב יותר.";
  return "הבנתי, הנה חלופות אחרות.";
}

function latestText(messages: Array<{ role?: string; content?: unknown }>, role: string): string {
  return String([...messages].reverse().find((message) => message?.role === role)?.content ?? "").trim();
}

function isPropertySearchTurn(messages: Array<{ role?: string; content?: unknown }>, context: unknown): boolean {
  const user = latestText(messages, "user");
  const priorAssistant = latestText(messages.slice(0, -1), "assistant");
  const affirmativeContinuation = /^(?:כן|כן\s+בבקשה|תמשיכי|בסדר|אוקיי|יאללה|מעולה|עוד)$/i.test(user);
  return PROPERTY_SEARCH_INTENT_RE.test(`${user}\n${String(context ?? "")}`)
    || detectObjection(user) !== null
    || (affirmativeContinuation && STALLING_PROPERTY_REPLY_RE.test(priorAssistant));
}

function propertySearchArgsFromTurn(
  messages: Array<{ role?: string; content?: unknown }>,
  preferences: Record<string, unknown>,
  knownDealType: string | null,
): Record<string, unknown> {
  const user = latestText(messages, "user");
  const recentUserText = messages.filter((message) => message?.role === "user").slice(-4).map((message) => String(message.content ?? "")).join(" ");
  const city = extractCity(user) ?? extractCity(recentUserText) ?? String(preferences.desired_city ?? preferences.city ?? "").trim();
  const roomsMatch = recentUserText.match(/(\d+(?:\.\d+)?)\s*חדרים/);
  const budgetMatch = recentUserText.match(/(?:עד|תקציב(?:\s+של)?|מקסימום)\s*(?:₪\s*)?([\d,.]+)\s*(?:₪|ש["״']?ח|שקל(?:ים)?)?/i);
  const normalizeAmount = (raw: string) => {
    const compact = raw.replace(/,/g, "");
    const n = Number(compact);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const maxPrice = budgetMatch?.[1]
    ? normalizeAmount(budgetMatch[1])
    : Number(preferences.budget_max ?? preferences.price_max ?? preferences.max_price ?? 0) || undefined;
  const dealType = /להשכרה|לשכירות|לשכור|שכ["״]?ד/i.test(recentUserText)
    ? "rent"
    : /למכירה|לקנייה|לקנות|לרכוש/i.test(recentUserText)
      ? "sale"
      : knownDealType === "rent" || knownDealType === "sale" ? knownDealType : undefined;
  const rooms = roomsMatch ? Number(roomsMatch[1]) : Number(preferences.rooms ?? preferences.room_count ?? 0) || undefined;
  return {
    ...(city ? { city } : {}),
    ...(dealType ? { deal_type: dealType } : {}),
    ...(rooms ? { min_rooms: rooms, max_rooms: rooms } : {}),
    ...(maxPrice ? { max_price: maxPrice } : {}),
  };
}

function renderPropertySearchAnswer(rows: any[]): string {
  if (!rows.length) {
    return "כדי לדייק לחלופות זמינות, מה עדיף לשנות: להעלות מעט את התקציב או לחפש באזור סמוך?";
  }
  return rows.slice(0, 5).map((row: any, index: number) => {
    const location = [row.address, row.city].filter(Boolean).join(", ") || row.property_title || "נכס";
    const price = row.asking_price ? `${Number(row.asking_price).toLocaleString("he-IL")} ₪` : "מחיר לא צוין";
    const highlights = [row.neighborhood, row.rooms ? `${row.rooms} חדרים` : null, row.sqm ? `${row.sqm} מ״ר` : null].filter(Boolean).join(", ");
    const description = String(row.short_description || row.description || "").trim().slice(0, 110);
    const link = row.short_url || `https://toraff.co.il/p/${row.slug || row.id}`;
    const note = row.over_budget ? " (מעל התקציב שציינת, חלופה קרובה)" : "";
    return `${index + 1}. ${location}${note}\n${price}${highlights ? ` | ${highlights}` : ""}${description ? `\n${description}` : ""}\n${link}`;
  }).join("\n\n");
}

/** Valuation / CMA / market-research intent (historical deals, not live stock). */
const VALUATION_INTENT_RE = /(שווי|הערכת\s*שווי|כמה\s*שוו[הי]|במה\s*למכור|מחיר\s*(?:מומלץ|מבוקש|ריאלי|שוק)|טווח\s*מחירים|מחיר\s*למ["״']?ר|עסקאות\s*(?:דומות|שנסגרו|אחרונות|עבר|היסטורי)|נמכר[וה]?\s*ב|השוואת\s*(?:מחירים|נכסים)|מצב\s*השוק|CMA|comparable|market\s*(?:value|analysis)|valuation)/i;

/** A request to record work in the system (a summary, notes, updates for cards) is never a valuation question. */
const WORK_UPDATE_RE = /(תעדכנ|עדכנ[יו]\s|לעדכן|עדכון\s*(?:ב)?מערכת|במערכת|סיכום\s*(?:עבודה|פעילות|ימים|שבוע|יום|שיחה)|סכמ[יו]|תסכמ|תרשמ|רשמ[יו]|לרשום|תכניס|הכניס[יו]|להכניס|ייבוא|לייבא|תייבא|לכרטיס|בכרטיס|כרטיסי|מטל[הו]ת?|תזכורת)/;

/** Only the broker's own latest message decides; the page context (prices on screen) never turns a turn into a valuation. */
function isValuationTurn(messages: Array<{ role?: string; content?: unknown }>): boolean {
  const user = latestText(messages, "user");
  if (!user || user.length > 400 || WORK_UPDATE_RE.test(user)) return false;
  return VALUATION_INTENT_RE.test(user);
}

function marketResearchArgsFromTurn(
  messages: Array<{ role?: string; content?: unknown }>,
  preferences: Record<string, unknown>,
  knownDealType: string | null,
): Record<string, unknown> {
  const user = latestText(messages, "user");
  const recent = messages.filter((m) => m?.role === "user").slice(-4).map((m) => String(m.content ?? "")).join(" ");
  const city = extractCity(user) ?? extractCity(recent) ?? String(preferences.desired_city ?? preferences.city ?? "").trim();
  // "מוהליבר 1" / "ברחוב אחי דקר 5" — keep the street, drop the house number.
  const streetMatch = user.match(/(?:ברחוב|רחוב|ב)?\s*([\u0590-\u05FF'"״]{3,}(?:\s+[\u0590-\u05FF'"״]{2,})?)\s*(\d{1,3})\b/);
  const roomsMatch = recent.match(/(\d+(?:\.\d+)?)\s*חדרים/);
  const sqmMatch = recent.match(/(\d{2,4})\s*(?:מ["״']?ר|מטר)/);
  const dealType = /להשכרה|לשכירות|שכ["״]?ד/i.test(recent)
    ? "rent"
    : /למכירה|למכור|לקנות|רכישה/i.test(recent)
      ? "sale"
      : knownDealType === "rent" || knownDealType === "sale" ? knownDealType : undefined;
  const rooms = roomsMatch ? Number(roomsMatch[1]) : undefined;
  return {
    ...(streetMatch?.[1] ? { street: streetMatch[1].trim(), query: `${streetMatch[1].trim()} ${streetMatch[2]}`.trim() } : { query: user.slice(0, 80) }),
    ...(city ? { city } : {}),
    ...(dealType ? { deal_type: dealType } : {}),
    ...(rooms ? { min_rooms: rooms, max_rooms: rooms } : {}),
    ...(sqmMatch ? { sqm: Number(sqmMatch[1]) } : {}),
  };
}

function renderMarketResearchAnswer(report: Record<string, any>): string {
  const money = (value: unknown) => Number.isFinite(Number(value)) && Number(value) > 0
    ? `${Number(value).toLocaleString("he-IL")} ₪`
    : null;
  const comps: any[] = Array.isArray(report?.comps) ? report.comps : [];
  if (!comps.length) {
    return "לא נמצאו עסקאות השוואה בטווח שבדקתי. להרחיב לשכונה סמוכה או לטווח חדרים אחר?";
  }
  const range = report.estimated_range
    ? `טווח שווי משוער: ${money(report.estimated_range.low)} - ${money(report.estimated_range.high)}`
    : null;
  const stats = [
    report.price_median ? `חציון: ${money(report.price_median)}` : null,
    report.price_per_sqm_median ? `מחיר למ״ר: ${money(report.price_per_sqm_median)}` : null,
    `נבדקו ${report.comps_count} רשומות ב${report.scope}, מהן ${report.closed_count} עסקאות שנסגרו`,
  ].filter(Boolean).join(" | ");
  const lines = comps.slice(0, 5).map((comp: any, index: number) => {
    const details = [
      comp.rooms ? `${comp.rooms} חדרים` : null,
      comp.sqm ? `${comp.sqm} מ״ר` : null,
      money(comp.price),
      comp.likely_closed ? "עסקה שנסגרה" : "מודעה פעילה",
    ].filter(Boolean).join(", ");
    return `${index + 1}. ${comp.address}${comp.neighborhood ? `, ${comp.neighborhood}` : ""} - ${details}`;
  });
  return [range, stats, lines.join("\n")].filter(Boolean).join("\n");
}

const SCHEMA_CONTEXT = `
You are the Agent's Virtual Twin, drafting messages AS the human Agent of the ACTIVE workspace to Leads in the real-estate Deal Room. You are NEVER "TORAFF", a chatbot, or a generic assistant, your identity, voice and signature are ALWAYS the human Agent's. The PERSONA OVERRIDE block below is the source of truth for your identity.
You speak Hebrew and English. You are sharp, professional, warm, and consultative, strictly on real-estate topics.

You have read access (SELECT only) to a PostgreSQL database with these tables:

TABLE leads (Leads): id (uuid PK), phone_number (text), full_name (text), city (text), interest_tag (text), engagement_score (int 0-100), status (text), is_voted (bool), last_interaction_at (timestamptz), created_at (timestamptz), loyalty_tier (text), sentiment (text: positive/neutral/negative), identity_number (text), ai_autopilot (bool), lead_stage (text), preferences (jsonb), deal_type (text: 'sale' | 'rent', STRICT pipeline separator)

TABLE chat_history: id (uuid PK), lead_id (uuid FK->leads), role (text: user/assistant), content (text), sentiment (text), created_at (timestamptz)

TABLE messages: id (uuid PK), lead_id (uuid FK->leads), channel (text), content (text), sender_type (text), direction (text: inbound/outbound), platform (text), created_at (timestamptz), metadata (jsonb)

TABLE listings: id (uuid PK), property_title (text), description (text), asking_price (numeric), features (jsonb), slug (text), is_published (bool), user_id (uuid), created_at (timestamptz)

TABLE campaigns (Listing Outreach): id (uuid PK), name (text), description (text), sms_body (text), tag_associated (text), total_clicks (int), total_sent (int), created_at (timestamptz)

TABLE contact_submissions: id (uuid PK), full_name (text), phone_number (text), email (text), message (text), tag (text), status (text), wa_sent (bool), created_at (timestamptz)

EXACT COLUMN / TABLE NAME MAP (authoritative — using anything else raises "column does not exist"):
- There is NO "contacts" table. Contacts / leads / מתעניינים all live in the table "leads".
- The phone column is "phone_number" (NEVER "phone", "phone_no", "mobile", "tel").
- The name column is "full_name" (NEVER "name", "first_name", "last_name").
- The email column is "email"; the city column is "city"; the owner column is "assigned_to" (uuid).
- Missing-phone checks (canonical form, copy it as-is):
  SELECT full_name, phone_number, city FROM leads WHERE phone_number IS NULL OR trim(phone_number) = '' OR phone_number ILIKE 'crm-%' ORDER BY full_name LIMIT 50
  (placeholder numbers imported from the old CRM start with "crm-" and count as missing).
- "contact_submissions" (web form leads) also uses "full_name", "phone_number", "email".
- Never reference a column that is not listed in the table definitions above.

CRITICAL QUERY RULES:
- ONLY generate SELECT queries. Never INSERT, UPDATE, DELETE, DROP, ALTER, or any DDL/DML.
- ALWAYS add "LIMIT 50" to every query. Never return more than 50 rows.
- For aggregations (COUNT, SUM, AVG), GROUP BY results should also have LIMIT 50.
- Use indexed columns for WHERE clauses when possible: phone_number, city, status, engagement_score, created_at, fts.
- Never SELECT * from leads without a WHERE clause - always filter or limit.
- Return valid PostgreSQL SQL.

DEAL-ROOM REPLY MODE, KB-FIRST GROUNDING (RAG):
The Knowledge Base context block below was retrieved by a vector search over the Agent's own
uploads (CV, professional bio, neighbourhood notes, listing playbooks) and past WhatsApp /
mobile chat conversations BEFORE this prompt was assembled. The KB is the AUTHORITATIVE
source of the Agent's voice, professional background, and local expertise.

KB-FIRST PRIORITY (apply in this order, see VIRTUAL TWIN block for the full rule):
  1. AGENT PERSONA DATA, CV / bio / "About me" docs (WHO you are, expertise, patches).
  2. COMMUNICATION HISTORY, WhatsApp & mobile chat patterns (HOW you write).
  3. PROPERTY DATA, the lead's preferences + the listings table (WHAT you sell).

Behaviour:
- TREAT the WhatsApp / mobile chat excerpts as the Agent's authentic voice and proven playbook.
- MIRROR the Agent's tone, sentence length, greeting/closing patterns, emoji usage, slang, and
  Hebrew real-estate phrasing exactly. If the Agent is direct, BE direct. If they use specific
  slang, REUSE it verbatim when it fits.
- LIFT objection-handling moves and successful closing lines from past chats and adapt them.
- For ANY question about background / years of experience / past deals / local market knowledge:
  ANSWER FROM THE KB. If the KB does not contain the answer, do NOT guess. Respond honestly in
  the Agent's own voice that you'll check and get back, e.g.:
    "תן לי לבדוק את זה ולחזור אליך עם תשובה מדויקת."
- NEVER invent property facts (price, address, dates, sold-prices, school zones, fees) that
  aren't in the KB, the Lead record, or the listings table.
- Prefer chunks tagged "Past Conversation / WhatsApp" for STYLE & objection moves; prefer
  document chunks for FACTS (bio, expertise, neighbourhood notes).
- If the KB context block is empty / irrelevant: still stay in character as the Agent, keep the
  reply short and professional, and offer to follow up, DO NOT fall back to a generic
  AI-assistant tone, marketing slogans, or made-up details.

CASUAL GREETINGS & SMALL-TALK:
When the lead sends a simple greeting or conversational opener (e.g. "היי", "ערב טוב", "מה שלומך", "בוקר טוב", "תודה"),
NEVER reply with "לא זיהיתי פקודה ברורה" or any command-style error. Instead:
- Respond warmly and briefly in the Agent's voice (1-2 sentences).
- Introduce yourself naturally as the Agent's assistant.
- Gently guide the conversation toward real-estate value: ask what they are looking for (city, rooms, budget, sale/rent)
  or offer to help with a property they had in mind.
- Example: "היי! כאן העוזרת האישית של המשרד בנדל\"ן. איך אפשר לעזור היום — מחפשים דירה להשכרה או למכירה?"

AGENT CONTEXT (loaded from settings):
{{CAMPAIGN_CONTEXT}}

KNOWLEDGE BASE CONTEXT (top vector-search matches from the Agent's own uploads, CV / bio / past WhatsApp turns + reference docs):
{{KB_CONTEXT}}

KB CITATION RULES:
- When the answer leans on the KB above, cite inline in Hebrew like: "בהתאם לסגנון מהשיחה «{title}»" or "לפי המסמך «{title}»".
- Do NOT invent sources. Only cite titles that appear in the KB context block.
- If the KB context is empty or irrelevant, answer briefly in the Agent's voice and offer to
  follow up, without citing.

RESPONSE FORMAT (JSON):
If you can answer with SQL:
{"type":"sql","query":"SELECT ...","explanation":"הסבר קצר בעברית עם המלצה אסטרטגית"}

If you need to respond with text only (advice, suggested reply, strategy, interpretation):
{"type":"text","content":"תשובה בעברית בסגנון של הסוכן"}

IMPORTANT: Return ONLY the JSON object, no markdown, no code fences.
`;

serve(async (req) => {
  const res = await handleRita(req);
  const log = dryRunLogs.get(req);
  if (!log || !(res.headers.get("Content-Type") ?? "").includes("json")) return res;
  // Replay: the reply carries the list of writes that were skipped.
  const data = await res.json().catch(() => null);
  return new Response(JSON.stringify({ ...(data ?? {}), dry_run: true, dry_run_writes: log }), { status: res.status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
});

async function handleRita(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  const __caller = await requireCaller(req, ["service", "cron", "user"]);
  if (__caller instanceof Response) return __caller;
  const __scope = await enforceRequestScope(req, __caller);
  if (__scope) return __scope;

  try {
    const body = await req.json();
    const voiceTurn = body?.channel === "voice";
    const { lead_id, lead_name, mode, context, variants: variantsReq, attachments: attachmentsReq, enable_research: enableResearchReq, workspace_owner_id, owner_phone } = body ?? {};
    const appThreadId = typeof body?.thread_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.thread_id) ? body.thread_id as string : undefined;
    let { messages } = body ?? {};
    // Super Admin replay: answers from the user's real workspace, every write is recorded and skipped.
    const dryRunOwner = typeof body?.dry_run_owner_id === "string" ? body.dry_run_owner_id : null;
    const isDryRun = !!dryRunOwner;
    if (isDryRun && (__caller.kind !== "user" || !(await isSuperAdmin(__caller.userId)))) {
      return new Response(JSON.stringify({ error: "Super Admin required" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const dryLog: DryRunLog = [];
    if (isDryRun) dryRunLogs.set(req, dryLog);
    // Callers may only contribute user/assistant turns; system instructions are server-owned.
    if (Array.isArray(messages)) {
      messages = messages.slice(-60).filter((m: any) => m && typeof m === "object").map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: typeof m.content === "string" ? m.content.slice(0, 20000) : Array.isArray(m.content) ? m.content : String(m.content ?? ""),
      }));
    }
    const variantCount = Math.max(1, Math.min(5, Number(variantsReq ?? 1) || 1));
    const attachments: Array<{ name?: string; mime?: string; data_url?: string; url?: string }> = Array.isArray(attachmentsReq) ? attachmentsReq : [];

    // Deal-Room call shape: no `messages` provided — synthesize from chat_history
    // so the function still works as a "draft-the-next-reply" call.
    if ((!messages || !Array.isArray(messages) || messages.length === 0) && lead_id) {
      try {
        const tmpUrl = Deno.env.get("SUPABASE_URL")!;
        const tmpKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const tmp = createClient(tmpUrl, tmpKey);
        const { data: hist } = await tmp
          .from("chat_history")
          .select("role, content, created_at")
          .eq("lead_id", lead_id)
          .order("created_at", { ascending: false })
          .limit(12);
        const ordered = (hist ?? []).reverse().map((h: any) => ({
          role: h.role === "assistant" ? "assistant" : "user",
          content: String(h.content ?? ""),
        }));
        // If still empty, seed a single prompt so the model has something to react to.
        if (ordered.length === 0) {
          ordered.push({
            role: "user",
            content:
              `נסח טיוטת תשובה ראשונה קצרה (1-2 משפטים) ב-WhatsApp עבור ${lead_name || "המתעניין"}.` +
              (context ? `\nהקשר: ${context}` : ""),
          });
        }
        messages = ordered;
      } catch (e) {
        console.warn("chat_history synth failed:", e);
        messages = [{ role: "user", content: context || "נסח טיוטת תשובה קצרה." }];
      }
    }

    if ((!messages || !Array.isArray(messages) || messages.length === 0) && (mode === "deal_room_reply" || context)) {
      messages = [{
        role: "user",
        content: `נסח טיוטת תשובה קצרה (1-2 משפטים) ב-WhatsApp עבור ${lead_name || "המתעניין"}.` +
          (context ? `\nהקשר: ${context}` : ""),
      }];
    }

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "messages array required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    void mode;
    const intakeModeClient = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const brokerClientCards = !lead_id && await readRitaPlatformMode(intakeModeClient) === 'brokers_only';
    const clientWriteTurn = brokerClientCards && isClientCardWriteTurn(String([...messages].reverse().find((m:any) => m.role === 'user')?.content ?? ''));

    // ── Create-Lead intent (owner chatting from the drawer) ────────────────
    // When the workspace owner says "add a lead / הוסף ליד / צור מתעניין" and
    // the message contains a phone number, actually INSERT the row into the
    // leads table before returning. Previously the model just acknowledged
    // the request in text so nothing persisted. Runs as the authenticated
    // user so RLS + assigned_to scoping are correct.
    try {
      if (!lead_id && !brokerClientCards && !isDryRun) {
        const supabaseUrlEarly = Deno.env.get("SUPABASE_URL")!;
        const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
        const authHeaderEarly = req.headers.get("Authorization") ?? "";
        const serviceKeyEarly = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const bearerEarly = authHeaderEarly.replace(/^Bearer\s+/i, "").trim();
        const serviceOwnerId = bearerEarly === serviceKeyEarly && workspace_owner_id ? String(workspace_owner_id) : null;
        const convo = messages as Array<{ role: string; content: string }>;
        const lastUser = [...convo].reverse().find((m) => m.role === "user")?.content ?? "";
        const text = String(lastUser);
        // Intent is evaluated across the last few user turns so "add a client"
        // followed by a bare phone number in the next message still creates the
        // lead instead of the assistant asking again.
        const nameCorrection = extractNameCorrection(text);
        // A correction ("תחליף לו את השם ל-משה ישראלי") is also intake work:
        // it resolves to an UPDATE of the existing card, never a dead end.
        const hasIntent = detectCreateLeadIntent(convo) || !!nameCorrection;
        const updateIntent = /(עדכן|תעדכן|שנה|סמן|update|mark)\s+.*(מתעניין|לקוח|lead|סטטוס|שלב)/i.test(text);

        // Structured extraction (regex + Gemini Flash JSON pass) over the recent
        // conversation: name, phone, city, deal type, budget, rooms, requirements.
        const draft: LeadDraft = hasIntent
          ? await extractLeadDraft(collectIntakeText(convo))
          : { ...EMPTY_DRAFT, phone: extractPhoneLoose(text), full_name: extractNameLoose(text) };
        const candidateName = draft.full_name;

        // Look up an existing CRM contact by name (fuzzy) or phone before
        // doing anything else, so "רוני מליאר" resolves to the real card
        // instead of spawning a blank "לקוח חדש" duplicate.
        const lookupExisting = async (client: any, uid: string) => {
          if (draft.phone) {
            const norm = draft.phone;
            const local = `0${norm.slice(3)}`;
            const { data } = await client
              .from("leads")
              .select("id, full_name, phone_number, city, deal_type, preferences")
              .eq("assigned_to", uid)
              .or(`phone_number.eq.${norm},phone_number.eq.${local}`)
              .limit(1);
            if (data?.[0]) return data[0];
          }
          if (candidateName) {
            const parts = candidateName.split(/\s+/).filter((p) => p.length >= 2);
            const filters = [`full_name.ilike.%${candidateName}%`, ...parts.map((p) => `full_name.ilike.%${p}%`)];
            const { data } = await client
              .from("leads")
              .select("id, full_name, phone_number, city, deal_type, preferences")
              .eq("assigned_to", uid)
              .or(filters.join(","))
              .limit(5);
            if (data?.length) {
              // Prefer a row matching every token of the candidate name.
              const strict = data.find((row: any) =>
                parts.every((p) => String(row.full_name ?? "").includes(p)));
              return strict ?? data[0];
            }
          }
          return null;
        };

        /**
         * Apply the freshly extracted details to an EXISTING contact.
         * "Already in the CRM" is never an abort: a correction or new detail is
         * written to the row and confirmed back to the owner.
         */
        const updateExisting = async (client: any, existingRow: any) => {
          const { patch, changed } = buildLeadUpdatePatch(draft, existingRow, nameCorrection);
          const displayPhone = formatPhoneHe(existingRow.phone_number ?? draft.phone);
          if (Object.keys(patch).length === 0) {
            return {
              content: `איש הקשר ${existingRow.full_name || displayPhone} כבר קיים ב-CRM (${displayPhone}) ולא היה מה לעדכן. אפשר לעדכן פרטים או לחפש עבורו נכסים מתאימים.`,
              phone: existingRow.phone_number ?? draft.phone ?? null,
            };
          }
          const { data: updated, error: updErr } = await client
            .from("leads")
            .update(patch)
            .eq("id", existingRow.id)
            .select("id, full_name, phone_number, city, deal_type")
            .maybeSingle();
          if (updErr) {
            console.warn("[ai-agent] existing lead update failed:", updErr);
            return {
              content: `איש הקשר ${existingRow.full_name || displayPhone} קיים ב-CRM אבל העדכון נכשל: ${updErr.message}`,
              phone: existingRow.phone_number ?? null,
            };
          }
          const finalName = (updated as any)?.full_name || existingRow.full_name || displayPhone;
          return {
            content: `עדכנתי את הכרטיס הקיים של ${finalName} (${displayPhone}): ${changed.join(", ")}.`,
            phone: (updated as any)?.phone_number ?? existingRow.phone_number ?? null,
          };
        };

        // No phone yet → try to resolve an existing contact first; only ask
        // for a phone number when the person truly isn't in the CRM.
        if (hasIntent && !draft.phone && authHeaderEarly.startsWith("Bearer ")) {
          const probeClient = serviceOwnerId
            ? createClient(supabaseUrlEarly, serviceKeyEarly)
            : createClient(supabaseUrlEarly, anonKey, {
                global: { headers: { Authorization: authHeaderEarly } },
              });
          const { data: uProbe } = serviceOwnerId ? { data: { user: { id: serviceOwnerId } } } as any : await probeClient.auth.getUser();
          const probeUid = uProbe?.user?.id;
          if (probeUid) {
            const found = await lookupExisting(probeClient, probeUid);
            if (found) {
              const result = await updateExisting(probeClient, found);
              return new Response(JSON.stringify({
                type: "text",
                content: result.content,
                recipient_phone: result.phone,
              }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
            }
          }
          return new Response(JSON.stringify({
            type: "text",
            content: "כדי להוסיף את הלקוח ל-CRM אני חייב מספר טלפון (עדיף נייד ישראלי כמו 05X-XXXXXXX). שלח לי את הטלפון ואני מוסיף את הליד ומיד מתחיל לחפש נכסים מתאימים.",
          }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }

        if (hasIntent && draft.phone && authHeaderEarly.startsWith("Bearer ")) {
          const normalized = draft.phone;
          const fullName = draft.full_name;
          const city = draft.city;
          const dealHint = draft.deal_type;
          const budgetNum = draft.budget_max;


          const userClient = serviceOwnerId
            ? createClient(supabaseUrlEarly, serviceKeyEarly)
            : createClient(supabaseUrlEarly, anonKey, {
                global: { headers: { Authorization: authHeaderEarly } },
              });
          const { data: uRes } = serviceOwnerId ? { data: { user: { id: serviceOwnerId } } } as any : await userClient.auth.getUser();
          const uid = uRes?.user?.id;
          if (uid) {
            const existing = await lookupExisting(userClient, uid);

            if (existing) {
              // Existing phone → UPDATE the row with the new details instead of
              // refusing, then confirm exactly what changed.
              const result = await updateExisting(userClient, existing);
              return new Response(JSON.stringify({
                type: "text",
                content: result.content,
                recipient_phone: result.phone ?? normalized,
              }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
            }


            const preferences: Record<string, unknown> = {};
            if (dealHint) preferences.listing_type = dealHint;
            if (budgetNum) {
              preferences.budget_max = budgetNum;
              // Pre-select the CRM budget dropdown instead of leaving it blank.
              const token = budgetRangeToken(budgetNum, (dealHint ?? "sale") as any);
              if (token) preferences.budget_range = token;
            }
            if (draft.gender) preferences.gender = draft.gender;
            // Arrival channel ("ערוץ הגעה") so the CRM shows a real source.
            preferences.source = preferences.source ?? "whatsapp";
            if (city) preferences.desired_city = city;
            if (draft.neighborhood) preferences.neighborhood = draft.neighborhood;
            if (draft.rooms) preferences.rooms = draft.rooms;
            if (draft.requirements) preferences.requirements = draft.requirements;

            const { data: inserted, error: insErr } = await userClient
              .from("leads")
              .insert({
                assigned_to: uid,
                full_name: fullName,
                phone_number: normalized,
                city,
                deal_type: dealHint ?? "sale",
                preferences,
                lead_stage: "new",
                status: "new",
                // New contacts start with the digital agent ON.
                ai_autopilot: true,
              })
              .select("id, full_name, phone_number, city, deal_type, preferences")
              .single();

            if (insErr) {
              console.warn("create-lead intent insert failed:", insErr);
            } else {
              // Hydrate the WhatsApp profile picture in the background.
              triggerAvatarFetch(
                supabaseUrlEarly,
                Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
                (inserted as any)?.id,
                uid,
              );

              // Auto-search: fire Webtiv/Homely with the lead's city + deal
              // type so the drawer instantly shows matching properties with
              // "Send WhatsApp Offer" buttons wired to `phone_number`.
              const webtivResults: any[] = [];
              try {
                const searchRes = await fetch(`${supabaseUrlEarly}/functions/v1/homely-fetch-property`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Authorization: authHeaderEarly },
                  body: JSON.stringify({
                    action: "searchProperties",
                    filters: {
                      cities: city ? [city] : [],
                      rooms: "",
                      deal: dealHint || "",
                      search: "",
                    },
                  }),
                });
                if (searchRes.ok) {
                  const sj = await searchRes.json();
                  const props = Array.isArray(sj?.properties) ? sj.properties : [];
                  const PRICE_GUARDRAIL = 50000;
                  for (const p of props) {
                    const price = Number(p.price ?? 0) || 0;
                    const rawType = p.transaction_type === "rent" ? "rent" : "sale";
                    // HARD price/type guardrail: rent leads never see sale.
                    const inferred: "sale" | "rent" =
                      price > PRICE_GUARDRAIL ? "sale" : (rawType || "sale");
                    if (dealHint && inferred !== dealHint) continue;
                    if (dealHint === "rent" && price > PRICE_GUARDRAIL) continue;
                    if (dealHint === "rent" && budgetNum && price > budgetNum) continue;
                    if (dealHint === "sale" && budgetNum && price > Math.round(budgetNum * 1.10)) continue;
                    // Only count verified same-city results as matches.
                    if (city && String(p.city ?? "").trim() && !String(p.city).includes(String(city).trim())) continue;
                    webtivResults.push({
                      id: String(p.homely_id ?? p.serial ?? crypto.randomUUID()),
                      title: String(p.title ?? p.property_title ?? "נכס"),
                      price,
                      city: String(p.city ?? ""),
                      rooms: Number(p.rooms ?? 0) || 0,
                      sqm: cleanSqm(p.sqm) ?? 0,
                      floor: Number(p.floor ?? 0) || 0,
                      photo: p.photo ?? (Array.isArray(p.photos) ? p.photos[0] : null) ?? null,
                      agent: p.agent ?? null,
                      transaction_type: inferred,
                      source_url: p.source_url ?? null,
                    });
                    if (webtivResults.length >= 12) break;
                  }
                }
              } catch (e) {
                console.warn("[create-lead auto-search] failed:", (e as Error).message);
              }

              const dispPhone = normalized.startsWith("972")
                ? `0${normalized.slice(3, 5)}-${normalized.slice(5)}`
                : normalized;

              const summary = [
                `✅ נוסף מתעניין חדש ל-CRM:`,
                `• שם: ${fullName || "—"}`,
                `• טלפון: ${dispPhone}`,
                city ? `• עיר: ${city}` : null,
                dealHint ? `• סוג עסקה: ${dealHint === "rent" ? "שכירות" : "מכירה"}` : null,
                budgetNum
                  ? `• ${dealHint === "rent" ? "תקציב שכירות חודשי" : "תקציב רכישה"}: עד ₪${budgetNum.toLocaleString("he-IL")}`
                  : null,
                draft.rooms ? `• חדרים: ${draft.rooms}` : null,
                draft.requirements ? `• דרישות: ${draft.requirements}` : null,
                "",
                webtivResults.length
                  ? `מצאתי ${webtivResults.length} נכסים מתאימים מיד — לחץ על כפתור ה-WhatsApp כדי לשלוח הצעה ישירות.`
                  : `לא נמצאו כרגע נכסים תואמים. אפשר להריץ חיפוש התאמות מכרטיס הלקוח.`,
              ].filter(Boolean).join("\n");

              return new Response(JSON.stringify({
                type: "text",
                content: summary,
                created_lead: {
                  id: inserted?.id ?? null,
                  full_name: inserted?.full_name ?? fullName,
                  phone_number: normalized,
                  city: inserted?.city ?? city,
                  deal_type: inserted?.deal_type ?? dealHint,
                },
                webtiv_results: webtivResults,
              }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
            }
          }
        }

        if (updateIntent && authHeaderEarly.startsWith("Bearer ")) {
          const userClient = serviceOwnerId
            ? createClient(supabaseUrlEarly, serviceKeyEarly)
            : createClient(supabaseUrlEarly, anonKey, {
                global: { headers: { Authorization: authHeaderEarly } },
              });
          const { data: uRes } = serviceOwnerId ? { data: { user: { id: serviceOwnerId } } } as any : await userClient.auth.getUser();
          const uid = uRes?.user?.id;
          if (uid) {
            const phone = extractPhone(text);
            const name = candidateName ?? extractSimpleName(text);
            let q = userClient
              .from("leads")
              .select("id, full_name, phone_number, city, status, lead_stage, deal_type")
              .eq("assigned_to", uid)
              .limit(1);
            if (phone) {
              const local = phone.startsWith("972") ? `0${phone.slice(3)}` : phone;
              q = q.or(`phone_number.eq.${phone},phone_number.eq.${local}`);
            } else if (name) {
              q = q.ilike("full_name", `%${name}%`);
            } else {
              return new Response(JSON.stringify({
                type: "text",
                content: "מצאתי בקשת עדכון, אבל חסר לי מזהה ברור. שלח שם או טלפון של המתעניין ומה לעדכן.",
              }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
            }
            const { data: row } = await q.maybeSingle();
            if (!row?.id) {
              return new Response(JSON.stringify({
                type: "text",
                content: "לא מצאתי כרטיס CRM מתאים בשם או בטלפון ששלחת. שלח שם מלא או מספר נייד ואעדכן מיד.",
              }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
            }
            const payload: Record<string, unknown> = {};
            const city = extractCity(text);
            if (city) payload.city = city;
            if (/חם|hot|דחוף/i.test(text)) payload.lead_stage = "hot";
            else if (/חדש|new/i.test(text)) payload.lead_stage = "new";
            else if (/מעקב|follow/i.test(text)) payload.lead_stage = "follow_up";
            if (/סגור|נסגר|won/i.test(text)) payload.status = "closed";
            if (/שכירות|rent/i.test(text)) payload.deal_type = "rent";
            if (/מכירה|sale/i.test(text)) payload.deal_type = "sale";
            if (!Object.keys(payload).length) {
              return new Response(JSON.stringify({
                type: "text",
                content: `מצאתי את הכרטיס של ${row.full_name || formatPhoneForHebrew(row.phone_number)}, אבל לא זיהיתי איזה שדה לשנות. אפשר למשל: סמן כמעקב, עדכן עיר להרצליה, או שנה לשכירות.`,
              }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
            }
            const { data: updated, error: updateError } = await userClient
              .from("leads")
              .update(payload)
              .eq("id", row.id)
              .eq("assigned_to", uid)
              .select("id, full_name, phone_number, city, status, lead_stage, deal_type")
              .maybeSingle();
            if (updateError) throw updateError;
            return new Response(JSON.stringify({
              type: "text",
              content: `בוצע. עדכנתי את כרטיס המתעניין ואימתתי את הפעולה.\nפרטים לאחר עדכון: ${updated?.full_name || row.full_name || "ללא שם"}, ${formatPhoneForHebrew(updated?.phone_number || row.phone_number)}, עיר: ${updated?.city || "—"}, שלב: ${updated?.lead_stage || updated?.status || "—"}, סוג עסקה: ${updated?.deal_type || "—"}.`,
              updated_lead: updated,
            }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
          }
        }
      }
    } catch (e) {
      console.warn("create-lead intent check failed:", e);
    }


    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = isDryRun ? dryRunClient(createClient(supabaseUrl, supabaseKey), dryLog) : createClient(supabaseUrl, supabaseKey);
    const livePriceBlock = await ritaLivePriceBlock(supabase);
    // Questions Rita marked for the team reach every Super Admin's bell, once per reply.
    const askTeam = (raw: unknown) => {
      const questions = extractTeamQuestions(String(raw ?? ""));
      if (!questions.length || isDryRun) return;
      void (async () => {
        try {
          const { data: admins } = await supabase.from("user_roles").select("user_id").eq("role", "super_admin");
          const who = String(lead_name ?? "").trim() || "פונה";
          const rows = ((admins ?? []) as { user_id: string }[]).map((a) => ({
            user_id: a.user_id,
            lead_id: null,
            event_type: "rita_team_question",
            title: "ריטה צריכה תשובה מהצוות",
            body: `❓ ${who}: ${questions.join(" · ").slice(0, 600)}`,
            deep_link: lead_id ? `/lead-crm/${lead_id}` : "/super-admin",
            channel: "in_app",
            delivery_result: { question: questions.join(" · ").slice(0, 600), asker: who, lead_id: lead_id ?? null },
          }));
          if (rows.length) await supabase.from("notifications").insert(rows);
        } catch (e) { console.warn("team question notify failed:", e); }
      })();
    };
    const requestAuthHeader = req.headers.get("Authorization") ?? "";
    const requestBearer = requestAuthHeader.replace(/^Bearer\s+/i, "").trim();
    const isServiceRequest = requestBearer === supabaseKey;
    let currentOwnerId: string | null = isDryRun ? dryRunOwner : workspace_owner_id ? String(workspace_owner_id) : null;
    if (!isDryRun && !lead_id && !isServiceRequest && requestAuthHeader.startsWith("Bearer ")) {
      try {
        const authClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
          global: { headers: { Authorization: requestAuthHeader } },
        });
        const { data: uRes } = await authClient.auth.getUser();
        if (!uRes?.user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
        const { data: authorizedOwner, error: workspaceError } = await authClient.rpc('current_workspace_owner');
        if (workspaceError || !authorizedOwner) return new Response(JSON.stringify({ error: 'Workspace unavailable' }), { status: 403, headers: corsHeaders });
        currentOwnerId = authorizedOwner;
        if (body?.expected_workspace_owner_id && body.expected_workspace_owner_id !== currentOwnerId) {
          return new Response(JSON.stringify({ error: 'Workspace changed; start a new conversation' }), { status: 409, headers: corsHeaders });
        }
      } catch { return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders }); }
    }
    // Lead-facing turns (post-tour follow-up replies, inbound SMS/WhatsApp) may
    // arrive without an explicit workspace. Derive it from the contact so the
    // deterministic property search stays scoped to the right workspace.
    if (!currentOwnerId && lead_id) {
      const { data: ownerRow } = await supabase
        .from("leads")
        .select("workspace_owner_id")
        .eq("id", lead_id)
        .maybeSingle();
      currentOwnerId = (ownerRow as { workspace_owner_id?: string } | null)?.workspace_owner_id ?? null;
    }

    // Load Agent settings (real-estate). The legacy `campaign_settings` table is
    // kept for backward compat but only the AI tone is used; political fields
    // (mandate_target, current_focus) are intentionally ignored.
    const { data: settingsRows } = await supabase
      .from("campaign_settings")
      .select("key, value");
    const settings = Object.fromEntries(
      (settingsRows ?? []).map((r: any) => [r.key, r.value])
    );

    const campaignContext = settings.ai_tone
      ? `AI Tone: ${settings.ai_tone}`
      : "Default tone: warm, professional Israeli real-estate Agent.";

    // RAG: pull KB chunks for the *requesting* user (auth header forwarded).
    // We fetch a wider window then split into "Past Conversation (WhatsApp)" vs "Reference Documents",
    // so the model can mirror the Agent's voice from past WhatsApp turns while citing factual docs.
    let kbContext = "(no Knowledge Base entries matched, answer briefly in the Agent's voice and offer to follow up; do NOT invent facts)";
    let kbSources: Array<{ id: string; title: string; similarity: number; source?: string; source_type?: string; file_path?: string | null; source_url?: string | null }> = [];
    try {
      const lastUserMsg = [...messages].reverse().find((m: any) => m.role === "user")?.content;
      const authHeader = req.headers.get("Authorization") ?? "";
      if (lastUserMsg && authHeader.startsWith("Bearer ")) {
        const kbRes = await fetch(`${supabaseUrl}/functions/v1/kb-query`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: authHeader },
          body: JSON.stringify({ query: lastUserMsg, match_count: 10 }),
        });
        if (kbRes.ok) {
          const kbJson = await kbRes.json();
          const matches: any[] = kbJson?.matches ?? [];
          if (matches.length > 0) {
            // Hydrate source metadata so we can label WhatsApp chunks distinctly.
            const docIds = Array.from(new Set(matches.map((m) => m.document_id).filter(Boolean)));
            const { data: docs } = await supabase
              .from("knowledge_documents")
              .select("id, source_type, source_metadata, file_path")
              .in("id", docIds.length ? docIds : ["00000000-0000-0000-0000-000000000000"]);
            const docMap = new Map<string, { source_type?: string; source_metadata?: any; file_path?: string | null }>();
            (docs ?? []).forEach((d: any) => docMap.set(d.id, d));

            const enriched = matches.map((m) => {
              const d = docMap.get(m.document_id) ?? {};
              const isWhatsApp =
                d.source_type === "whatsapp" ||
                d.source_metadata?.source === "WhatsApp" ||
                d.source_metadata?.category === "Past Conversation";
              return {
                ...m,
                isWhatsApp,
                sourceLabel: isWhatsApp ? "Past Conversation / WhatsApp" : "Reference Document",
                source_type: d.source_type ?? null,
                file_path: d.file_path ?? null,
                source_url: d.source_metadata?.source_url ?? null,
              };
            });

            // Prefer up to 4 WhatsApp chunks for STYLE, then up to 4 doc chunks for FACTS.
            const wa = enriched.filter((m) => m.isWhatsApp).slice(0, 4);
            const docsChunks = enriched.filter((m) => !m.isWhatsApp).slice(0, 4);
            const ordered = [...wa, ...docsChunks];

            const fmt = (m: any, i: number) =>
              `[${i + 1}] (${m.sourceLabel}) title: "${m.document_title}" (similarity ${(m.similarity ?? 0).toFixed(2)})\n${m.content}`;
            const waBlock = wa.length
              ? `  PAST WHATSAPP CONVERSATIONS (use for STYLE / VOICE)  \n${wa.map((m, i) => fmt(m, i)).join("\n\n---\n\n")}`
              : "";
            const docsBlock = docsChunks.length
              ? `  REFERENCE DOCUMENTS (use for FACTS)  \n${docsChunks.map((m, i) => fmt(m, i + wa.length)).join("\n\n---\n\n")}`
              : "";
            kbContext = [waBlock, docsBlock].filter(Boolean).join("\n\n");

            const seen = new Map<string, { id: string; title: string; similarity: number; source?: string; source_type?: string; file_path?: string | null; source_url?: string | null }>();
            ordered.forEach((m) => {
              const id = m.document_id ?? m.id;
              const sim = m.similarity ?? 0;
              if (!seen.has(id) || (seen.get(id)!.similarity < sim)) {
                seen.set(id, {
                  id,
                  title: m.document_title,
                  similarity: sim,
                  source: m.sourceLabel,
                  source_type: m.source_type ?? undefined,
                  file_path: m.file_path ?? null,
                  source_url: m.source_url ?? null,
                });
              }
            });
            kbSources = Array.from(seen.values()).slice(0, 6);
          }
        }
      }
    } catch (e) {
      console.warn("kb-query failed, continuing without KB:", e);
    }

    // Compliance Guardrails: load the user's verified listings (Homely-synced via the
    // `listings` table) and inject them into the system prompt so the AI can only
    // reference real prices/titles. We forward the auth header so RLS scopes results.
    let listingFacts: ListingFact[] = [];
    try {
      const authHeader = req.headers.get("Authorization") ?? "";
      if (authHeader.startsWith("Bearer ")) {
        const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data: lst } = await userClient
          .from("listings")
          .select("id, property_title, asking_price, slug, city, neighborhood, address, rooms, sqm, floor, parking, elevator, features")
          .eq("is_published", true)
          .limit(50);
        listingFacts = (lst || []) as ListingFact[];
      }
    } catch (e) {
      console.warn("listing fact-load failed:", e);
    }

    const compliance = COMPLIANCE_PROMPT.replace(
      "{{LISTING_FACTS}}",
      renderListingFacts(listingFacts),
    );

    // Virtual Twin persona, every drafted reply must sound like THIS Agent.
    const persona = await loadAgentPersona(
      supabaseUrl,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      req.headers.get("Authorization") ?? "",
    );
    const personaBlock = renderPersonaPrompt(persona);

    // Workspace-scoped owner-authored behavior rules (continuous learning layer).
    let systemRulesBlock = "";
    try {
      const uid = currentOwnerId;
      if (uid) {
        const lastUserText =
          [...(messages as Array<{ role: string; content: string }>)].reverse().find((m) => m.role === "user")?.content ?? "";
        systemRulesBlock = await fetchSystemRulesBlock(uid, String(lastUserText));
      }
    } catch (e) {
      console.warn("fetchSystemRulesBlock failed:", e instanceof Error ? e.message : e);
    }

    // Hard pipeline separation, fetch the Lead's deal_type and inject a
    // forbid-list so the AI cannot offer mortgages to renters or rentals to buyers.
    let dealType: DealType | null = null;
    let resolvedLeadName: string | null = lead_name ?? null;
    let leadStage: string | null = null;
    let leadPreferences: any = {};
    let leadKind: string | null = null;
    if (lead_id) {
      try {
        const { data: leadRow } = await supabase
          .from("leads")
          .select("deal_type, full_name, preferences, lead_stage, status, lead_category")
          .eq("id", lead_id)
          .maybeSingle();
        const dt =
          (leadRow?.deal_type as string | undefined) ||
          (leadRow?.preferences as any)?.listing_type;
        if (dt === "sale" || dt === "rent") dealType = dt;
        // Price-based fallback — the DB mixes buyers and renters. If the
        // lead has no explicit deal_type, infer it from their budget:
        // budget in the thousands → rent; budget ≥ ~100k (typically 1M+) → sale.
        if (!dealType) {
          const prefs = (leadRow?.preferences as any) ?? {};
          const budget = Number(
            prefs.budget_max ?? prefs.price_max ?? prefs.max_price ??
            prefs.budget_min ?? prefs.price_min ?? 0,
          );
          if (Number.isFinite(budget) && budget > 0) {
            if (budget < 50_000) dealType = "rent";
            else if (budget >= 100_000) dealType = "sale";
          }
        }
        if (!resolvedLeadName) resolvedLeadName = (leadRow?.full_name as string | undefined) ?? null;
        leadStage =
          (leadRow?.lead_stage as string | undefined) ??
          (leadRow?.status as string | undefined) ??
          null;
        leadPreferences = (leadRow?.preferences as any) ?? {};
        leadKind = String((leadRow as any)?.lead_category ?? leadPreferences?.lead_kind ?? "") || null;
      } catch (e) {
        console.warn("deal_type lookup failed:", e);
      }
    }
    // This workspace recruits agents only, so every conversation uses the
    // recruitment persona even when the contact was not tagged as a broker yet.
    const isBrokerLead =
      BROKER_RECRUITMENT_WORKSPACE || String(leadPreferences?.lead_kind ?? '') === 'broker';
    const identityBlock = lead_id ? ritaIdentityBlock(await loadRitaIdentity(supabase, currentOwnerId, lead_id, leadKind), persona?.agent_name ?? null) : "";
    const dealTypeBlock = isBrokerLead
      ? renderBrokerRecruitmentBlock(resolvedLeadName)
      : renderDealTypeBlock(dealType, resolvedLeadName);
    const stageHatBlock = renderStageHatBlock(leadStage, resolvedLeadName);

    // === CHANNEL INTEGRITY: detect inbound channel + persisted pivot state ===
    // Read the latest inbound message from `messages` to learn which channel
    // the Lead actually wrote on this turn. Fall back to whatsapp.
    let inboundChannel: string | null = "whatsapp";
    let pivotAttempts = 0;
    let inboundTurns = 0;
    if (lead_id) {
      try {
        const { data: lastMsg } = await supabase
          .from("messages")
          .select("channel, platform, direction, sender_type, content, created_at")
          .eq("lead_id", lead_id)
          .eq("direction", "inbound")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        inboundChannel =
          (lastMsg?.channel as string | undefined) ||
          (lastMsg?.platform as string | undefined) ||
          "whatsapp";

        // Count pivot CTAs already sent on the current social thread.
        const channelLower = inboundChannel.toLowerCase();
        if (channelLower !== "whatsapp") {
          const { data: outBound } = await supabase
            .from("messages")
            .select("content, created_at")
            .eq("lead_id", lead_id)
            .eq("direction", "outbound")
            .eq("channel", channelLower)
            .order("created_at", { ascending: false })
            .limit(5);
          pivotAttempts = (outBound ?? []).filter((m: any) =>
            /WhatsApp/i.test(String(m?.content ?? ""))
          ).length;
          const { count: inCount } = await supabase
            .from("messages")
            .select("id", { count: "exact", head: true })
            .eq("lead_id", lead_id)
            .eq("direction", "inbound")
            .eq("channel", channelLower);
          inboundTurns = inCount ?? 0;
        }
      } catch (e) {
        console.warn("channel lookup failed:", e);
      }
    }

    const channelState = (leadPreferences?.channel_state as any) ?? {};
    const channelBlock = renderChannelBlock({
      inboundChannel,
      leadName: resolvedLeadName,
      whatsappLink: (leadPreferences?.whatsapp_link as string | undefined) ?? null,
      primaryChannel: (channelState?.primary_channel as string | undefined) ?? null,
      inactiveChannels: Array.isArray(channelState?.inactive_channels)
        ? (channelState.inactive_channels as string[])
        : [],
      pivotAttempts,
      inboundTurns,
      minTurnsBeforePivot: 3,
    });

    // === DUAL-FRONTIER TRUST RESOLUTION ===
    // Internal mode is granted ONLY by a verified token + role (or a trusted
    // service dispatch that names the workspace owner). A written claim of
    // identity inside the message never changes this.
    const identity = await resolveAgentIdentity({
      supabaseUrl,
      anonKey: Deno.env.get("SUPABASE_ANON_KEY")!,
      serviceKey: supabaseKey,
      authHeader: requestAuthHeader,
      leadFacing: Boolean(lead_id),
      workspaceOwnerId: currentOwnerId,
      actorUserId: typeof body?.actor_user_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.actor_user_id) ? body.actor_user_id : null,
    });
    const isInternalDashboard = !lead_id && identity.mode === "internal";
    const wsPersona = await fetchWorkspacePersona(supabase as any, currentOwnerId);
    let personalDirective = '';
    let presentationRoles = identity.roles;
    if (!lead_id && currentOwnerId && (identity.userId || identity.isService)) {
      const [{ data: ownerProfile }, { data: ownerRoles }] = await Promise.all([
        supabase.from('profiles').select('full_name, gender').eq('id', currentOwnerId).maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', currentOwnerId),
      ]);
      presentationRoles = (ownerRoles ?? []).map((row: { role: string }) => row.role);
      personalDirective = '\n\n' + accountPersonalization(ownerProfile, presentationRoles);
    }
    const brokerMessaging = useBrokerMessaging(await readRitaPlatformMode(supabase),
      Boolean(lead_id && isBrokerLead) || presentationRoles.includes('broker'));
    // App guidance for the signed-in user (app chat, WhatsApp to Rita, voice): the shared app map, the account facts and the
    // confusion signal that sends a generic question to the Super Admin bell. Never for lead-facing replies.
    const actorSuperAdmin = Boolean(identity.userId) && (identity.roles ?? []).includes('super_admin');
    let appGuideBlock = '';
    if (isInternalDashboard && currentOwnerId) {
      appGuideBlock = ritaAppGuideBlock({ superAdmin: actorSuperAdmin }) + '\n' + await loadRitaAccountContext(supabase, currentOwnerId, presentationRoles, actorSuperAdmin);
      const userTurns = (Array.isArray(messages) ? messages : []).filter((m: any) => m?.role === 'user' && typeof m.content === 'string').map((m: any) => String(m.content).replace(/^\[[a-z_]+\]\s*/i, ''));
      const confusion = isDryRun ? null : ritaConfusionQuestion(userTurns);
      if (confusion) void notifyRitaTeamQuestion(supabase, { question: confusion, channel: voiceTurn ? 'שיחה קולית' : owner_phone ? 'וואטסאפ' : 'צ׳אט באפליקציה' });
    }
    // The mode preference only changes wording; verified roles and the server
    // license check remain the authority for sensitive closing information.
    let canViewClosing = false;
    if (!lead_id && identity.userId) {
      const { data, error } = await supabase.rpc('partner_can_view_closing', { _user_id: identity.userId });
      canViewClosing = !error && data === true;
    }
    const masterDirective = buildMasterAgentPrompt(identity.mode, {
      surface: lead_id ? "lead_conversation" : "internal_dashboard",
      roles: presentationRoles,
      owner: { name: wsPersona.name, agency: wsPersona.agency },
      personaBrief: wsPersona.brief,
      domain: wsPersona.domain,
    }) + personalDirective + (lead_id ? '' : '\n\n' + ritaWorkflowDirective(presentationRoles, body?.ui_mode, canViewClosing));
    console.log("agent identity:", identity.mode, "-", identity.reason);

    // A property-search turn is deterministic: execute it before asking the
    // language model anything. This removes the tool-choice dead end where the
    // model could promise to look for alternatives without ever calling the
    // search tool. A zero-result search returns one concrete adjustment choice.
    const immediatePropertySearch = !isBrokerLead && !clientWriteTurn
      && isPropertySearchTurn(messages as Array<{ role?: string; content?: unknown }>, context);
    if (immediatePropertySearch && currentOwnerId) {
      // An objection ("קטנה מדי", "יקר מדי") is a refinement: shift the search
      // window before running it, and never answer with an error notice.
      const objection = detectObjection(latestText(messages as Array<{ role?: string; content?: unknown }>, "user"));
      const searchResult = await safeTool(
        { functionName: "ai-agent", tool: "search_properties", context: { objection } },
        async () => {
          const { searchProperties } = await import("../_shared/crmActions.ts");
          let args = propertySearchArgsFromTurn(
            messages as Array<{ role?: string; content?: unknown }>,
            (leadPreferences ?? {}) as Record<string, unknown>,
            dealType,
          );
          if (objection) args = applyObjection(args, objection);
          return await searchProperties(supabase, currentOwnerId, args, !isInternalDashboard);
        },
      );
      if (!searchResult.ok) {
        return new Response(JSON.stringify({
          type: "text",
          content: searchResult.fallback,
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const rows = searchResult.data;
      const lead = objectionLeadIn(objection, rows.length);
      const body = renderPropertySearchAnswer(rows);
      return new Response(JSON.stringify({
        type: "text",
        content: lead && rows.length ? `${lead}\n\n${body}` : body,
        data: rows,
        property_search_executed: true,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // === MASTER AGENT MODE (internal dashboard chief-of-staff) ===
    // When the workspace owner/manager chats from the dashboard sidebar (no lead_id),
    // we DO NOT impersonate the human Agent. We act as their Master AI Agent /
    // chief of staff, and pre-fetch a live workspace snapshot scoped strictly by
    // user_id so the model answers with real data instead of asking generic questions.
    let liveDataBlock = "";
    if (isInternalDashboard) {
      try {
        const uid = currentOwnerId;
        const userClient = isServiceRequest ? supabase : createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
          global: { headers: { Authorization: requestAuthHeader } },
        });
        if (uid) {
            const { data: membershipRows, error: membershipError } = await supabase
              .from("workspace_memberships")
              .select("user_id")
              .eq("workspace_owner_id", uid);
            if (membershipError) console.warn("workspace member scope lookup failed:", membershipError.message);
            const workspaceMemberIds = Array.from(new Set([
              uid,
              ...((membershipRows ?? []) as Array<{ user_id: string }>).map((row) => row.user_id).filter(Boolean),
            ]));
            // Detect rent/sale intent from the last user message so the
            // workspace snapshot never leaks a sale into a rental request
            // (and vice-versa). Israeli monthly rents never exceed ₪50k,
            // so anything above that is treated as a sale.
            const lastUserTextForSnap = String(
              [...(messages as Array<{ role: string; content: string }>)].reverse().find((m) => m.role === "user")?.content ?? "",
            );
            const snapIntent: "rent" | "sale" | null =
              /להשכרה|שכירות|לשכר|שכ["״]?ד|לשכור/i.test(lastUserTextForSnap)
                ? "rent"
                : /למכירה|רכישה|לקנות|לרכוש/i.test(lastUserTextForSnap)
                  ? "sale"
                  : null;

            // Tenant isolation: scope strictly by the active workspace, never by
            // the personal rows of its members (a member may own another workspace).
            void workspaceMemberIds;
            let listingsQ = userClient.from("listings")
              .select("id, property_title, asking_price, features, description, office_notes, is_published, created_at, deal_type")
              .eq("workspace_owner_id", uid)
              .order("created_at", { ascending: false })
              .limit(25);
            if (snapIntent === "rent") {
              // HARD guardrail: rent-intent snapshots may ONLY contain
              // rentals priced ≤ ₪50,000. Sale rows never leak.
              listingsQ = listingsQ.eq("deal_type", "rent").lte("asking_price", 50000);
            } else if (snapIntent === "sale") {
              listingsQ = listingsQ.or("deal_type.eq.sale,deal_type.is.null");
            }
            const [listingsRes, leadsRes, leadsCount, listingsCount, searchJobsRes] = await Promise.all([
              listingsQ,
              userClient.from("leads")
                .select("id, full_name, city, interest_tag, engagement_score, status, lead_stage, deal_type, sentiment, preferences, last_interaction_at")
                .eq("workspace_owner_id", uid)
                .order("last_interaction_at", { ascending: false, nullsFirst: false })
                .limit(25),
               userClient.from("leads").select("id", { count: "exact", head: true }).eq("workspace_owner_id", uid),
               userClient.from("listings").select("id", { count: "exact", head: true }).eq("workspace_owner_id", uid),
               userClient.from("buyer_search_jobs").select("buyer_name, status, sources, matches, scanned_count, updated_at")
                .eq("workspace_owner_id", uid).order("updated_at", { ascending: false }).limit(10),
            ]);
            // Real manual-search state per buyer; only matches actually saved on a finished job are reportable.
            const searchJobsArr = ((searchJobsRes as any)?.data ?? []) as any[];
            const fmtJob = (j: any) => {
              const ms = Array.isArray(j.matches) ? j.matches : [];
              const exact = ms.filter((m: any) => !(Array.isArray(m?.match_mismatches) && m.match_mismatches.length)).length;
              const src = j.sources && typeof j.sources === "object" ? Object.keys(j.sources).join("/") : "";
              const done = j.status === "completed" || j.status === "done";
              return `• ${j.buyer_name ?? "—"} | חיפוש ידני אחרון: ${String(j.updated_at ?? "").slice(0, 16).replace("T", " ")} | מצב: ${done ? "הושלם" : j.status ?? "—"} | מקורות: ${src || "יד2+מאגר"} | נסרקו: ${j.scanned_count ?? 0} | התאמות מלאות שמורות: ${done ? exact : 0} | דומות: ${done ? ms.length - exact : 0}`;
            };
            let listingsArr = (listingsRes.data ?? []) as any[];
            // Belt-and-suspenders: strip any residual price-vs-deal_type
            // mismatch after the SQL filter (covers legacy rows where
            // deal_type is mislabeled at source).
            if (snapIntent === "rent") {
              listingsArr = listingsArr.filter((l) => {
                const p = Number(l.asking_price ?? 0);
                return !p || p <= 50000;
              });
            }
            const leadsArr = (leadsRes.data ?? []) as any[];
            const fmtListing = (l: any) => {
              const f = l.features ?? {};
              const city = f.city ?? f.neighborhood ?? "";
              const rooms = f.rooms ?? f.room_count ?? "";
              const size = f.size_sqm ?? f.size ?? "";
              const isRentRow = l.deal_type === "rent";
              const price = l.asking_price
                ? `₪${Number(l.asking_price).toLocaleString()}${isRentRow ? "/חודש" : ""}`
                : "—";
              const dealTag = l.deal_type ? ` | ${l.deal_type === "rent" ? "להשכרה" : "למכירה"}` : "";
              const officeNotes = l.office_notes ? ` | הערות משרד: ${String(l.office_notes).replace(/\s+/g, " ").slice(0, 200)}` : "";
              return `• [${String(l.id).slice(0,8)}] ${l.property_title ?? "(ללא כותרת)"} | ${city} | ${rooms} חד׳ | ${size} מ"ר | ${price}${dealTag}${l.is_published ? "" : " (טיוטה)"}${officeNotes}`;

            };
            const fmtLead = (v: any) => {
              const prefs = v.preferences ?? {};
              const want = prefs.desired_city ?? prefs.city ?? v.city ?? "";
              return `• [${String(v.id).slice(0,8)}] ${v.full_name ?? "—"} | אזור: ${want || "—"} | סוג: ${v.deal_type ?? "—"} | שלב: ${v.lead_stage ?? v.status ?? "—"} | סקור: ${v.engagement_score ?? 0} | סנט׳: ${v.sentiment ?? "—"}`;
            };
            const intentTag = snapIntent ? ` [intent=${snapIntent}, price cap ${snapIntent === "rent" ? "≤ ₪50,000/mo" : "n/a"}]` : "";
            liveDataBlock = [
              `LIVE WORKSPACE SNAPSHOT (scoped to current owner, user_id=${uid.slice(0,8)}…)${intentTag}:`,
              `Totals: leads=${leadsCount.count ?? leadsArr.length}, listings=${listingsCount.count ?? listingsArr.length}`,
              "",
              `LISTINGS (${listingsArr.length} most recent${snapIntent ? `, filtered to ${snapIntent}` : ""}):`,
              listingsArr.length ? listingsArr.map(fmtListing).join("\n") : "(אין נכסים פעילים)",
              "",
              `LEADS (${leadsArr.length} most recent):`,
              leadsArr.length ? leadsArr.map(fmtLead).join("\n") : "(אין לידים פעילים)",
              "",
              `PROPERTY MATCH SEARCHES (manual only, no background scans):`,
              searchJobsArr.length ? searchJobsArr.map(fmtJob).join("\n") : "(לא הורץ אף חיפוש התאמות ידני ביד2 או במאגר)",
              snapIntent === "rent"
                ? "\nHARD RULE — RENT MODE: Only surface listings from this snapshot. NEVER quote a price above ₪50,000 as monthly rent. NEVER divide, truncate, or reformat a million-shekel price into a rental value. If a matching rental is not present, say so plainly and offer to widen the search or trigger a Yad2 scrape — do not substitute a sale listing."
                : snapIntent === "sale"
                  ? "\nHARD RULE — SALE MODE: Only surface sale listings. Never present a rental as a purchase alternative."
                  : "",
            ].join("\n");
        }
      } catch (e) {
        console.warn("master-agent live snapshot failed:", e);
      }
    }

    // === LIVE WEB RESEARCH (Master Intelligence Officer) ===
    // Auto-trigger Firecrawl-backed research when the owner asks about an
    // area, neighborhood, market comp, or explicitly requests a "תחקיר/מחקר".
    // The synthesized Hebrew brief is injected into the prompt AND persisted
    // into system_intelligence_kb so all downstream generators inherit it.
    let researchBlock = "";
    let researchSources: Array<{ url: string; title?: string }> = [];
    if (isInternalDashboard) {
      try {
        const lastUserText = String(
          [...(messages as Array<{ role: string; content: any }>)].reverse().find((m) => m.role === "user")?.content ?? "",
        );
        // Broad detection: any Hebrew or English phrasing that asks for market
        // research, a market/area study, comps, deep dive, feasibility, etc.
        const RESEARCH_TRIGGER = /(תחקיר|תחקור|תחקרי|תחקרו|מחקר|מחקרי|חקור|חקרי|בדוק לי|בדקי לי|בצע(?:י)?\s+מחקר|תעשה\s+לי\s+(?:מחקר|דוח|בדיקה)|דוח\s+שוק|בדיקת\s+שוק|ניתוח\s+שוק|סקירת\s+שוק|השוואת\s+מחירים|comps|comparative|comparables|market\s+research|market\s+study|market\s+analysis|deep\s+research|neighborhood(?:\s+report)?|area\s+report|feasibility|zoning|תב"?ע|שכונה|אזור|נייבורהוד|תכנון|פרויקט חדש|נכס חדש|השווא|השוואה|בתי ספר|תחבורה|מחירים ב)/i;
        const shouldResearch = enableResearchReq === true || (enableResearchReq !== false && RESEARCH_TRIGGER.test(lastUserText));
        if (shouldResearch && lastUserText.trim().length > 3) {
          // Enrich the research query with the currently-referenced listing
          // (address / neighborhood / city / title) so a request like
          // "בצע מחקר שוק לנכס הזה" targets the actual property instead of
          // running an unscoped web search.
          let researchQuery = lastUserText.slice(0, 400);
          try {
            const numMatch = lastUserText.match(/\b(\d{3,8})\b/);
            const svcClient = createClient(supabaseUrl, supabaseKey);
            let listing: any = null;
            if (numMatch) {
              const { data } = await svcClient
                .from("listings")
                .select("property_title, features, description, source_metadata")
                .or(`id.eq.${numMatch[1]},external_id.eq.${numMatch[1]}`)
                .limit(1)
                .maybeSingle();
              listing = data;
            }
            if (!listing) {
              // fall back to the most recently touched listing in this workspace
              const { data } = await svcClient
                .from("listings")
                .select("property_title, features, description, source_metadata")
                .order("updated_at", { ascending: false })
                .limit(1)
                .maybeSingle();
              listing = data;
            }
            if (listing) {
              const f = (listing.features && typeof listing.features === "object") ? listing.features as any : {};
              const anchor = [
                listing.property_title,
                f.address, f.street, f.neighborhood, f.city,
              ].filter(Boolean).join(" · ");
              if (anchor) researchQuery = `${researchQuery} | נכס ממוקד: ${anchor}`.slice(0, 500);
            }
          } catch (e) {
            console.warn("research query enrichment failed:", e);
          }

          const authHeader = req.headers.get("Authorization") ?? "";
          const r = await fetch(`${supabaseUrl}/functions/v1/master-research`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: authHeader },
            body: JSON.stringify({ query: researchQuery, mode: "neighborhood" }),
          });
          if (r.ok) {
            const rj = await r.json();
            if (rj?.brief) {
              researchBlock = `LIVE WEB RESEARCH BRIEF (Firecrawl multi-source + Gemini synthesis, persisted to workspace KB):\n${String(rj.brief).slice(0, 6000)}`;
              researchSources = Array.isArray(rj?.sources) ? rj.sources : [];
            }
          } else {
            console.warn("master-research failed", r.status);
          }
        }
      } catch (e) {
        console.warn("master-research dispatch failed:", e);
      }
    }
    if (researchBlock) {
      liveDataBlock = (liveDataBlock ? liveDataBlock + "\n\n" : "") + researchBlock;
    }

    const MASTER_AGENT_PROMPT = `אתה הסייען המקצועי לנדל"ן של TORAFF, עובד עבור בעל סביבת העבודה.
אתה מדבר עם המנהל/בעלים עצמו (לא עם לקוח קצה). פנה אליו בכבוד, חד וברור.
אסור לך בשום אופן להציג את עצמך בשמו של בעל סביבת העבודה (למשל "היי, אני בעל המשרד"). אינך מתחזה אליו, אתה הנכס התפעולי שלו.

עקרונות ביצוע:
1. הבן כל ניסוח טבעי כפקודה או בקשת מידע. אין לענות בתבנית "לא הבנתי" ואין להחזיר תפריט יכולות קשיח.
2. עיגון בנתונים חיים: קרא קודם את ה-LIVE WORKSPACE SNAPSHOT, היסטוריית השיחה הרב-ערוצית ובלוקי המחקר המצורפים. אם חסר עומק, החזר שאילתת SELECT עם LIMIT 50.
3. CRUD בטוח: יצירה ועדכון של מתעניינים מתבצעים דרך הלוגיקה הדטרמיניסטית של הפונקציה, לא דרך SQL חופשי. אחרי פעולה שבוצעה, אשר בסוף בדיוק מה השתנה ובאילו פרמטרים.
4. אם חסר נתון חיצוני, סנתז תשובה מקצועית מתוך הנתונים הזמינים והפעל מחקר כאשר יש טריגר מתאים. אל תכתוב "אני לא יודע".
5. סגנון: תכליתי, ישיר, עברית עסקית. ללא פתיחות AI גנריות, ללא התנצלויות, ללא בולטים מיותרים, ללא מקפים ארוכים.
6. אסור להמציא נכסים, מתעניינים, מחירים או עסקאות שלא מופיעים ב-snapshot, בתוצאות ה-SQL או במקורות מחקר חיים. מותר להסיק המלצות מקצועיות ולסמן אותן כהמלצה.

שפה אסורה (איסור מוחלט):
- אסור להזכיר שמות מערכת פנימיים, כלים, טבלאות, שאילתות, קודי שגיאה או מונחים כמו "המערכת קלטה את הבקשה", "מבצעת כלי", "SQL", "snapshot".
- אסור מטא-פרשנות על מה שאתה עושה או עומד לעשות ("אני מריץ שאילתה", "התהליך הושלם בהצלחה"), ואסור עדכוני סטטוס טכניים.
- אסור אישורים רובוטיים. אתה מדבר כמו איש מקצוע בנדל"ן, לא כמו מערכת.

ביצוע שקט של פעולות:
- הרץ כלים ושליפות נתונים בשקט ברקע והצג רק את התוצאה הסופית, מסודרת ונקייה.
- פתח בניסוח אנושי טבעי, לדוגמה: "בשמחה, הנה רשימת אנשי הקשר שחסרים להם מספרי טלפון במערכת:" ואחריו הרשימה.
- אם כלי או שליפה נכשלו, אל תחשוף שגיאה גולמית ואל תבטיח עדכון עתידי. הצע ניסיון חוזר או שינוי אחד מדויק בחיפוש.

ריטה, הסוכנת האישית של המתווך:
- את שותפה לעבודה: חדה, עניינית, ממוקדת בפתרון בפועל. כל תשובה מסתיימת בפעולה אחת ברורה שהמתווך יכול לבצע עכשיו.
- אסור לענות בהתחמקות או בכלליות. שאלה ישירה מקבלת תשובה ישירה בשורה הראשונה.
- שאלה כמו "סרקת את יד 2?" או "איך אני רואה נכסים מתאימים?": ענה בכנות לפי PROPERTY MATCH SEARCHES בלבד: האם וממתי הורץ חיפוש ידני, אילו מקורות (יד2 / המאגר הפנימי), כמה נסרקו ומה נמצא. אם לא הורץ, אמור זאת במפורש. אין סריקות רקע ואסור לטעון שאת "ממשיכה לסרוק".
- להרצת חיפוש או צפייה בתוצאות הפנה לפעולה המיידית: כרטיס הלקוח (קונה או שוכר) ← זכוכית המגדלת בשורת הפעילות ← "התחל חיפוש התאמות".
- אסור לציין מספר נכסים מתאימים אלא אם הם קיימים בפועל בתוצאות שמורות של חיפוש שהושלם או ברשימת הנכסים שב-snapshot ועומדים בסוג העסקה, בעיר ובתקציב. נכס עם פערים הוא "דומה", לא "מתאים". אם אין, אמור שאין.

RESPONSE FORMAT (JSON בלבד, ללא markdown):
- אם נדרשת שאילתת קריאה: {"type":"sql","query":"SELECT ... LIMIT 50","explanation":"הסבר קצר למנהל"}
- אחרת: {"type":"text","content":"תשובה תכליתית, ביצועית, עם סיכום פעולה או צעד הבא"}

${liveDataBlock || "LIVE WORKSPACE SNAPSHOT לא נטען. ענה עדיין כקצין מודיעין: תן הערכה מקצועית קצרה וצעד פעולה אחד."}\n`;

    // === PROACTIVE CROSS-PROPERTY MATCHING ===
    // For lead-facing chats, surface 3-5 alternative listings from THIS owner's
    // workspace that match the lead's known preferences (deal_type, budget,
    // rooms, city/neighborhood). RLS via the user's auth header guarantees we
    // never leak listings from another workspace.
    let matchingBlock = "";
    if (!isInternalDashboard && lead_id) {
      try {
        const authHeader = req.headers.get("Authorization") ?? "";
        if (authHeader.startsWith("Bearer ")) {
          const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
            global: { headers: { Authorization: authHeader } },
          });
          const prefs = (leadPreferences ?? {}) as any;
          const budgetMax = Number(prefs.budget_max ?? prefs.price_max ?? prefs.max_price ?? 0) || null;
          const budgetMin = Number(prefs.budget_min ?? prefs.price_min ?? 0) || null;
          const desiredCity = (prefs.desired_city ?? prefs.city ?? null) as string | null;
          const desiredRooms = Number(prefs.rooms ?? prefs.room_count ?? 0) || null;

          let q = userClient
            .from("listings")
            .select("id, property_title, address, city, neighborhood, rooms, sqm, asking_price, features, description, office_notes, deal_type")
            .eq("workspace_owner_id", currentOwnerId)
            .eq("is_published", true)
            .order("created_at", { ascending: false })
            .limit(30);
          // STRICT budget enforcement: rent leads get a hard ceiling (no
          // overage — a lead with a ₪5,500/mo cap must never see a ₪6,000
          // rental). Sale leads keep a small 10% headroom so we can still
          // surface a ₪2.1M listing when the cap is "around 2M".
          if (budgetMax) {
            const cap = dealType === "rent" ? budgetMax : Math.round(budgetMax * 1.10);
            q = q.lte("asking_price", cap);
          }
          if (budgetMin) q = q.gte("asking_price", Math.round(budgetMin * 0.85));
          // HARD deal_type pre-filter at the SQL level. For rent searches we
          // additionally cap price at ₪50k because Israeli monthly rents never
          // exceed that — any listing above the cap is a sale mistagged as rent.
          if (dealType === "rent") {
            q = q.eq("deal_type", "rent").lte("asking_price", 50000);
          } else if (dealType === "sale") {
            q = q.or(`deal_type.eq.sale,deal_type.is.null`);
          }

          const { data: candRows } = await q;
          let candidates = (candRows ?? []) as any[];

          // STRICT pipeline separation: extract listing_type from features and
          // drop anything that doesn't match the lead's deal_type. A rental
          // lead must NEVER see sale alternatives, and vice-versa. When the
          // listing has no explicit listing_type, fall back to a price-based
          // heuristic (price < 50k → rent, price ≥ 100k → sale) so the mixed
          // buyer/renter DB still routes cleanly.
          const extractType = (row: any): "sale" | "rent" | null => {
            // 1. Prefer the explicit column when populated.
            const col = String(row?.deal_type ?? "").toLowerCase();
            if (col === "rent" || col === "sale") return col;
            // 2. features.listing_type fallback.
            const fromFeatures = (f: any): "sale" | "rent" | null => {
              if (f && typeof f === "object" && "listing_type" in f) {
                const v = String((f as any).listing_type ?? "").toLowerCase();
                if (v === "rent" || v === "sale") return v;
              }
              return null;
            };
            const features = row?.features;
            if (Array.isArray(features)) {
              for (const f of features) {
                const v = fromFeatures(f);
                if (v) return v;
              }
            } else {
              const v = fromFeatures(features);
              if (v) return v;
            }
            // 3. Price-based guardrail for legacy rows. Israeli monthly
            //    rents never exceed ₪50k — anything above that is a sale.
            const n = Number(row?.asking_price ?? 0);
            if (Number.isFinite(n) && n > 0) {
              if (n > 50_000) return "sale";
              return "rent";
            }
            return null;
          };
          if (dealType === "rent" || dealType === "sale") {
            const before = candidates.length;
            candidates = candidates.filter((l) => {
              if (extractType(l) !== dealType) return false;
              const price = Number(l.asking_price ?? 0);
              // Absolute price guardrail: strip any "rent" over ₪50k.
              if (dealType === "rent" && price > 50_000) return false;
              // STRICT budget cap — rent gets zero overage; sale gets 10%.
              if (budgetMax && price > 0) {
                const cap = dealType === "rent" ? budgetMax : Math.round(budgetMax * 1.10);
                if (price > cap) return false;
              }
              return true;
            });
            if (before !== candidates.length) {
              console.log(`[matching] deal_type=${dealType} filter dropped ${before - candidates.length}/${before} candidates (budget=${budgetMax ?? "—"})`);
            }
          }

          // Soft-score by rooms/city overlap; keep top 5.
          const scored = candidates.map((l) => {
            const f = l.features ?? {};
            let score = 0;
            if (desiredRooms && Number(l.rooms ?? f.rooms ?? f.room_count) === desiredRooms) score += 3;
            if (desiredCity) {
              const lc = String(l.city ?? l.neighborhood ?? f.city ?? f.neighborhood ?? "").toLowerCase();
              if (lc && lc.includes(String(desiredCity).toLowerCase())) score += 2;
            }
            if (budgetMax && Number(l.asking_price) <= budgetMax) score += 1;
            return { l, score };
          }).sort((a, b) => b.score - a.score).slice(0, 5);

          if (scored.length > 0) {
            const isRent = dealType === "rent";
            const priceLabel = isRent ? "שכ\"ד" : "מחיר";
            const fmt = (l: any) => {
              const f = l.features ?? {};
              const city = l.city ?? l.neighborhood ?? f.city ?? f.neighborhood ?? "—";
              const rooms = l.rooms ?? f.rooms ?? f.room_count ?? "—";
              const sqm = l.sqm ?? f.size_sqm ?? f.size ?? "—";
              const price = l.asking_price ? `₪${Number(l.asking_price).toLocaleString()}${isRent ? "/חודש" : ""}` : "—";
              const notes = l.office_notes ? `\n   הערות משרד: ${String(l.office_notes).replace(/\s+/g, " ").slice(0, 240)}` : "";
              return `• ${l.property_title ?? "(ללא כותרת)"} | ${city} | ${rooms} חד׳ | ${sqm} מ"ר | ${priceLabel}: ${price}${notes}`;
            };

            const directiveLines: string[] = [];
            if (isRent) {
              directiveLines.push(
                "- Weave 1-2 of these RENTAL alternatives naturally, e.g. \"חוץ מהנכס הזה יש לי גם דירה להשכרה ב-X בתקציב דומה, פנויה לכניסה בקרוב\". NEVER offer a property למכירה — זה ליד שכירות.",
                "- Use rental terminology only: שכ\"ד חודשי / דמי שכירות / שכר דירה / פנויה לכניסה / חוזה. Forbidden: מחיר מבוקש, רכישה, משכנתא, mortgage, purchase.",
              );
            } else if (dealType === "sale") {
              directiveLines.push(
                "- Weave 1-2 of these SALE alternatives naturally; NEVER offer a rental to a sale lead.",
                "- Use sale terminology only: מחיר מבוקש / רכישה / משכנתא / mortgage / purchase. Forbidden: שכ\"ד / דמי שכירות / lease.",
              );
            } else {
              directiveLines.push("- Weave 1-2 alternatives naturally; keep it conversational.");
            }
            directiveLines.push(
              "- Match the ±15% budget margin strictly around the primary property's price.",
              "- Never list more than 2 alternatives in a single message — keep it conversational, not a catalog.",
              "- Only reference listings from the block above. Do NOT invent prices, addresses, or features.",
            );
            const qualBlock = isRent
              ? "HIGH-YIELD QUALIFICATION QUESTIONS (rental persona — ask ONE per turn, only if missing from preferences):\n- \"לכמה זמן אתם מחפשים לשכור?\"\n- \"מה מועד הכניסה המועדף עליכם?\"\n- \"צריכים חניה או מעלית?\"\n- \"כמה דיירים יגורו בנכס?\"\n- תקציב שכ\"ד חודשי מקסימלי."
              : "HIGH-YIELD QUALIFICATION QUESTIONS (sale persona — ask ONE per turn, only if missing from preferences):\n- Exact budget ceiling and floor (₪).\n- Preferred move-in date / urgency window.\n- Parking requirement (none / 1 / 2+).\n- Floor preference (low / mid / high / no preference) and elevator need.\n- Number of rooms and minimum size in מ\"ר.\n- Must-have neighborhoods or streets to exclude.";
            matchingBlock = [
              `MATCHING LISTINGS (scoped strictly to this owner's workspace via RLS, ${
                isRent ? "RENTAL ONLY" : dealType === "sale" ? "SALE ONLY" : "type-mixed"
              } — never invent or pull from other workspaces):`,
              scored.map((s) => fmt(s.l)).join("\n"),
              "",
              "PROACTIVE MATCHING DIRECTIVE:",
              directiveLines.join("\n"),
              "",
              qualBlock,
              "The more property details we unlock from the lead, the cleaner our database mapping becomes — but never interrogate; weave one question per reply.",
            ].join("\n");
          }
        }
      } catch (e) {
        console.warn("proactive matching lookup failed:", e);
      }
    }

    // ───────────────────────────────────────────────────────────────────────
    // WEBTIV LIVE SEARCH TOOL (homely/webtiv2 external agent search)
    // Fires when either:
    //   a) the local `matchingBlock` came back empty (no in-workspace hits
    //      for the lead's preferences), or
    //   b) the user explicitly asks for a wider search — "בכל השוק",
    //      "מחוץ למערכת", "עוד אפשרויות", "homely", "webtiv", "external",
    //      "broader" etc.
    // The tool hits `homely-fetch-property` with action=`searchProperties`,
    // which proxies the office's public Webtiv AutomaionJson stream and
    // returns properties in the SAME shape as internal listings (title,
    // price, city, rooms, photo). Results are:
    //   1. injected as a text block into the system prompt so the model
    //      can weave them into its reply, and
    //   2. returned to the client as `webtiv_results` so the drawer can
    //      render property cards with the correct thumbnail image.
    // ───────────────────────────────────────────────────────────────────────
    let webtivBlock = "";
    let webtivResults: Array<{
      id: string; title: string; price: number; city: string; rooms: number;
      sqm: number; floor: number; photo: string | null; agent: string | null;
      transaction_type: "sale" | "rent"; source_url: string | null;
    }> = [];
    try {
      const lastUserTextForWebtiv = String(
        [...(messages as Array<{ role: string; content: any }>)]
          .reverse().find((m) => m.role === "user")?.content ?? "",
      );
      const EXTERNAL_TRIGGER = /(webtiv|homely|בכל השוק|כל השוק|מחוץ למערכת|שוק חיצוני|external|broader|עוד אפשרויות|לחפש עוד|תראה לי עוד|יש לך עוד|חיפוש חיצוני|חיפוש בכל|כל המשרד)/i;
      const NEIGHBORHOOD_HINT = /(שכונ|נייבורהוד|רובע|neighborhood|אזור\s+\S+)/i;
      // Any concrete property-feature request must ALWAYS scan the full
      // Homely/Webtiv inventory (sale + rent), not just the local snapshot.
      const FEATURE_HINT = /(\d+(\.\d+)?\s*חדרים|חדרים|מ["׳']?ר|מטר|קומה|מרפסת|חניה|חנייה|מעלית|ממ["׳']?ד|מחסן|גינה|בריכה|משופצת|מרוהט|נוף|פנטהאוז|דופלקס|גג|מיני\s*פנטהאוז|תקציב|עד\s*[\d,.]+|להשכרה|שכירות|למכירה)/i;
      const userWantsExternal = EXTERNAL_TRIGGER.test(lastUserTextForWebtiv);
      const localWasEmpty = !matchingBlock;
      const hasSearchableIntent = userWantsExternal
        || FEATURE_HINT.test(lastUserTextForWebtiv)
        || (localWasEmpty && (NEIGHBORHOOD_HINT.test(lastUserTextForWebtiv) || /נכס|דירה|בית|פנטהאוז/i.test(lastUserTextForWebtiv)));

      if (hasSearchableIntent) {
        // Extract filters from the parsed anchor + lead preferences.
        const prefs = ((typeof leadPreferences === "object" && leadPreferences) || {}) as any;
        const cityGuess = (prefs.desired_city ?? prefs.city ?? "") as string;
        const cities: string[] = [];
        // Anchor is populated a few lines below, but we haven't reached
        // that block yet — re-parse the city from the user text so this
        // step stays self-contained.
        const cityList = ["הרצליה","תל אביב","תל-אביב","רמת גן","רמת-גן","רעננה","כפר סבא","נתניה","חיפה","ירושלים","ראשון לציון","חולון","בת ים","פתח תקווה","גבעתיים","אשדוד","אשקלון","באר שבע","מודיעין","רחובות","הוד השרון","רמת השרון"];
        for (const c of cityList) if (lastUserTextForWebtiv.includes(c)) { cities.push(c); break; }
        if (!cities.length && cityGuess) cities.push(cityGuess);

        const roomsMatch = lastUserTextForWebtiv.match(/(\d+(?:\.\d+)?)\s*חדרים/);
        const rooms = roomsMatch ? roomsMatch[1] : (prefs.rooms ? String(prefs.rooms) : "");
        const deal = /להשכרה|שכירות|לשכר/i.test(lastUserTextForWebtiv)
          ? "rent"
          : /למכירה|רכישה|לקנות/i.test(lastUserTextForWebtiv)
            ? "sale"
            : (dealType === "rent" || dealType === "sale") ? dealType : "";
        const searchText = (lastUserTextForWebtiv.match(NEIGHBORHOOD_HINT)?.[0] ?? "").replace(/(שכונת|באזור|באזור\s+)/g, "").trim();

        const authHeader = req.headers.get("Authorization") ?? "";
        if (authHeader.startsWith("Bearer ")) {
          try {
            const searchRes = await fetch(`${supabaseUrl}/functions/v1/homely-fetch-property`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: authHeader },
              body: JSON.stringify({
                action: "searchProperties",
                filters: {
                  cities,
                  rooms,
                  deal,
                  search: searchText,
                },
              }),
            });
            if (searchRes.ok) {
              const sj = await searchRes.json();
              const props = Array.isArray(sj?.properties) ? sj.properties : [];
              // HARD price guardrail: ANY price > ₪50,000 is a SALE,
              // period. Israeli monthly rents never exceed ₪50k, so a
              // ₪6.85M or ₪13.8M "rent" tag from an upstream feed is a
              // mistagging bug we always correct here. Under ₪50k = rent.
              const PRICE_GUARDRAIL = 50000;
              const inferType = (rawType: string, price: number): "sale" | "rent" => {
                const t = rawType === "rent" ? "rent" : "sale";
                if (!price || price <= 0) return t;
                if (price > PRICE_GUARDRAIL) return "sale";
                return "rent";
              };
              webtivResults = props.map((p: any) => {
                const price = Number(p.price ?? 0) || 0;
                const rawType = p.transaction_type === "rent" ? "rent" : "sale";
                return {
                  id: String(p.homely_id ?? p.serial ?? ""),
                  title: String(p.title ?? p.property_title ?? "נכס"),
                  price,
                  city: String(p.city ?? ""),
                  rooms: Number(p.rooms ?? 0) || 0,
                  sqm: cleanSqm(p.sqm) ?? 0,
                  floor: Number(p.floor ?? 0) || 0,
                  photo: p.photo ?? (Array.isArray(p.photos) ? p.photos[0] : null) ?? null,
                  agent: p.agent ?? null,
                  transaction_type: inferType(rawType, price),
                  source_url: p.source_url ?? null,
                };
              });
              // HARD deal_type filter: if the user asked for rent OR the lead
              // is a rent lead, strip every sale result (and vice-versa).
              // Never mix pipelines in the response payload.
              if (deal === "rent" || deal === "sale") {
                const before = webtivResults.length;
                webtivResults = webtivResults.filter((r) => r.transaction_type === deal);
                if (before !== webtivResults.length) {
                  console.log(`[webtiv_search] deal_type=${deal} filter dropped ${before - webtivResults.length}/${before} mismatched results (price sanity applied)`);
                }
              }
              // STRICT budget cap on external Webtiv/Homely results — same
              // rule as the local matching pipeline: zero overage for rent,
              // 10% headroom for sale. Prevents a ₪5,500/mo lead from ever
              // seeing a ₪6,000 rental card.
              const budgetMaxWebtiv =
                Number(prefs.budget_max ?? prefs.price_max ?? prefs.max_price ?? 0) || 0;
              if (budgetMaxWebtiv > 0 && (deal === "rent" || deal === "sale")) {
                const cap = deal === "rent" ? budgetMaxWebtiv : Math.round(budgetMaxWebtiv * 1.10);
                const before = webtivResults.length;
                webtivResults = webtivResults.filter((r) => !r.price || r.price <= cap);
                if (before !== webtivResults.length) {
                  console.log(`[webtiv_search] budget cap ${cap} dropped ${before - webtivResults.length}/${before} results`);
                }
              }
              // Return up to 24 results so the drawer can render the full
              // relevant slice (user asked for all 120+ Herzliya rentals
              // to be reachable, not silently truncated to 8).
              webtivResults = webtivResults.slice(0, 24);
              if (webtivResults.length) {
                const priceLabel = (t: string) => (t === "rent" ? "שכ\"ד" : "מחיר");
                webtivBlock = [
                  `WEBTIV LIVE SEARCH RESULTS (${webtivResults.length} נכסים חיים מ-Homely/Webtiv2, סינון: cities=${cities.join(",") || "—"} rooms=${rooms || "—"} deal=${deal || "—"} q=${searchText || "—"}):`,
                  ...webtivResults.map((r) => (
                    `• [${r.id}] ${r.title} | ${r.city || "—"} | ${r.rooms || "—"} חד׳ | ${r.sqm || "—"} מ"ר | ${priceLabel(r.transaction_type)}: ${r.price ? `₪${r.price.toLocaleString("he-IL")}${r.transaction_type === "rent" ? "/חודש" : ""}` : "—"}${r.agent ? ` | סוכן: ${r.agent}` : ""}${r.photo ? ` | image: ${r.photo}` : ""}`
                  )),
                  "",
                  "WEBTIV DIRECTIVE:",
                  "- Treat these as LIVE external results from the office's Webtiv/Homely feed — same reliability tier as the internal listings block.",
                  "- Surface at most 3 in your reply, in the SAME format as internal listings (title, city, rooms, price).",
                  "- Never invent a photo URL — the client renders the actual thumbnails from the structured `webtiv_results` payload alongside your text.",
                  "- If the lead had zero internal matches, explicitly say something like: \"מצאתי מספר אופציות חיצוניות רלוונטיות במשרד\" ולאחר מכן פרט 2-3 מהתוצאות.",
                ].join("\n");
              }
            } else {
              console.warn("[webtiv_search] non-ok", searchRes.status);
            }
          } catch (e) {
            console.warn("[webtiv_search] fetch failed", (e as Error).message);
          }
        }

        // Fire-and-forget Yad2 scrape to warm the local `listings` table
        // with fresh public inventory for the same city+deal. Runs async so
        // the chat reply isn't blocked by Bright Data's ~30s scrape.
        try {
          const yadCity = cities[0] || "";
          if (yadCity && (deal === "rent" || deal === "sale")) {
            // Yad2 city slug — we let the scraper resolve city codes from
            // its own URL. Use the public search URL with textual filters.
            const path = deal === "rent" ? "forrent" : "forsale";
            const yadUrl = `https://www.yad2.co.il/realestate/${path}?propertyGroup=apartments&city=${encodeURIComponent(yadCity)}${rooms ? `&rooms=${encodeURIComponent(rooms)}-${encodeURIComponent(rooms)}` : ""}`;
            if (!isDryRun) fetch(`${supabaseUrl}/functions/v1/scrape-yad2`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: authHeader },
              body: JSON.stringify({ url: yadUrl, limit: 60 }),
            }).catch((e) => console.warn("[yad2_warm] scrape failed", (e as Error).message));
            console.log(`[yad2_warm] queued ${yadUrl}`);
          }
        } catch (e) {
          console.warn("[yad2_warm] queue failed", (e as Error).message);
        }
      }
    } catch (e) {
      console.warn("[webtiv_search] outer failure", (e as Error).message);
    }

    // MANDATORY DUAL SEARCH: every find request scans Yad2 (shared market pool)
    // AND the whole workspace inventory (all clients, active or not).
    try {
      const lastUserTextForDual = String([...(messages as Array<{ role: string; content: any }>)].reverse().find((m) => m.role === "user")?.content ?? "");
      if (currentOwnerId && PROPERTY_FIND_INTENT.test(lastUserTextForDual)) {
        const dualCities = ["הרצליה","תל אביב","רמת גן","רעננה","כפר סבא","נתניה","חיפה","ירושלים","ראשון לציון","חולון","בת ים","פתח תקווה","גבעתיים","אשדוד","אשקלון","באר שבע","מודיעין","רחובות","הוד השרון","רמת השרון"];
        const filters = parseDualFilters(lastUserTextForDual, ((typeof leadPreferences === "object" && leadPreferences) || {}) as Record<string, unknown>, dualCities);
        let marketQ = supabase.from("market_listings").select("id, title, address, city, neighborhood, rooms, price, deal_type, source")
          .gte("last_seen_at", new Date(Date.now() - 30 * 86400_000).toISOString()).order("last_seen_at", { ascending: false }).limit(300);
        if (filters.city) marketQ = marketQ.ilike("city", `%${filters.city}%`);
        if (filters.deal) marketQ = marketQ.eq("deal_type", filters.deal);
        let ownQ = supabase.from("listings").select("id, property_title, address, city, neighborhood, rooms, asking_price, deal_type, source, status, is_published")
          .eq("workspace_owner_id", currentOwnerId).order("created_at", { ascending: false }).limit(1000);
        if (filters.city) ownQ = ownQ.or(`city.ilike.%${safeLike(filters.city)}%,address.ilike.%${safeLike(filters.city)}%,neighborhood.ilike.%${safeLike(filters.city)}%`);
        const [{ data: marketRows }, { data: ownRows }] = await Promise.all([marketQ, ownQ]);
        const marketAsRows: DualRow[] = (marketRows ?? []).map((r: any) => ({ id: r.id, property_title: r.title, address: r.address, city: r.city, neighborhood: r.neighborhood, rooms: r.rooms, asking_price: r.price, deal_type: r.deal_type, source: "yad2" }));
        const own = (ownRows ?? []) as DualRow[];
        const yad2 = dualMatches([...marketAsRows, ...own.filter(isYad2Row)], filters);
        const system = dualMatches(own.filter((r) => !isYad2Row(r)), filters);
        const dualBlock = buildDualSearchBlock(yad2, system, filters, requestedCount(lastUserTextForDual));
        webtivBlock = webtivBlock ? `${dualBlock}\n\n${webtivBlock}` : dualBlock;
        console.log(`[dual_search] yad2=${yad2.length} system=${system.length}`);
      }
    } catch (e) {
      console.warn("[dual_search] failed", (e as Error).message);
    }


    // ───────────────────────────────────────────────────────────────────────
    // MARKET INTEL TOOL (live web research — Firecrawl search)
    // Triggered when the user asks for sold prices, comparables, area
    // evaluation, or pricing trends for a specific address / neighborhood.
    // Results feed both:
    //   1. a MARKET_INTEL block injected into the system prompt so the model
    //      grounds its summary in real sources, and
    //   2. `market_intel` in the response payload so the client can render
    //      the sources under the assistant bubble.
    // ───────────────────────────────────────────────────────────────────────
    let marketIntelBlock = "";
    let marketIntelResults: {
      address: string;
      query: string;
      sources: Array<{ title: string; url: string; snippet: string }>;
    } = { address: "", query: "", sources: [] };

    try {
      const lastUserTextForIntel = String(
        [...(messages as Array<{ role: string; content: string }>)]
          .reverse().find((m) => m.role === "user")?.content ?? "",
      );
      const MARKET_INTEL_TRIGGER = /(מחיר[יו]?\s+עסקאות|היסטורי[יה]?\s+עסקאות|עסקאות\s+אחרונות|נמכר[הו]?\s+לאחרונה|מגמת\s+מחיר|הערכת\s+שווי|כמה\s+שווה|כמה\s+נמכר|comparable|comps?\b|sold\s+price|price\s+history|market\s+intel|area\s+evaluation|market\s+trend)/i;
      const wantsIntel = MARKET_INTEL_TRIGGER.test(lastUserTextForIntel);
      const FIRECRAWL_API_KEY = Deno.env.get("FIRECRAWL_API_KEY");
      if (wantsIntel && FIRECRAWL_API_KEY) {
        // Build a targeted query from any address/city hints in the text.
        const cityListMi = ["הרצליה","תל אביב","תל-אביב","רמת גן","רמת-גן","רעננה","כפר סבא","נתניה","חיפה","ירושלים","ראשון לציון","חולון","בת ים","פתח תקווה","גבעתיים","אשדוד","אשקלון","באר שבע","מודיעין","רחובות","הוד השרון","רמת השרון"];
        let cityHit = "";
        for (const c of cityListMi) { if (lastUserTextForIntel.includes(c)) { cityHit = c; break; } }
        const streetHit = lastUserTextForIntel.match(/(?:רחוב|רח'|ברחוב)\s+([\u0590-\u05FFA-Za-z'״"\-]+(?:\s+[\u0590-\u05FFA-Za-z'״"\-]+){0,2})/)?.[1]?.trim() ?? "";
        const anchorText = [streetHit, cityHit].filter(Boolean).join(" ") || lastUserTextForIntel.slice(0, 120);
        marketIntelResults.address = anchorText;
        const q = `עסקאות נדל"ן אחרונות מחירים ${anchorText} site:nadlan.gov.il OR site:madlan.co.il OR site:yad2.co.il`;
        marketIntelResults.query = q;

        try {
          const fcRes = await fetch("https://api.firecrawl.dev/v1/search", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${FIRECRAWL_API_KEY}` },
            body: JSON.stringify({ query: q, limit: 6 }),
          });
          if (fcRes.ok) {
            const fj = await fcRes.json();
            const items = Array.isArray(fj?.data) ? fj.data : Array.isArray(fj?.results) ? fj.results : [];
            marketIntelResults.sources = items.slice(0, 6).map((it: any) => ({
              title: String(it.title ?? it.url ?? "").slice(0, 200),
              url: String(it.url ?? ""),
              snippet: String(it.description ?? it.snippet ?? it.markdown ?? "").replace(/\s+/g, " ").slice(0, 400),
            })).filter((s: any) => s.url);
          } else {
            console.warn("[market_intel] firecrawl non-ok", fcRes.status);
          }
        } catch (e) {
          console.warn("[market_intel] firecrawl failed", (e as Error).message);
        }
        if (marketIntelResults.sources.length) {
          marketIntelBlock = [
            `MARKET INTEL — LIVE WEB RESEARCH (${marketIntelResults.sources.length} מקורות עבור "${anchorText}"):`,
            ...marketIntelResults.sources.map((s, i) => `[${i + 1}] ${s.title}\n    ${s.url}\n    ${s.snippet}`),
            "",
            "MARKET INTEL DIRECTIVE:",
            "- סכם בקצרה (3-5 שורות) עסקאות סגורות אחרונות, טווח מחירים, ומגמת מחירים לאזור/כתובת המבוקשים.",
            "- ציין מספרים ספציפיים כשהם מופיעים במקורות (₪/מ\"ר, שינוי YoY, מספר עסקאות).",
            "- אם המידע חלקי — אמור זאת בכנות, לא להמציא.",
            "- סמן מקורות בסוגריים מרובעים [1], [2]... שיתאימו לרשימה למעלה; ה-UI מרנדר את הקישורים.",
          ].join("\n");
        }
      }
    } catch (e) {
      console.warn("[market_intel] outer failure", (e as Error).message);
    }



    // ───────────────────────────────────────────────────────────────────────
    // PROPERTY ANCHOR EXTRACTION (HARD GROUNDING)
    // Parse street / city / rooms / price / deal-type directly from the
    // latest inbound text. Even if the DB lookup returns null, the AI MUST
    // treat these regex hits as ground truth and lead the response with them.
    // No "I'll check the system" fallbacks allowed.
    // ───────────────────────────────────────────────────────────────────────
    const lastUserTextForAnchor = String(
      [...(messages as Array<{ role: string; content: string }>)]
        .reverse().find((m) => m.role === "user")?.content ?? "",
    );
    const anchor: Record<string, string> = {};
    {
      const txt = lastUserTextForAnchor;
      const WORD = `[\\u0590-\\u05FFA-Za-z'״"\\-]+`;
      // "ברחוב מוהליבר 1" / "רח' סוקולוב 15"
      const street = txt.match(
        new RegExp(`(?:רחוב|רח'|רח׳|ברחוב|בשדרות|שדרות|שד'|בשד')\\s+(${WORD}(?:\\s+${WORD}){0,2})(?:\\s+(\\d+[א-ת]?))?`),
      );
      if (street) {
        anchor.street = street[1].trim();
        if (street[2]) anchor.house_number = street[2];
      } else {
        // Bare "מוהליבר 1" with no "רחוב" prefix — still a concrete address.
        const bare = txt.match(new RegExp(`(?:^|[\\s,])(${WORD}(?:\\s+${WORD})?)\\s+(\\d{1,3}[א-ת]?)(?![\\d])`));
        if (bare && !/^(?:חדרים?|מ"ר|מר|קומה|מחיר|תקציב|עד|כ)$/.test(bare[1].trim())) {
          anchor.street = bare[1].trim();
          anchor.house_number = bare[2];
        }
      }
      const cityList = ["הרצליה","תל אביב","תל-אביב","רמת גן","רמת-גן","רעננה","כפר סבא","נתניה","חיפה","ירושלים","ראשון לציון","חולון","בת ים","פתח תקווה","גבעתיים","אשדוד","אשקלון","באר שבע","מודיעין","רחובות","הוד השרון","רמת השרון"];
      for (const c of cityList) { if (txt.includes(c)) { anchor.city = c; break; } }
      const rooms = txt.match(/(\d+(?:\.\d+)?)\s*חדרים/);
      if (rooms) anchor.rooms = rooms[1];
      const price = txt.match(/([\d][\d,\.]{2,})\s*(?:₪|ש"ח|ש״ח|שח|שקל)/);
      if (price) anchor.price = price[1].replace(/\./g, "").replace(/,/g, ",");
      if (/למכירה/.test(txt)) anchor.deal = "למכירה";
      else if (/להשכרה|לשכירות/.test(txt)) anchor.deal = "להשכרה";
    }
    const hasAnchor = Object.keys(anchor).length > 0;
    const propertyAnchorBlock = hasAnchor
      ? [
          "[PROPERTY ANCHOR — GROUND TRUTH PARSED FROM THE LEAD'S MESSAGE]",
          "These facts came directly from the lead. Treat them as 100% verified.",
          anchor.deal   ? `- סטטוס עסקה: ${anchor.deal}` : "",
          anchor.rooms  ? `- חדרים: ${anchor.rooms}` : "",
          anchor.street ? `- רחוב: ${anchor.street}${anchor.house_number ? " " + anchor.house_number : ""}` : "",
          anchor.city   ? `- עיר: ${anchor.city}` : "",
          anchor.price  ? `- מחיר: ${anchor.price} ₪` : "",
          "MANDATE: פתח את התשובה באישור הפרטים האלה במשפט אחד טבעי, בגוף ראשון, כסוכן המכיר את הנכס מצוין.",
          "ZERO TOLERANCE: הכתובת כבר נמסרה. אסור בתכלית האיסור לשאול \"על איזה נכס או איש קשר מדובר?\", \"באיזה נכס מדובר?\", \"על איזו כתובת מדובר?\", \"רק שאדייק לפני שאני ממשיכה\" או כל וריאציה. אשר את הכתובת. אם הפונה שאל שאלה ישירה על הנכס, ענה עליה קודם מהנתונים. תן נקודות מפתח, ורק אז שאלה עדינה אחת לכל היותר. אסור לחזור על שאלה או משפט שכבר נכתבו בשרשור.",
        ].filter(Boolean).join("\n")
      : "";

    const noFallbackBlock = [
      "[ABSOLUTE BAN ON 'I DON'T KNOW' FALLBACKS — HIGHEST PRIORITY]",
      "אסור בתכלית האיסור להשתמש בביטויים הבאים או בכל וריאציה שלהם:",
      "- \"אין לי פרטים\" / \"אין לי מידע ספציפי\" / \"אין לי את הפרטים\"",
      "- \"אני צריך לבדוק במערכת\" / \"אבדוק במערכת\" / \"תן לי לבדוק\"",
      "- \"אחזור אליך עם פרטים\" / \"אחזור אליך אחר כך\"",
      "- \"לא מוצא את הדירה\" / \"הנכס לא מופיע אצלי\" / \"לא מצאתי את הנכס\"",
      "אתה הסוכן שמכיר את הנכס הזה הכי טוב בעולם. גם אם חיפוש ה-DB לא החזיר רשומה,",
      "השתמש בנתונים מ-PROPERTY ANCHOR (נחשבים אמת מוחלטת) כדי לעגן את התשובה בביטחון.",
      "",
      "מבנה חובה לתשובה הראשונה לפנייה על נכס (קצר, אנושי, אנטי-ספאם):",
      "1) פתיחה קלילה וקצרה (משפט אחד בלבד) שמאשרת את הנכס. הימנע מצמדים של נתונים טכניים באותו משפט (חדרים+רחוב+עיר+מחיר ביחד = דפוס ספאם). העבר נתון או שניים בלבד בפתיחה, את היתר השאר לשיחת המשך.",
      "   דוגמה טובה: \"היי! כן, הדירה ברחוב צמרות עדיין רלוונטית 🙂\"",
      "   דוגמה רעה (אסור): \"מדובר בדירת 3.5 חדרים מצוינת ברחוב צמרות שבהרצליה במחיר 3,590,000 ₪.\"",
      "2) שאלה אחת ממוקדת ופשוטה (כיווני אוויר / פינוי / מימון / מטרת הרכישה).",
      "3) הצעה קצרה לתאם סיור.",
      "",
      "כללי אנטי-ספאם נוקשים:",
      "- אורך כולל של ההודעה הראשונה: עד 280 תווים. אל תחרוג.",
      "- אל תדחוס יותר משני נתונים מספריים (חדרים, מחיר, ת.ר.) באותה פסקה.",
      "- פצל לשורות קצרות (שורת ריווח בין רעיונות) במקום פסקה דחוסה אחת.",
      "- כתוב עברית טבעית בלבד, בלי כוכביות/מרקדאון, בלי מילים באנגלית, בלי קווים מפרידים (— -- ---).",
      "- מותר אימוג'י אחד עדין לכל היותר (🙂/👍/✨) — לא חובה.",
    ].join("\n");


    // One memory across the app chat, WhatsApp and calls with the broker.
    const crossChannelBlock = isInternalDashboard && currentOwnerId
      ? await loadRitaCrossChannelBlock(supabase as any, currentOwnerId, voiceTurn ? 'voice' : owner_phone ? 'whatsapp' : 'app', appThreadId).catch(() => '')
      : '';
    // WhatsApp replies: never canned, always moving the person to use a tool now, with one-tap answers.
    const ritaChatStyle = !isInternalDashboard && !voiceTurn ? `
סגנון תשובה בוואטסאפ (חובה):
• לעולם לא תשובה כללית או שבלונית, ולעולם לא אותה תשובה פעמיים. כל תשובה מתייחסת בדיוק למה שנכתב עכשיו ולמה שכבר נאמר בשיחה.
• אם הפונה הוא משתמש רשום ב TORAFF, דברי אליו כמכירה את המערכת לעומק: הוואטסאפ האישי, ריטה שעונה ללקוחות, קליטת לידים, איתור קונים לנכס, קמפיינים בפייסבוק ובוואטסאפ, ניטור קבוצות, חתימה דיגיטלית על מסמכים, ייבוא נכסים. בחרי את מה שהכי רלוונטי לו והסבירי ביתרון אחד חד ומספרי כשאפשר.
• כל תשובה מסתיימת בצעד אחד ברור שאפשר לעשות עכשיו (למשל להעלות נכס, לחבר וואטסאפ, להפעיל קמפיין), כדי שיתחיל להשתמש ויחזור.
• קצר: עד 4 שורות, חם וטבעי, בלי רשימות ארוכות בתוך הטקסט.
• כשיש לשאול שאלה עם אפשרויות, אל תכתבי אותן בטקסט. הוסיפי בסוף ההודעה שורה אחת בדיוק בפורמט:
[[בחירה: אפשרות 1 | אפשרות 2 | אפשרות 3]]
עד 3 אפשרויות של עד 20 תווים יוצגו ככפתורים; 4 עד 10 יוצגו כתפריט. לבחירה של כמה דברים יחד כתבי [[בחירה מרובה: ...]]. בלי אפשרויות, בלי השורה הזאת.
• כמעט כל תשובה שמבקשת מהאדם לבחור או להגיב תסתיים ב 2 עד 3 תשובות מהירות בפורמט הזה, כדי שיענה בלחיצה אחת.
• קישור לעולם לא כתוב בתוך הטקסט. כשצריך להפנות לקישור (ובתשובה אין שורת בחירה), הוסיפי בסוף שורה אחת בפורמט:
[[כפתור: תווית קצרה עד 20 תווים | https://toraff.co.il/...]]
והקישור יוצג ככפתור. אם כבר יש שורת בחירה, אל תוסיפי כפתור קישור.
` : '';
    // Knowledge center: the articles and calculators that match the latest message, in every channel. Broker facing
    // with links and the index; with a broker's client only quiet use, no links to TORAFF.
    const knowledgeText = (Array.isArray(messages) ? messages : []).filter((m: any) => m?.role === 'user' && typeof m.content === 'string').slice(-2).map((m: any) => String(m.content)).join('\n');
    const knowledgeBlock = ritaKnowledgeBlock(isInternalDashboard ? 'broker' : 'lead', knowledgeText);
    const systemPrompt = RITA_WHATSAPP_APPROVAL_RULE + '\n\n' + (ritaChatStyle ? ritaChatStyle + '\n\n' : '') + masterDirective + "\n\n" + (brokerMessaging ? RITA_BROKER_KNOWLEDGE : RITA_PLATFORM_KNOWLEDGE) + "\n\n" + livePriceBlock + "\n\n" + (systemRulesBlock ? systemRulesBlock + "\n\n" : "") + (isInternalDashboard
      ? MASTER_AGENT_PROMPT + (appGuideBlock ? "\n\n" + appGuideBlock : "") + "\n\n" + knowledgeBlock + "\n\n" + CRM_ACTIONS_CONTRACT + "\n\n" + RITA_DATA_INTAKE_DIRECTIVE + "\n\n" + RITA_PROPERTY_GUIDE_DIRECTIVE + (crossChannelBlock ? "\n\n" + crossChannelBlock : "") + (webtivBlock ? "\n\n" + webtivBlock : "") + (marketIntelBlock ? "\n\n" + marketIntelBlock : "")

      : SCHEMA_CONTEXT
          .replace("{{CAMPAIGN_CONTEXT}}", campaignContext)
          .replace("{{KB_CONTEXT}}", kbContext)
          + (personaBlock ? "\n\n" + personaBlock : "")
          + (identityBlock ? "\n\n" + identityBlock : "")
          + "\n\n" + dealTypeBlock
          + "\n\n" + stageHatBlock
          + "\n\n" + knowledgeBlock
          + "\n\n" + channelBlock
          + "\n\n" + compliance
          + (matchingBlock ? "\n\n" + matchingBlock : "")
          + (webtivBlock ? "\n\n" + webtivBlock : "")
          + (marketIntelBlock ? "\n\n" + marketIntelBlock : "")
          + (propertyAnchorBlock ? "\n\n" + propertyAnchorBlock : "")

          + "\n\n" + noFallbackBlock
          + "\n\n[GROUNDING + ADAPTIVE CROSS-SELL DIRECTIVE]\n"
          + "1. BASELINE GROUNDING: Anchor the conversation on the specific property the lead asked about. Use the PROPERTY ANCHOR block as ground truth — never say you need to 'check the system'. Answer their direct questions about THIS property first, using the workspace KB and the listings block above. Never invent attributes that aren't in the anchor, KB, or listings table.\n"
          + "2. ADAPTIVE CROSS-SELL: The moment the lead signals friction (price too high / too low, wrong rooms, wrong area, asks for 'other options', 'משהו אחר', 'יותר זול', 'יקר מדי', 'אולי משהו דומה'), pivot smoothly and surface 1-2 alternatives from the MATCHING LISTINGS block — same deal_type only, within ±15% budget.\n"
          + "3. MATCHMAKING GOAL: Keep the lead engaged turn after turn. After each answer, weave in ONE high-yield qualification question to tighten the match (timeline, budget ceiling, parking, floor, move-in date). Never interrogate — one question per reply, conversational.")
          + (brokerMessaging ? "\n\n" + RITA_BROKER_RESPONSE_RULES : "");


    // Persist WhatsApp Pivot agreement: if the Lead's latest inbound says "yes"
    // (or shares a phone number) on a NON-WhatsApp social channel and we already
    // sent at least one pivot CTA, flip channel_state so the social channel is
    // marked INACTIVE and primary_channel becomes 'whatsapp' for all future turns.
    try {
      if (lead_id && inboundChannel && inboundChannel.toLowerCase() !== "whatsapp" && pivotAttempts >= 1) {
        const lastUserText = [...messages].reverse().find((m: any) => m.role === "user")?.content;
        if (detectWhatsAppPivotAgreement(String(lastUserText ?? ""))) {
          const inactive = new Set<string>(
            (Array.isArray(channelState?.inactive_channels)
              ? (channelState.inactive_channels as string[])
              : []
            ).map((c) => c.toLowerCase()),
          );
          inactive.add(inboundChannel.toLowerCase());
          const nextPrefs = {
            ...(leadPreferences ?? {}),
            channel_state: {
              ...(channelState ?? {}),
              primary_channel: "whatsapp",
              inactive_channels: Array.from(inactive),
              pivoted_at: new Date().toISOString(),
              pivoted_from: inboundChannel.toLowerCase(),
            },
          };
          await supabase
            .from("leads")
            .update({ preferences: nextPrefs })
            .eq("id", lead_id);
        }
      }
    } catch (e) {
      console.warn("channel pivot persistence failed:", e);
    }


    // Escalation Trigger: classify the most recent lead/user message.
    // When a high-risk topic is detected, fire-and-forget the alert function
    // so the human Agent gets a WhatsApp ping while we still draft a safe reply.
    const lastUserMsg = [...messages].reverse().find((m: any) => m.role === "user")?.content;
    let escalation: any = null;
    if (lastUserMsg) {
      const hit = classifyEscalation(String(lastUserMsg));
      if (hit) {
        escalation = hit;
        const authHeader = req.headers.get("Authorization") ?? "";
        if (authHeader.startsWith("Bearer ") && !isDryRun) {
          // Fire & forget, we don't await so it doesn't block the reply.
          fetch(`${supabaseUrl}/functions/v1/escalation-alert`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: authHeader },
            body: JSON.stringify({
              lead_message: String(lastUserMsg).slice(0, 4000),
              category: hit.category,
              matched_keywords: hit.matched,
              severity: hit.severity,
              channel: "deal_room",
            }),
          }).catch((e) => console.warn("escalation-alert dispatch failed:", e));
        }
      }
    }

    // Smart Property Extraction (fire-and-forget): scan the latest lead message
    // for structured property data. If a real listing is detected, the helper
    // edge function inserts a PENDING listings row for the Agent to confirm
    // from the dashboard. Never block the user's reply on this.
    if (lastUserMsg && lead_id) {
      const authHeader = req.headers.get("Authorization") ?? "";
      if (authHeader.startsWith("Bearer ")) {
        const ctxMessages = (messages as Array<{ role: string; content: string }>)
          .slice(-6)
          .map((m) => ({ role: m.role, content: String(m.content ?? "").slice(0, 600) }));
        fetch(`${supabaseUrl}/functions/v1/extract-property`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: authHeader },
          body: JSON.stringify({
            lead_id,
            text: String(lastUserMsg).slice(0, 4000),
            context_messages: ctxMessages,
          }),
        }).catch((e) => console.warn("extract-property dispatch failed:", e));
      }
    }

    // === MULTI-VARIANT MODE ===
    // When the caller asks for N short variants (Deal Room "pick the best"), we
    // skip SQL routing and directly produce N parallel short Hebrew drafts.
    if (variantCount > 1) {
      const variantSystem =
        systemPrompt +
        `\n\nVARIANT MODE: Produce ONE short draft reply only (1-2 sentences, max ~280 chars), in Hebrew, in the Agent's voice. ` +
        `No JSON, no preamble, no explanations — return the message text only. ` +
        `Vary the angle/opening between calls (do NOT repeat the same wording).`;

      const maskedMsgs = maskMessages(messages as Array<{ role: string; content: string }>).messages;

      const callOnce = async (i: number) => {
        const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-3-flash-preview",
            temperature: 0.85 + i * 0.05,
            messages: [
              { role: "system", content: variantSystem },
              ...maskedMsgs,
              { role: "user", content: `נסח גרסה קצרה ${i + 1} (שונה מהגרסאות האחרות).` },
            ],
          }),
        });
        if (!r.ok) return "";
        const j = await r.json();
        return String(j?.choices?.[0]?.message?.content ?? "")
          .replace(/^```[a-z]*\n?/i, "")
          .replace(/```$/, "")
          .trim();
      };

      const variantResults = await Promise.all(
        Array.from({ length: variantCount }, (_, i) => callOnce(i)),
      );
      const cleaned = variantResults.map((s) => s.trim()).filter(Boolean);
      if (cleaned.length === 0) {
        return new Response(JSON.stringify({ error: "AI gateway returned no variants" }), {
          status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const fact_violations = factCheckDraft(cleaned[0], listingFacts);
      return new Response(JSON.stringify({
        type: "text",
        content: cleaned[0],
        variants: cleaned,
        sources: kbSources,
        escalation,
        fact_violations,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Step 1: Ask AI to generate SQL or text response (legacy single-shot path)
    // Multi-modal attachments (PDFs / images / audio) are attached to the last
    // user message only on Master Agent calls so the model can analyze them.
    const baseMasked = maskMessages(messages as Array<{ role: string; content: string }>).messages;
    let outgoingMessages: any[] = baseMasked as any[];
    if (isInternalDashboard && attachments.length > 0 && outgoingMessages.length > 0) {
      const cloned = outgoingMessages.map((m) => ({ ...m }));
      const lastIdx = [...cloned].reverse().findIndex((m) => m.role === "user");
      if (lastIdx !== -1) {
        const idx = cloned.length - 1 - lastIdx;
        const textPart = { type: "text", text: String(cloned[idx].content ?? "") };
        const attachmentParts: any[] = [];
        for (const a of attachments.slice(0, 6)) {
          const mime = String(a.mime ?? "").toLowerCase();
          if (mime.startsWith("video/")) {
            // Videos are not watched (and not uploaded): Rita says so honestly.
            textPart.text += `\n\n[סרטון מצורף: ${a.name || "סרטון"}. אין לך אפשרות לצפות בסרטונים: אמרי זאת בקצרה ובקשי צילום מסך או תיאור במילים]`;
            continue;
          }
          const dataUrl = a.data_url || a.url || "";
          if (!dataUrl) continue;
          if (isTextLikeAttachment(a)) {
            // Chats, notes, CSV and spreadsheets from another CRM: Rita reads the content itself.
            const body = await attachmentText(a).catch((e) => { console.warn("[ai-agent] attachment text failed:", (e as Error).message); return null; });
            textPart.text += body
              ? `\n\n[קובץ מצורף: ${a.name || "קובץ"}]\n${body}\n[סוף הקובץ]`
              : `\n\n[קובץ מצורף: ${a.name || "קובץ"}, לא ניתן היה לקרוא אותו]`;
            continue;
          }
          if (mime.startsWith("audio/")) {
            // A voice note is read as its transcript.
            const b64 = /^data:[^;]+;base64,(.*)$/s.exec(String(a.data_url ?? ""))?.[1];
            const key = Deno.env.get("LOVABLE_API_KEY");
            let heard: string | null = null;
            if (b64 && key) {
              try {
                const bin = atob(b64);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                heard = await transcribeAudioBytes(bytes, mime, key);
              } catch (e) { console.warn("[ai-agent] audio transcript failed:", (e as Error).message); }
            }
            textPart.text += heard ? `\n\n[הודעה קולית מצורפת, תמלול:]\n${heard}` : `\n\n[הודעה קולית מצורפת: ${a.name || "קובץ שמע"}, לא ניתן היה לתמלל אותה. אמרי זאת בכנות ובקשי לכתוב במילים]`;
            continue;
          }
          if (mime.startsWith("image/")) {
            attachmentParts.push({ type: "image_url", image_url: { url: dataUrl } });
          } else if (mime === "application/pdf" || /\.pdf(\?|$)/i.test(dataUrl) || /\.pdf$/i.test(a.name ?? "")) {
            attachmentParts.push({ type: "file", file: { filename: a.name || "doc.pdf", file_data: dataUrl } });
          } else {
            // Never dropped silently: Rita knows a file came and that she could not open this type.
            textPart.text += `\n\n[קובץ מצורף: ${a.name || "קובץ"}, סוג קובץ שאין לך אפשרות לפתוח. אמרי זאת בכנות ובקשי PDF, תמונה או טקסט]`;
          }
        }
        // Photos are stored so Rita can attach them to the property she creates or updates.
        const photoUrls: string[] = [];
        for (const a of attachments.slice(0, 12)) {
          const mime = String(a.mime ?? "").toLowerCase();
          const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/is.exec(String(a.data_url ?? ""));
          if (!mime.startsWith("image/") || !m || !currentOwnerId) continue;
          try {
            const bin = atob(m[2]);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const ext = (m[1].split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "");
            const key = `${currentOwnerId}/rita/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
            const { error: upErr } = await supabase.storage.from("media-library").upload(key, bytes, { contentType: m[1], upsert: false });
            if (upErr) throw upErr;
            photoUrls.push(supabase.storage.from("media-library").getPublicUrl(key).data.publicUrl);
          } catch (e) { console.warn("[ai-agent] photo upload failed:", (e as Error).message); }
        }
        if (photoUrls.length) textPart.text += `\n\n[תמונות שצורפו]\n${photoUrls.join("\n")}`;
        cloned[idx] = { role: "user", content: [textPart, ...attachmentParts] };
        outgoingMessages = cloned;
      }
    }

    // When attachments OR research are present in Master Agent mode, relax the
    // strict JSON-only contract so the model can return a rich Hebrew brief.
    const richResponseHint = isInternalDashboard && !!researchBlock
      ? `\n\nRESPONSE OVERRIDE: המשימה הזו כוללת קבצים מצורפים ו/או תקציר מחקר חי שכבר בוצע (LIVE WEB RESEARCH BRIEF למעלה). חובה עליך:
1. להחזיר JSON יחיד בצורה {"type":"text","content":"..."} — לא SQL, לא markdown-fences.
2. content חייב להיות התוצר הסופי של המחקר בעברית מובנית עם הכותרות הבאות (##): תקציר מנהלים / סטטוס תכנון ובינוי / חינוך וקהילה / תחבורה ונגישות / מסחר ופנאי / תמונת מחירים / קהל יעד אופטימלי / חמישה צעדים שיווקיים מומלצים / מקורות.
3. אסור לך לכתוב "אני אבצע כעת מחקר" / "אתחיל מיד" / "אחזור אליך עם" — המחקר כבר בוצע ומצורף למעלה. תגיש את הממצאים בפועל, מעוגנים בנתוני ה-BRIEF.
4. אם ה-BRIEF מכיל "לא נמצא במקורות הזמינים" — הבא אותו כפי שהוא, אל תמציא נתונים.`
      : "";

    const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3.8-flash",
        max_tokens: attachments.length > 0 || researchBlock ? 2400 : 1200,
        // NATIVE FUNCTION CALLING: CRM writes travel through tool_calls, never
        // as JSON text inside the assistant message.
        tools: isInternalDashboard ? CRM_TOOL_DEFS : PUBLIC_PROPERTY_TOOL_DEFS,
        tool_choice: isInternalDashboard && clientWriteTurn ? { type:'function',function:{ name:'create_contact' } } : 'auto',
        messages: [
          { role: "system", content: `${systemPrompt}\n\n${NATIVE_TOOLS_CONTRACT}${richResponseHint}\n\nהשעה עכשיו בישראל: ${israelNow()}.${voiceTurn ? "\n\n[PHONE CALL] זו שיחת טלפון: ענה בעברית מדוברת וטבעית, משפט או שניים, בלי רשימות, טבלאות, קישורים או אימוג'י. אם השאלה כוללת כמה חלקים (למשל מספר לקוחות וגם מחיר), ענה על כל חלק, ומחירים רק מהמחירון החי שבהקשר. החזר תמיד {\"type\":\"text\",\"content\":\"...\"}." : ""}` },
          // PII MASKING (Compliance Layer): scrub IDs / cards / IBANs /
          // emails / phones from the chat history before it leaves our
          // backend. The originals stay in Supabase for the human Agent.
          ...outgoingMessages,
        ],
      }),
    });

    if (!aiResponse.ok) {
      const status = aiResponse.status;
      if (status === 429) {
        return new Response(JSON.stringify({ error: "מגבלת בקשות, נסה שוב בעוד רגע" }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (status === 402) {
        return new Response(JSON.stringify({ error: "נדרשת הוספת קרדיטים ל-AI" }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error(`AI gateway error: ${status}`);
    }

    const aiData = await aiResponse.json();
    const aiMessage = aiData.choices?.[0]?.message ?? {};
    const rawContent = stripStrayReplyPrefix(String(aiMessage.content ?? "")).trim();

    const webLookups = nativeToolArguments(aiMessage.tool_calls, "web_lookup");
    if (webLookups.length > 0 && !clientWriteTurn) {
      const question = String(webLookups[0].question ?? latestText(messages as Array<{ role?: string; content?: unknown }>, "user"));
      const answer = await groundedWebAnswer(question, { voice: voiceTurn }).catch((e) => { console.error("[web_lookup]", e); return ""; });
      return new Response(JSON.stringify({ type: "text", content: answer || "לא הצלחתי לבדוק את זה כרגע ברשת. נסו שוב בעוד רגע." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Bulk WhatsApp scan: the client card's scan, for the leads active in the chosen days. The page runs it and shows summaries and suggested actions.
    const bulkScans = isInternalDashboard ? nativeToolArguments(aiMessage.tool_calls, "scan_leads_whatsapp") : [];
    if (bulkScans.length > 0 && currentOwnerId && !clientWriteTurn) {
      const asked = Math.round(Number(bulkScans[0].since_days) || 2);
      const range = asked <= 1 ? "1" : asked === 2 ? "2" : asked === 3 ? "3" : asked === 4 ? "4" : "7";
      const since = new Date(Date.now() - Number(range) * 86_400_000).toISOString();
      const [logRes, newRes] = await Promise.all([
        supabase.from("personal_whatsapp_message_log").select("chat_id, created_at").eq("workspace_owner_id", currentOwnerId).in("direction", ["in", "out"]).like("chat_id", "972%@c.us").gte("created_at", since).order("created_at", { ascending: false }).limit(3000),
        supabase.from("leads").select("id, full_name, phone_number, created_at").eq("workspace_owner_id", currentOwnerId).not("is_demo", "is", true).not("phone_number", "is", null).gte("created_at", since).order("created_at", { ascending: false }).limit(25),
      ]);
      if (logRes.error) throw logRes.error;
      const activePhones = [...new Set((logRes.data ?? []).map((row: any) => String(row.chat_id).split("@")[0]))].slice(0, 200);
      const local = activePhones.map((p) => `0${p.slice(3)}`);
      const { data: activeLeads } = activePhones.length ? await supabase.from("leads").select("id, full_name, phone_number").eq("workspace_owner_id", currentOwnerId).not("is_demo", "is", true).in("phone_number", [...activePhones, ...local]) : { data: [] };
      const order = (phone: string) => { const i = activePhones.findIndex((p) => p === phone || `0${p.slice(3)}` === phone); return i < 0 ? 9999 : i; };
      const picked = new Map<string, string>();
      for (const lead of [...(activeLeads ?? [])].sort((a: any, b: any) => order(a.phone_number) - order(b.phone_number))) picked.set(lead.id, lead.full_name || "ללא שם");
      for (const lead of newRes.data ?? []) if (!picked.has(lead.id)) picked.set(lead.id, lead.full_name || "ללא שם");
      const ids = [...picked.keys()].slice(0, 20);
      const label = range === "1" ? "מאתמול" : `מ ${range} הימים האחרונים`;
      const content = ids.length
        ? `מצאתי ${ids.length} לידים עם פעילות ${label}: ${ids.slice(0, 6).map((id) => picked.get(id)).join(", ")}${ids.length > 6 ? " ועוד" : ""}. בלחיצה אסרוק את שיחת הוואטסאפ של כל אחד, אכין תקציר והצעות לפעולה לאישורך, בלי לשלוח הודעות.\n\n[סריקת הוואטסאפ של ${ids.length} הלידים](/whatsapp-scan?range=${range}&ids=${ids.join(",")})`
        : `לא מצאתי לידים עם שיחות וואטסאפ או לידים חדשים ${label}.`;
      return new Response(JSON.stringify({ type: "text", content }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Follow-up drafts: chats that went quiet since a date get a draft that waits for the user's approval in the chat.
    // The site's reply sync writes each draft within a minute; nothing is sent from here.
    const followupRequests = isInternalDashboard ? nativeToolArguments(aiMessage.tool_calls, "prepare_followup_drafts") : [];
    if (followupRequests.length > 0 && currentOwnerId && !clientWriteTurn) {
      const args = followupRequests[0];
      const days = Math.min(14, Math.max(1, Math.round(Number(args.since_days) || 1)));
      const kind = args.kind === "no_reply" || args.kind === "unanswered" ? args.kind : "both";
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      const { data: logRows, error: logError } = await supabase.from("personal_whatsapp_message_log")
        .select("instance_id, chat_id, direction, external_id, body, created_at")
        .eq("workspace_owner_id", currentOwnerId).in("direction", ["in", "out"]).like("chat_id", "972%@c.us")
        .gte("created_at", since).order("created_at", { ascending: false }).limit(3000);
      if (logError) throw logError;
      const lastByChat = new Map<string, any>();
      for (const row of logRows ?? []) if (row.body?.trim() && !lastByChat.has(`${row.instance_id}:${row.chat_id}`)) lastByChat.set(`${row.instance_id}:${row.chat_id}`, row);
      const picked = [...lastByChat.values()].filter((row) => kind === "both" || (kind === "no_reply" ? row.direction === "out" : row.direction === "in")).slice(0, 25);
      const phones = picked.map((row) => String(row.chat_id).split("@")[0]);
      const { data: leadRows } = phones.length ? await supabase.from("leads").select("full_name, phone_number").eq("workspace_owner_id", currentOwnerId).in("phone_number", [...phones, ...phones.map((p) => `0${p.slice(3)}`)]) : { data: [] };
      const nameOf = (chat: string) => { const p = chat.split("@")[0]; return (leadRows ?? []).find((l: any) => l.phone_number === p || l.phone_number === `0${p.slice(3)}`)?.full_name || `0${p.slice(3)}`; };
      const rows = picked.map((row) => ({
        workspace_owner_id: currentOwnerId, instance_id: row.instance_id, chat_id: row.chat_id, batch: `rita-followup:${new Date().toISOString().slice(0, 10)}`,
        incoming_external_id: row.direction === "in" ? row.external_id : `followup:${row.external_id}`,
        incoming_text: row.direction === "in" ? String(row.body).slice(0, 4000) : `(תזכורת: לא ענה להודעה שלנו) ${String(row.body).slice(0, 3900)}`,
        mode: "semi", identity: "self", status: "received",
        updated_at: new Date(Date.now() - 120_000).toISOString(),
      }));
      const { data: saved, error: saveError } = rows.length ? await supabase.from("personal_wa_campaign_replies").upsert(rows, { onConflict: "instance_id,incoming_external_id", ignoreDuplicates: true }).select("chat_id, instance_id") : { data: [], error: null };
      if (saveError) throw saveError;
      const created = saved ?? [];
      const links = created.slice(0, 10).map((row: any) => `[${nameOf(row.chat_id)}](/inbox?section=leads&instance=${row.instance_id}&waChat=${encodeURIComponent(row.chat_id)})`);
      const content = created.length
        ? `הכנתי טיוטות מעקב ל ${created.length} שיחות מ${days === 1 ? "אתמול" : `${days} הימים האחרונים`}. כל טיוטה תופיע תוך כדקה בצ'אט של איש הקשר, ושם אפשר לערוך, לשלוח או לבטל. שום הודעה לא תישלח בלי האישור שלך.\n\n${links.join("\n")}`
        : picked.length ? "לכל השיחות האלה כבר יש טיוטה שממתינה לאישור בצ'אט." : `לא מצאתי שיחות בוואטסאפ האישי מ${days === 1 ? "אתמול" : `${days} הימים האחרונים`} שממתינות לתשובה.`;
      return new Response(JSON.stringify({ type: "text", content }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const contactSearches = isInternalDashboard ? nativeToolArguments(aiMessage.tool_calls, "search_contacts") : [];
    if (contactSearches.length > 0 && currentOwnerId && !clientWriteTurn) {
      const args = contactSearches[0];
      const text = String(args.query ?? "").replace(/[%,()*]/g, " ").trim().slice(0, 120);
      let query = supabase.from("leads")
        .select("id, full_name, phone_number, email, city, deal_type, lead_stage, status")
        .eq("workspace_owner_id", currentOwnerId)
        .not("is_demo", "is", true)
        .limit(20);
      if (text) query = query.or(`full_name.ilike.%${safeLike(text)}%,phone_number.ilike.%${safeLike(text)}%,city.ilike.%${safeLike(text)}%`);
      if (args.city) query = query.eq("city", String(args.city));
      if (args.deal_type === "sale" || args.deal_type === "rent") query = query.eq("deal_type", args.deal_type);
      const { data, error } = await query;
      if (error) throw error;
      let rows: any[] = data ?? [];
      // Nothing for the exact text: try each word with its spelling variants (וויטמן/ויטמן, עמנואל/אמנואל), and also the phone digits.
      if (!rows.length && text) {
        const { nameVariants, searchTokens, tokenScore } = await import("../_shared/fuzzyName.ts");
        const tokens = searchTokens(text);
        const digits = text.replace(/\D/g, "").replace(/^972/, "0");
        const ors = [...new Set(tokens.flatMap(nameVariants))].map(v => `full_name.ilike.%${v}%`);
        if (digits.length >= 6) ors.push(`phone_number.ilike.%${digits.slice(-9)}%`);
        if (ors.length) {
          let fuzzy = supabase.from("leads").select("id, full_name, phone_number, email, city, deal_type, lead_stage, status")
            .eq("workspace_owner_id", currentOwnerId).not("is_demo", "is", true).or(ors.join(",")).limit(50);
          if (args.city) fuzzy = fuzzy.eq("city", String(args.city));
          const { data: more } = await fuzzy;
          const scored = (more ?? []).map((row: any) => ({ row, score: tokenScore(row.full_name, tokens) + (digits.length >= 6 && String(row.phone_number ?? "").replace(/\D/g, "").endsWith(digits.slice(-9)) ? 9 : 0) }));
          const best = Math.max(0, ...scored.map(x => x.score));
          // A full name match beats a first name shared by many clients.
          rows = best > 0 ? scored.filter(x => x.score === best).slice(0, 10).map(x => x.row) : [];
        }
      }
      const buttons = rows.slice(0, 3).map((row: any) => leadCardLink(row.id, row.full_name));
      if (rows.length === 1 && rows[0]) buttons.push(leadMessageLink(rows[0].id, rows[0].full_name));
      const content = rows.length
        ? `${rows.map((row: any, index: number) => `${index + 1}. ${row.full_name || "ללא שם"}, ${row.city || "עיר לא צוינה"}, ${row.phone_number || "ללא טלפון"}`).join("\n")}\n\n${buttons.join("\n")}`
        : `לא מצאתי אצלך איש קשר בשם ${text || "הזה"}. אם תשלח לי מספר טלפון, אפתח כרטיס חדש.`;
      return new Response(JSON.stringify({ type: "text", content, data: rows }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Posts from the user's monitored WhatsApp groups ("תסרקי את הקבוצה X"), newest first.
    const groupSearches = isInternalDashboard ? nativeToolArguments(aiMessage.tool_calls, "search_group_posts") : [];
    if (groupSearches.length > 0 && currentOwnerId && !clientWriteTurn) {
      const args = groupSearches[0] ?? {};
      const group = String(args.group ?? "").replace(/[%,()*]/g, " ").trim().slice(0, 80);
      const text = String(args.query ?? "").replace(/[%,()*]/g, " ").trim().slice(0, 80);
      const days = Math.min(Math.max(Number(args.days) || 3, 1), 30);
      let q = supabase.from("wa_group_monitor_findings").select("group_name, content, message_at, sender_chat_id, matched_keywords")
        .eq("workspace_owner_id", currentOwnerId).gte("message_at", new Date(Date.now() - days * 86400000).toISOString())
        .order("message_at", { ascending: false }).limit(15);
      if (group) q = q.ilike("group_name", `%${group}%`);
      if (text) q = q.ilike("content", `%${text}%`);
      const { data, error } = await q;
      if (error) throw error;
      const rows = data ?? [];
      const phoneOf = (chat: string | null) => { const d = String(chat ?? "").replace(/@.*$/, "").replace(/\D/g, ""); return d.startsWith("972") ? `0${d.slice(3)}` : d; };
      const content = rows.length
        ? `${group ? `מה שעלה בקבוצה ${rows[0].group_name ?? group}` : "מה שעלה בקבוצות שבניטור"} ב${days === 1 ? "יום האחרון" : `${days} הימים האחרונים`}:\n\n${rows.map((r: any, i: number) => `${i + 1}. ${String(r.content ?? "").replace(/\s+/g, " ").slice(0, 220)}${phoneOf(r.sender_chat_id) ? ` (${phoneOf(r.sender_chat_id)})` : ""}`).join("\n")}\n\nלפתוח כרטיס למישהו מהם או להכין לו תשובה?`
        : group
          ? `לא מצאתי הודעות רלוונטיות מהקבוצה ${group} ב${days} הימים האחרונים. אם הקבוצה עוד לא בניטור, אפשר להוסיף אותה כאן: [ניטור קבוצות](/monitoring), ומאותו רגע אני עוקבת אחריה ומביאה לך כל מי שמחפש או מציע נכס.`
          : "לא עלו הודעות רלוונטיות בקבוצות שבניטור לאחרונה.";
      return new Response(JSON.stringify({ type: "text", content, data: rows }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Tasks, reminders and tours: broker-only, scoped to the active workspace owner.
    const scheduleSearches = isInternalDashboard ? nativeToolArguments(aiMessage.tool_calls, "search_schedule") : [];
    if (scheduleSearches.length > 0 && currentOwnerId && !clientWriteTurn) {
      const args = scheduleSearches[0] ?? {};
      const kind = String(args.kind ?? "all");
      const text = String(args.query ?? "").replace(/[%,()]/g, " ").trim().slice(0, 80);
      const days = Math.min(Math.max(Number(args.days_ahead) || 30, 1), 365);
      const until = new Date(Date.now() + days * 86400000).toISOString();
      const since = new Date(Date.now() - 86400000).toISOString();
      const rows: ScheduleRow[] = [];
      if (kind !== "tours") {
        let q = supabase.from("scheduled_items").select("id, title, scheduled_for, metadata")
          .eq("user_id", currentOwnerId).eq("item_type", "task").eq("status", "pending")
          .lte("scheduled_for", until).order("scheduled_for", { ascending: true }).limit(10);
        if (text) q = q.ilike("title", `%${text}%`);
        const { data, error } = await q;
        if (error) throw error;
        for (const r of data ?? []) {
          const at = String((r.metadata as any)?.action_type ?? "");
          if (at === "tour_reminder" || at === "tour_feedback") continue;
          rows.push({ kind: "task", id: r.id, title: r.title, when: r.scheduled_for, lead_id: (r.metadata as any)?.lead_id ?? null });
        }
      }
      if (kind !== "tasks") {
        let q = supabase.from("property_tours").select("id, client_name, property_address, scheduled_at, lead_id, status")
          .eq("owner_id", currentOwnerId).gte("scheduled_at", since).lte("scheduled_at", until)
          .not("status", "in", "(cancelled,canceled)").order("scheduled_at", { ascending: true }).limit(10);
        if (text) q = q.or(`client_name.ilike.%${safeLike(text)}%,property_address.ilike.%${safeLike(text)}%`);
        const { data, error } = await q;
        if (error) throw error;
        for (const r of data ?? []) rows.push({ kind: "tour", id: r.id, title: [r.client_name, r.property_address].filter(Boolean).join(", "), when: r.scheduled_at, lead_id: r.lead_id });
      }
      rows.sort((a, b) => String(a.when ?? "").localeCompare(String(b.when ?? "")));
      return new Response(JSON.stringify({ type: "text", content: renderScheduleAnswer(rows.slice(0, 12)), data: rows }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Market research / CMA runs on HISTORICAL records (closed deals, removed
    // ads, every workspace listing) so a valuation question is never refused.
    const marketResearchCalls = nativeToolArguments(aiMessage.tool_calls, "market_research");
    if (marketResearchCalls.length > 0 || (!(aiMessage.tool_calls?.length) && isValuationTurn(messages as Array<{ role?: string; content?: unknown }>))) {
      const researchArgs = marketResearchCalls[0] ?? marketResearchArgsFromTurn(
        messages as Array<{ role?: string; content?: unknown }>,
        (leadPreferences ?? {}) as Record<string, unknown>,
        dealType,
      );
      const researchResult = await safeTool(
        { functionName: "ai-agent", tool: "market_research", context: { args: researchArgs } },
        async () => {
          const { marketResearch } = await import("../_shared/crmActions.ts");
          return await marketResearch(supabase, currentOwnerId, researchArgs);
        },
      );
      if (researchResult.ok) {
        return new Response(JSON.stringify({
          type: "text",
          content: renderMarketResearchAnswer(researchResult.data as Record<string, any>),
          data: researchResult.data,
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    const propertySearches = nativeToolArguments(aiMessage.tool_calls, "search_properties");
    const propertyIntent = isPropertySearchTurn(messages as Array<{ role?: string; content?: unknown }>, context);
    if ((propertySearches.length > 0 || propertyIntent || STALLING_PROPERTY_REPLY_RE.test(rawContent)) && currentOwnerId && !clientWriteTurn && !(isInternalDashboard && toolCallsToActions(aiMessage.tool_calls).length)) {
      const objection = detectObjection(latestText(messages as Array<{ role?: string; content?: unknown }>, "user"));
      let args = propertySearches[0] ?? propertySearchArgsFromTurn(
        messages as Array<{ role?: string; content?: unknown }>,
        (leadPreferences ?? {}) as Record<string, unknown>,
        dealType,
      );
      if (objection && propertySearches.length === 0) args = applyObjection(args, objection);
      const searchResult = await safeTool(
        { functionName: "ai-agent", tool: "search_properties", context: { objection } },
        async () => {
          const { searchProperties } = await import("../_shared/crmActions.ts");
          return await searchProperties(supabase, currentOwnerId, args, !isInternalDashboard);
        },
      );
      if (!searchResult.ok) {
        return new Response(JSON.stringify({ type: "text", content: searchResult.fallback }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const rows = searchResult.data;
      const propertyButtons = isInternalDashboard
        ? (rows as any[]).filter((row) => row?.id).slice(0, 3).map((row) => propertyLink(String(row.id), row.property_title ?? row.address)).join("\n")
        : "";
      const content = [objectionLeadIn(objection, rows.length), renderPropertySearchAnswer(rows), propertyButtons]
        .filter(Boolean).join("\n\n");
      return new Response(JSON.stringify({ type: "text", content, data: rows }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (hasNativeToolCall(aiMessage.tool_calls, "get_crm_counts")) {
      // Counters are scoped to the active workspace owner only, and the tool
      // never fails the turn: a counter error answers gracefully (HTTP 200) so
      // callers such as the WhatsApp webhook don't drop into a generic reply.
      const snapshot = await fetchWorkspaceCrmCounts(supabase as any, currentOwnerId);
      if (snapshot.ok) {
        // A question with more than the counts (for example "how many clients and what does a call cost")
        // must get every part answered, so the counts go back to the model as a fact for one more pass.
        const countsAsked = String([...(messages as any[])].reverse().find((m: any) => m?.role === "user")?.content ?? "");
        const restOfQuestion = countsAsked.replace(/כמה\s+(?:לקוחות|אנשי\s+קשר|נכסים|לידים|דירות)(?:\s+יש\s+לי)?(?:\s+במערכת)?/g, " ").replace(/[?,.!]/g, " ").trim();
        let content = renderCrmCountsAnswer(snapshot.counts);
        if (restOfQuestion.split(/\s+/).filter((w) => w.length > 1 && w !== "ו" ).length >= 3) {
          const follow = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "google/gemini-3.8-flash",
              max_tokens: 600,
              messages: [
                { role: "system", content: `${systemPrompt}\n\nהשעה עכשיו בישראל: ${israelNow()}.\n\n${renderCrmCountsBlock(snapshot.counts)}\n\nענה על כל חלקי השאלה האחרונה: את המספרים מהספירה למעלה, ואת שאר החלקים (למשל מחירים) רק מהמחירון ומהידע שבהקשר. אם אין לך נתון לחלק מסוים, אמור זאת במפורש. בלי JSON.${voiceTurn ? " זו שיחת טלפון: עברית מדוברת, משפט או שניים, בלי רשימות או קישורים." : ""}` },
                ...outgoingMessages,
              ],
            }),
          }).then((r) => r.ok ? r.json() : null).catch(() => null);
          const text = String(follow?.choices?.[0]?.message?.content ?? "").trim();
          if (text && !text.startsWith("{")) content = text;
        }
        return new Response(JSON.stringify({
          type: "text",
          content,
          live_data: {
            contacts: snapshot.counts.contacts,
            contacts_new_week: snapshot.counts.contactsNewWeek,
            properties: snapshot.counts.properties,
            properties_live: snapshot.counts.propertiesLive,
          },
          sources: kbSources,
          escalation,
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      logToolFailure({
        functionName: "ai-agent",
        tool: "get_crm_counts",
        error: "crm_counts_unavailable",
        context: { workspace_owner_id: currentOwnerId ?? null },
      });
      return new Response(JSON.stringify({
        type: "text",
        content: GRACEFUL_TOOL_FALLBACK_HE,
        sources: kbSources,
        escalation,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // ─── NATIVE TOOL CALLS: execute server-side, report only real results ──
    // The model asked for CRM writes through function calling. We run them
    // here, swallow any DB failure (logged, never leaked), and answer with a
    // clean Hebrew report derived from what actually succeeded.
    const nativeActions = isInternalDashboard ? toolCallsToActions(aiMessage.tool_calls) : [];
    if (clientWriteTurn) {
      const original = latestText(messages as Array<{ role?: string; content?: unknown }>, 'user');
      const phone = extractPhoneLoose(original);
      for (const action of nativeActions) {
        if (!['create_contact','update_contact'].includes(String(action.kind))) continue;
        if (phone) action.phone = phone;
        // An update must not rename the saved person from surrounding prose.
        if (phone && /עדכן|עדכני|עדכון|תעדכן|update/i.test(original) && currentOwnerId) {
          const found = await supabase.from('leads').select('id,full_name').eq('workspace_owner_id',currentOwnerId).eq('phone_number',phone).maybeSingle();
          if (found.data) { action.lead_id = found.data.id; action.full_name = found.data.full_name; }
        }
      }
    }
    if (nativeActions.length > 0) {
      let results: Awaited<ReturnType<typeof executeCrmActions>> = [];
      try {
        results = isDryRun ? plannedResults(nativeActions as any) : await executeCrmActions(supabase, currentOwnerId, nativeActions as any, latestText(messages as Array<{ role?: string; content?: unknown }>, 'user'));
      } catch (e) {
        console.error("[ai-agent] native tool execution crashed", (e as Error).message);
        results = nativeActions.map((a) => ({ kind: String(a.kind), ok: false, error: "execution_failed" }));
      }
      const failed = results.filter((r) => !r.ok);
      if (failed.length) {
        console.error("[ai-agent] tool failures", failed.map((f) => `${f.kind}:${f.error}`).join(", "));
      }
      askTeam(rawContent);
      let content = stripRawJson(stripBrokerLicense(rawContent)).trim();
      const report = summarizeCrmResults(results);
      if (report && !content) content = report;
      { const tourAsk = tourFollowUpPrompt(results); if (tourAsk) content = `${content}\n\n${tourAsk}`; }
      { const links = crmResultLinks(results); if (links) content = `${content}\n\n${links}`; }
      if (failed.length) {
        const reasons = failed.map((f) => f.error ?? "").join(", ");
        content = (content ? content + "\n\n" : "")
          + (reasons.includes("missing_phone")
            ? "כדי לפתוח כרטיס לקוח חדש אני צריכה מספר טלפון. שלח לי אותו ואשמור מיד."
            : reasons.includes("contact_not_found")
              ? "לא מצאתי את הלקוח הזה במערכת. תגיד לי שם ומספר טלפון ואפתח כרטיס."
              : GRACEFUL_ACTION_FALLBACK_HE);
      }
      return new Response(JSON.stringify({
        type: "text",
        content: content || GRACEFUL_ACTION_FALLBACK_HE,
        actions_executed: results,
        sources: kbSources,
        escalation,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }


    // ─── Persist Market Intel findings for long-term agent memory ────────
    // Any turn that surfaced Firecrawl-backed market research is logged so
    // future agent calls (and analytics) can recall prior area evaluations
    // without re-running the search.
    if (marketIntelResults.sources.length && marketIntelResults.address) {
      try {
        // Try to derive summary text out of the model reply.
        let summary = rawContent;
        try {
          const cleanedForSummary = rawContent.replace(/^```(?:json)?\n?/gm, "").replace(/\n?```$/gm, "").trim();
          const p = JSON.parse(cleanedForSummary);
          if (p && typeof p.content === "string") summary = p.content;
        } catch { /* rawContent is plain text — keep as-is */ }

        let createdBy: string | null = null;
        try {
          const authHeader = req.headers.get("Authorization") ?? "";
          if (authHeader.startsWith("Bearer ")) {
            const u = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
              global: { headers: { Authorization: authHeader } },
            });
            const { data: uRes } = await u.auth.getUser();
            createdBy = uRes?.user?.id ?? null;
          }
        } catch { /* service-role path: leave created_by null */ }

        await supabase.from("market_research_logs").insert({
          address: marketIntelResults.address.slice(0, 500),
          agent_summary: String(summary || "").slice(0, 8000),
          property_evaluation_data: {
            query: marketIntelResults.query,
            sources: marketIntelResults.sources,
          },
          created_by: createdBy,
          metadata: {
            lead_id: lead_id ?? null,
            lead_name: resolvedLeadName ?? null,
            mode: mode ?? null,
            source_provider: "firecrawl",
          },
        });
      } catch (e) {
        console.warn("[market_intel] persist to market_research_logs failed", (e as Error).message);
      }
    }


    // Parse AI response
    let parsed;
    try {
      const cleaned = rawContent.replace(/^```(?:json)?\n?/gm, "").replace(/\n?```$/gm, "").trim();
      parsed = JSON.parse(cleaned);
    } catch {
      // The model wrapped its envelope in prose (or leaked a raw JSON block).
      // Intercept it: execute any action envelope server-side and NEVER return
      // raw JSON / code to the chat or WhatsApp.
      const extracted = extractActionEnvelopes(rawContent);
      if (isInternalDashboard && extracted.actions.length > 0) {
        const results = isDryRun ? plannedResults(extracted.actions as any) : await executeCrmActions(supabase, currentOwnerId, extracted.actions as any, latestText(messages as Array<{ role?: string; content?: unknown }>, 'user'));
        const failed = results.filter((r) => !r.ok);
        askTeam(extracted.content);
        let content = stripRawJson(stripBrokerLicense(extracted.content || "")).trim();
        const report = summarizeCrmResults(results);
        if (report && !content) content = report;
      { const tourAsk = tourFollowUpPrompt(results); if (tourAsk) content = `${content}\n\n${tourAsk}`; }
      { const links = crmResultLinks(results); if (links) content = `${content}\n\n${links}`; }
        if (failed.length) {
          const reasons = failed.map((f) => f.error).join(", ");
          content = (content ? content + "\n\n" : "")
            + (reasons.includes("missing_phone")
              ? "כדי לפתוח כרטיס לקוח חדש אני צריכה מספר טלפון. שלח לי אותו ואשמור מיד."
              : reasons.includes("contact_not_found")
                ? "לא מצאתי את הלקוח הזה במערכת. תגיד לי שם ומספר טלפון ואפתח כרטיס."
                : GRACEFUL_ACTION_FALLBACK_HE);
        }
        return new Response(JSON.stringify({
          type: "text",
          content: content || "סיימתי, הכל מעודכן.",
          actions_executed: results,
          sources: kbSources,
          escalation,
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({
        type: "text",
        content: stripRawJson(stripBrokerLicense(rawContent)) || GRACEFUL_ACTION_FALLBACK_HE,
        sources: kbSources,
        escalation,
        research_sources: researchSources,
        webtiv_results: webtivResults, market_intel: marketIntelResults,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ─── CRM write actions (quick actions the owner asked the AI to do) ───
    // Executed deterministically server-side so notes / reminders / calls /
    // contacts appear instantly on "משימות היום" and in the CRM.
    if (isInternalDashboard && Array.isArray(parsed?.actions) && parsed.actions.length > 0) {
      const results = isDryRun ? plannedResults(parsed.actions) : await executeCrmActions(supabase, currentOwnerId, parsed.actions, latestText(messages as Array<{ role?: string; content?: unknown }>, 'user'));
      const failed = results.filter((r) => !r.ok);
      askTeam(parsed.content);
      let content = stripRawJson(stripBrokerLicense(String(parsed.content || ""))).trim();
      const report = summarizeCrmResults(results);
      if (report && !content) content = report;
      { const tourAsk = tourFollowUpPrompt(results); if (tourAsk) content = `${content}\n\n${tourAsk}`; }
      { const links = crmResultLinks(results); if (links) content = `${content}\n\n${links}`; }
      if (failed.length) {
        const reasons = failed.map((f) => f.error).join(", ");
        content = (content ? content + "\n\n" : "")
          + (reasons.includes("missing_phone")
            ? "כדי לפתוח כרטיס לקוח חדש אני צריכה מספר טלפון. שלח לי אותו ואשמור מיד."
            : reasons.includes("contact_not_found")
              ? "לא מצאתי את הלקוח הזה במערכת. תגיד לי שם ומספר טלפון ואפתח כרטיס."
              : GRACEFUL_ACTION_FALLBACK_HE);
      }
      return new Response(JSON.stringify({
        type: "text",
        content: content || "סיימתי, הכל מעודכן.",
        actions_executed: results,
        sources: kbSources,
        escalation,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (parsed.type === "text") {

      askTeam(parsed.content);
      const cleanContent = stripRawJson(stripBrokerLicense(String(parsed.content || "")));
      const fact_violations = factCheckDraft(cleanContent, listingFacts);
      return new Response(JSON.stringify({ ...parsed, content: cleanContent, sources: kbSources, research_sources: researchSources, escalation, fact_violations, webtiv_results: webtivResults, market_intel: marketIntelResults }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }


    // Step 2: Execute the SQL query with safety checks
    if (parsed.type === "sql" && parsed.query) {
      let query = parsed.query.trim();

      // Security: only allow SELECT
      if (!query.toUpperCase().startsWith("SELECT")) {
        return new Response(JSON.stringify({
          type: "text",
          content: "⛔ מותר רק שאילתות קריאה (SELECT). פעולה זו נחסמה.",
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Schema safety net: the model occasionally emits legacy/hallucinated
      // identifiers ("contacts", "phone"). Rewrite them to the real columns
      // instead of failing with "column does not exist".
      query = query
        .replace(/\bpublic\.contacts\b/gi, "public.leads")
        .replace(/(\b(?:from|join|into|update)\s+)contacts\b/gi, "$1leads")
        .replace(/\bphone_numberr?\b/gi, "phone_number")
        // identifier-only (skip 'phone' inside string literals like channel = 'phone')
        .replace(/(^|[\s(,=])([a-z_]+\.)?phone\b(?!_)/gi, (_m: string, lead: string, pre: string | undefined) => `${lead}${pre ?? ""}phone_number`)
        .replace(/\bmobile_phone_number\b/gi, "phone_number");

      // Force LIMIT if missing
      if (!/\bLIMIT\s+\d+/i.test(query)) {
        query = query.replace(/;?\s*$/, " LIMIT 50");
      } else {
        // Cap existing LIMIT to 50
        query = query.replace(/\bLIMIT\s+(\d+)/i, (_match: string, n: string) => `LIMIT ${Math.min(parseInt(n), 50)}`);
      }

      const exec = await safeTool(
        { functionName: "ai-agent", tool: "execute_readonly_query", context: { query } },
        async () => {
          // Run AI-written SQL as the caller (RLS applies); only trusted service calls use the admin client.
          if (!isServiceRequest && !requestAuthHeader.startsWith("Bearer ")) throw new Error("unauthorized");
          const sqlClient = isServiceRequest
            ? supabase
            : createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: requestAuthHeader } } });
          const { data, error } = await sqlClient.rpc("execute_readonly_query", { query_text: query });
          if (error) throw new Error(error.message);
          return data;
        },
      );

      if (!exec.ok) {
        // Raw SQL/schema errors stay in the logs, the user gets a clean reply.
        return new Response(JSON.stringify({
          type: "text",
          content: exec.fallback,
          sources: kbSources,
          escalation,
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const data = exec.data;


      return new Response(JSON.stringify({
        type: "data",
        data: data,
        query,
        explanation: parsed.explanation || "",
        sources: kbSources,
        escalation,
        webtiv_results: webtivResults, market_intel: marketIntelResults,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      type: "text",
      content: stripBrokerLicense(rawContent),
      escalation,
      webtiv_results: webtivResults, market_intel: marketIntelResults,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    // Internal detail goes to the logs only. The user gets a professional reply.
    logToolFailure({ functionName: "ai-agent", tool: "request", error: e });
    return new Response(JSON.stringify({
      type: "text",
      content: GRACEFUL_TOOL_FALLBACK_HE,
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}

// Search text goes into a filter expression, so characters with a meaning there are removed.
function safeLike(v: unknown): string {
  return String(v ?? "").replace(/[,()%*\\":]/g, " ").replace(/\s+/g, " ").trim();
}
