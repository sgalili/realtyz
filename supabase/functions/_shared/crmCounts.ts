// Live CRM counters for the ACTIVE workspace only.
//
// Rita is regularly asked "how many contacts do we have right now?" on
// WhatsApp. The fast lane has no tools, so instead of guessing (or failing
// into a fallback sentence) we pre-fetch exact counters and hand them to the
// prompt as facts. Every query is scoped by `workspace_owner_id` — never by
// member ids — so no other workspace can ever be counted here.

export interface CrmCounts {
  contacts: number;
  contactsNewWeek: number;
  properties: number;
  propertiesLive: number;
}

/** Matches Hebrew/English questions about how many contacts/properties exist. */
const COUNT_QUESTION_RE =
  /(כמה\s+(?:אנשי\s+קשר|איש\s+קשר|לידים|נכסים|דירות|רשומות)|מספר\s+(?:אנשי\s+הקשר|הנכסים)|ספירת|how\s+many\s+(?:contacts|leads|properties|listings)|contact\s+count)/i;

/** Same rules as the side menu (src/lib/realLeads.ts, useSidebarCounts), so Rita's numbers match the screen. */
const REAL_LEAD_PHONE_FILTER = "phone_number.is.null,phone_number.not.like.new-%";
const REAL_LEAD_IDENTITY_FILTER = "full_name.is.null,full_name.neq.לקוח חדש,and(email.not.is.null,email.neq.),and(city.not.is.null,city.neq.)";
const TERMINAL_LISTING_STATUSES = ["discarded", "sold", "removed", "deleted", "closed", "archived", "off_market", "נמכר", "הוסר"];
const realLeads = (q: any) => q.eq("is_demo", false).or(REAL_LEAD_PHONE_FILTER).or(REAL_LEAD_IDENTITY_FILTER);
const shownListings = (q: any) => q.in("deal_type", ["sale", "rent"]).is("canonical_duplicate_of", null)
  .not("status", "in", `(${TERMINAL_LISTING_STATUSES.map((v) => `"${v}"`).join(",")})`);

export function asksForCrmCounts(text: string): boolean {
  return COUNT_QUESTION_RE.test(String(text ?? ""));
}

/**
 * Exact counters for one workspace. Never throws: a failed counter comes back
 * as 0 alongside `ok: false` so the caller can stay silent instead of lying.
 */
export async function fetchWorkspaceCrmCounts(
  admin: { from: (table: string) => any },
  workspaceOwnerId: string | null | undefined,
): Promise<{ ok: boolean; counts: CrmCounts }> {
  const empty: CrmCounts = { contacts: 0, contactsNewWeek: 0, properties: 0, propertiesLive: 0 };
  if (!workspaceOwnerId) return { ok: false, counts: empty };

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  try {
    const [contacts, week, properties, live] = await Promise.all([
      realLeads(admin.from("leads").select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", workspaceOwnerId)),
      realLeads(admin.from("leads").select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", workspaceOwnerId)).gte("created_at", weekAgo),
      shownListings(admin.from("listings").select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", workspaceOwnerId)),
      shownListings(admin.from("listings").select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", workspaceOwnerId)).eq("status", "live"),
    ]);
    if (contacts.error) throw contacts.error;
    if (properties.error) throw properties.error;
    return {
      ok: true,
      counts: {
        contacts: contacts.count ?? 0,
        contactsNewWeek: week.error ? 0 : (week.count ?? 0),
        properties: properties.count ?? 0,
        propertiesLive: live.error ? 0 : (live.count ?? 0),
      },
    };
  } catch (e) {
    console.error("[crmSnapshot] count failed", e instanceof Error ? e.message : String(e));
    return { ok: false, counts: empty };
  }
}

/** Hebrew fact block, safe to paste into a prompt. */
export function renderCrmCountsBlock(counts: CrmCounts): string {
  return [
    "ספירות CRM חיות של מרחב העבודה הפעיל (נתון מדויק, מותר לצטט כמו שהוא):",
    `לקוחות: ${counts.contacts}`,
    `לקוחות חדשים בשבעה הימים האחרונים: ${counts.contactsNewWeek}`,
    `נכסים: ${counts.properties} (מתוכם פעילים: ${counts.propertiesLive})`,
  ].join("\n");
}

/** Deterministic Hebrew answer in Rita's feminine voice. */
export function renderCrmCountsAnswer(counts: CrmCounts): string {
  return `בדקתי כרגע במערכת: יש ${counts.contacts} לקוחות ו-${counts.properties} נכסים במרחב העבודה הפעיל.`;
}
