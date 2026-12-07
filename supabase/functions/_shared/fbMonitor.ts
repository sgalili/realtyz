// Pure Facebook post/comment monitoring logic (no Deno/Node APIs) so it is
// shared by the comments webhook and the app's unit tests.

export interface MonitorRule {
  id: string;
  keywords: string[];
  exclude_keywords?: string[];
  cities?: string[];
  deal_type?: "sale" | "rent" | "any";
  budget_min?: number | null;
  budget_max?: number | null;
  allow_public_reply?: boolean;
  enabled?: boolean;
  intent?: 'any' | 'buy' | 'rent' | 'sell_private' | 'recommendation';
}

export type MonitorAction = "messenger" | "public_reply" | "skip";

export interface MonitorDecision {
  matched: boolean;
  matchedKeywords: string[];
  action: MonitorAction;
  reason: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[״"׳']/g, "").replace(/\s+/g, " ").trim();

const RENT_RE = /(להשכרה|לשכור|שכירות|שוכר|שוכרת|rent)/i;
const SALE_RE = /(לקנות|לקניה|לקנייה|רכישה|לרכוש|קונה|קונים|buy|purchase)/i;
// Author is offering, advertising or brokering: never approach.
const SELLER_OR_BROKER_RE = /(למכירה|מוכר|מוכרת|תיווך|מתווך|מתווכת|בבלעדיות|דמי תיווך|for sale)/i;
// Hostile or "no brokers" signals: approaching causes friction with authors/admins.
const NO_BROKERS_RE = /(בלי מתווכים|ללא מתווכים|לא מתווכים|מתווכים לא|no brokers|no agents)/i;
const QUESTION_RE = /(\?|מישהו מכיר|ממליצים|המלצה|יודע|יודעת|מה דעתכם)/;

/** Extracts amounts like "2.5 מיליון", "2,500,000", "8000 ₪", "3 מ'" in ILS. */
export function extractBudgets(text: string): number[] {
  const out: number[] = [];
  const re = /(\d+(?:[.,]\d+)*)\s*(מיליון|מליון|מ['׳]|m\b|k\b|אלף)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const raw = m[1];
    const unit = (m[2] ?? "").toLowerCase();
    let n: number;
    if (unit) n = Number(raw.replace(",", "."));
    else n = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    if (/מיליון|מליון|מ['׳]|m/.test(unit)) n *= 1_000_000;
    else if (/k|אלף/.test(unit)) n *= 1_000;
    if (n >= 1000) out.push(n);
  }
  return out;
}

export function evaluateMonitorRule(rule: MonitorRule, text: string): MonitorDecision {
  const none = (reason: string): MonitorDecision => ({ matched: false, matchedKeywords: [], action: "skip", reason });
  if (rule.enabled === false) return none("rule_disabled");
  const t = norm(text ?? "");
  if (!t) return none("empty");

  const matchedKeywords = (rule.keywords ?? []).filter((k) => k.trim() && t.includes(norm(k)));
  if ((rule.keywords ?? []).some((k) => k.trim()) && matchedKeywords.length === 0) return none("no_keyword");
  if ((rule.exclude_keywords ?? []).some((k) => k.trim() && t.includes(norm(k)))) return none("excluded_keyword");
  if (rule.intent === 'buy' && !SALE_RE.test(t)) return none('intent');
  if (rule.intent === 'rent' && !RENT_RE.test(t)) return none('intent');
  if (rule.intent === 'sell_private' && !(/למכירה|מוכר|מוכרת|for sale/i.test(t) && /ללא תיווך|בלי תיווך|פרטי|פרטית|ללא מתווכים|בלי מתווכים/i.test(t))) return none('intent');
  if (rule.intent === 'recommendation' && !/המלצה|ממליצים|ממליץ|מישהו מכיר|recommend/i.test(t)) return none('intent');

  const cities = (rule.cities ?? []).filter((c) => c.trim());
  if (cities.length && !cities.some((c) => t.includes(norm(c)))) return none("no_city");

  if (rule.deal_type === "rent" && SALE_RE.test(t) && !RENT_RE.test(t)) return none("deal_type");
  if (rule.deal_type === "sale" && RENT_RE.test(t) && !SALE_RE.test(t)) return none("deal_type");

  const budgets = extractBudgets(text);
  if (budgets.length && (rule.budget_min != null || rule.budget_max != null)) {
    const fits = budgets.some((b) =>
      (rule.budget_min == null || b >= Number(rule.budget_min)) &&
      (rule.budget_max == null || b <= Number(rule.budget_max)));
    if (!fits) return none("budget");
  }

  if (SELLER_OR_BROKER_RE.test(t)) return { matched: true, matchedKeywords, action: "skip", reason: "author_is_seller_or_broker" };
  if (NO_BROKERS_RE.test(t)) return { matched: true, matchedKeywords, action: "skip", reason: "no_brokers_requested" };

  // Messenger first. A public reply only when allowed AND the author asked an
  // open question the community could benefit from (helpful, no pitch).
  if (rule.allow_public_reply && QUESTION_RE.test(text)) {
    return { matched: true, matchedKeywords, action: "public_reply", reason: "helpful_public_question" };
  }
  return { matched: true, matchedKeywords, action: "messenger", reason: "private_outreach" };
}

/** Short, low-friction opener. Gender: female only when known, otherwise male. */
export function messengerOpener(firstName: string | null | undefined, gender?: string | null): string {
  const name = (firstName ?? "").trim().split(/\s+/)[0];
  const hi = name ? `היי ${name}` : "היי";
  const looking = gender === "female" ? "שאת מחפשת" : "שאתה מחפש";
  return `${hi}, ראיתי ${looking} דירה. יש לי כמה אפשרויות שעשויות להתאים, אשמח לשלוח?`;
}

export function publicReplyDraft(): string {
  return "יש כמה אפשרויות באזור שעשויות להתאים, שלחתי הודעה פרטית עם פרטים 🙂";
}

/** Messenger multi-turn: WhatsApp may be offered only after N inbound exchanges. */
export function mayOfferWhatsApp(inboundTurns: number, minTurns = 3): boolean {
  return Math.max(0, inboundTurns) >= Math.max(1, minTurns);
}

export type GroupScope = "connected" | "append" | "replace";

/** Group ids a rule watches: connected by default, plus extras or extras only. */
export function monitoredGroupIds(scope: GroupScope | string | null | undefined, connected: string[], extras: string[]): Set<string> {
  const clean = (xs: string[]) => xs.map((x) => String(x).trim()).filter(Boolean);
  if (scope === "replace" && clean(extras).length) return new Set(clean(extras));
  if (scope === "append") return new Set([...clean(connected), ...clean(extras)]);
  return new Set(clean(connected));
}

/** Facebook group id from a post URL (".../groups/<id>/..."), or null. */
export function groupIdFromUrl(url: string | null | undefined): string | null {
  const m = String(url ?? "").match(/\/groups\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}
