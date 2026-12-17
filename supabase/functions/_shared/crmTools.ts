// Native function-calling definitions for CRM writes.
//
// The model MUST use these tools instead of emitting JSON action envelopes as
// text. The gateway returns them in `message.tool_calls`, which the edge
// function intercepts and executes server-side (see ai-agent/index.ts).

export type ToolDef = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });

function fn(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[] = [],
): ToolDef {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: { type: "object", properties, required, additionalProperties: false },
    },
  };
}

const CONTACT_FIELDS = {
  full_name: str("שם מלא של איש הקשר"),
  phone: str("טלפון ישראלי, ספרות בלבד או 05XXXXXXXX"),
  email: str("אימייל"),
  city: str("עיר"),
  neighborhood: str("שכונה מבוקשת"),
  address: str("כתובת או רחוב שנמסרו"),
  lead_kind: str("buyer קונה, renter שוכר, seller מוכר, landlord משכיר, broker מתווך"),
  property_type: str("apartment, house, penthouse, duplex, land, office או סוג נכס אחר שנמסר"),
  budget_min: num("תקציב מינימלי בשקלים"),
  budget_max: num("תקציב מקסימלי מדויק בשקלים"),
  monthly_rent_max: num("שכר דירה חודשי מרבי בשקלים"),
  rooms: num("מספר חדרים מבוקש"),
  rooms_min: num("מינימום חדרים"),
  rooms_max: num("מקסימום חדרים"),
  sqm: num("שטח מבוקש במ״ר"),
  sqm_min: num("מינימום שטח במ״ר"),
  sqm_max: num("מקסימום שטח במ״ר"),
  financing: str("cash מזומן, mortgage משכנתה, unknown לא ידוע"),
  move_in_date: str("תאריך כניסה אם נמסר"),
  source: str("manual, whatsapp, facebook, yad2, website, inbound_call או ערוץ שנמסר"),
  gender: str("male או female רק כאשר נמסר; לעולם אין להחליף מגדר שמור"),
  preferences: { type: 'object', additionalProperties: true, description: 'כל דרישה נוספת במפתח מתאים: parking, elevator, balcony, mamad, accessibility, floor, cities, neighborhoods, requirements. לשמור גם false וכל טווח שנמסר.' },
  extra_details: { type: 'array', items: { type: 'string' }, description: 'כל פרט ללא שדה מתאים, בשורה עברית. אין להשמיט פרטים.' },
  raw_details: str("כל פרטי הלקוח כפי שנמסרו בבקשה המקורית, ללא השמטה"),
  deal_type: str("sale או rent"),
  lead_stage: str("שלב במשפך"),
  interest_tag: str("תיוג עניין"),
  status: str("סטטוס"),
  notes: str("הערות חופשיות"),
};

const PROPERTY_FIELDS = {
  property_title: str("כותרת הנכס"),
  address: str("כתובת"),
  city: str("עיר"),
  neighborhood: str("שכונה"),
  rooms: num("מספר חדרים"),
  sqm: num("מ\"ר"),
  floor: num("קומה"),
  asking_price: num("מחיר מבוקש בשקלים"),
  deal_type: str("sale או rent"),
  description: str("תיאור"),
  office_notes: str("הערות משרד"),
  available_from: str("תאריך כניסה בפורמט YYYY-MM-DD אם ידוע"),
  extra_details: {
    type: "array",
    items: { type: "string" },
    description:
      "כל פרט שאין לו שדה מובנה, כשורה מעוצבת בעברית: \"מצב הדירה: משופצת\", \"מרחב מוגן: ממ\"ק בקומה\", \"כניסה: מיידית\", \"מיקום: סמוך לסוקולוב\", \"נגישות: מעלית ורמפה\". חובה למלא כאן כל פרט שלא נכנס לשדה אחר, לא להשמיט שום מידע.",
  },
  owner_name: str("שם בעל הנכס כפי שהוזכר בטקסט"),
  owner_phone: str("טלפון בעל הנכס; המערכת תיצור או תאתר לו כרטיס איש קשר ותקשר אותו לנכס אוטומטית"),
  owner_email: str("אימייל בעל הנכס"),
  status: str("live, pending או discarded"),
  photo_urls: {
    type: "array",
    items: { type: "string" },
    description: "קישורי תמונות הנכס. כשהמשתמש צירף תמונות, השתמשי בדיוק בקישורים שמופיעים בהודעה תחת [תמונות שצורפו]. בעדכון הן מתווספות לתמונות הקיימות.",
  },
};


/** OpenAI-compatible tool list sent to the Lovable AI Gateway. */
export const CRM_TOOL_DEFS: ToolDef[] = [
  fn("get_crm_counts", "שליפת ספירות CRM חיות ומדויקות עבור סביבת העבודה הפעילה. יש להשתמש בכלי בכל שאלה על כמה אנשי קשר או נכסים קיימים כרגע.", {}),
  fn("scan_leads_whatsapp", "סריקת שיחות הוואטסאפ של הלידים האחרונים, כמו כפתור סריקת הוואטסאפ בכרטיס הלקוח, לכמה לידים יחד: ייבוא השיחה, תקציר והצעות לפעולה (משימות, פגישות, חיפוש נכסים, חתימות) לאישור. בלי שליחת הודעות.", {
    since_days: num("כמה ימים אחורה: 1, 2, 3, 4 או 7"),
  }),
  fn("prepare_followup_drafts", "מעבר על שיחות הוואטסאפ האישי מהימים האחרונים והכנת טיוטות מעקב לאישור המשתמש: לאנשי קשר שלא ענו להודעה שלנו, ולפניות שלא נענו. שום הודעה לא נשלחת בלי אישור.", {
    since_days: num("כמה ימים אחורה לבדוק, 1 עבור מאתמול"),
    kind: str("no_reply: אנשי קשר שלא ענו לנו; unanswered: פניות שלא ענינו להן; both: שניהם"),
  }),
  fn("search_group_posts", "קריאת ההודעות האחרונות מקבוצות הוואטסאפ שבניטור של המשתמש (מחפשי ומציעי נכסים), לפי שם קבוצה ו/או טקסט. לכל בקשה לסרוק, לבדוק או לסכם קבוצה.", {
    group: str("שם הקבוצה או חלק ממנו"),
    query: str("טקסט לחיפוש בהודעות, למשל עיר או מספר חדרים"),
    days: num("כמה ימים אחורה, ברירת מחדל 3"),
  }),
  fn("search_contacts", "חיפוש אנשי קשר לפי שם, טלפון או עיר בלבד. לא למעקב אחרי מי שלא ענה ולא להכנת טיוטות.", {
    query: str("שם, טלפון, עיר או טקסט לחיפוש"),
    city: str("סינון עיר אופציונלי"),
    deal_type: str("sale או rent"),
  }),
  fn("search_properties", "חיפוש נכסים חיים בסביבת העבודה הפעילה לפי דרישות. חובה להעביר את התקציב שהלקוח ציין ב-max_price ואת סוג העסקה ב-deal_type.", {
    query: str("כתובת, עיר, שכונה או כותרת"),
    city: str("עיר"),
    neighborhood: str("שכונה"),
    deal_type: str("sale או rent"),
    min_rooms: num("מינימום חדרים"),
    max_rooms: num("מקסימום חדרים"),
    min_price: num("מחיר מינימלי אם צוין"),
    max_price: num("תקציב מרבי בשקלים כפי שהלקוח ציין; הכלי לא יחזיר נכסים מעל התקציב"),
  }),
  fn("market_research", "מחקר שוק והערכת שווי (CMA) על בסיס עסקאות היסטוריות ומודעות עבר, כולל עסקאות שנסגרו ומודעות שהוסרו מיד2, ולא רק נכסים פעילים. יש להשתמש בכלי בכל שאלה על שווי, מחיר מומלץ, טווח מחירים, השוואת נכסים או מצב השוק בכתובת או ברחוב.", {
    query: str("כתובת או רחוב לבדיקה, למשל מוהליבר 1"),
    street: str("שם הרחוב בלבד אם ידוע"),
    city: str("עיר"),
    neighborhood: str("שכונה"),
    deal_type: str("sale או rent"),
    min_rooms: num("מינימום חדרים להשוואה"),
    max_rooms: num("מקסימום חדרים להשוואה"),
    sqm: num("שטח הנכס הנבדק במ\"ר, לחישוב שווי לפי מחיר למ\"ר"),
    months_back: num("כמה חודשים אחורה לבדוק, ברירת מחדל 36"),
  }),
  fn("web_lookup", "מידע כללי או בזמן אמת שאינו נמצא בנתוני TORAFF: שעה ותאריך, מזג אוויר, חדשות, ריבית ומשכנתאות, נתוני שוק ציבוריים וידע כללי. לעולם לא לנתוני לקוחות, נכסים או משימות של המשתמש.", {
    question: str("השאלה המלאה בעברית כפי שהמשתמש שאל"),
  }, ["question"]),
  fn("create_contact", "פתיחת כרטיס איש קשר חדש ב-CRM. חובה טלפון.", CONTACT_FIELDS, ["full_name", "phone"]),
  fn("update_contact", "עדכון פרטי איש קשר קיים. זיהוי לפי lead_id, ואם אינו ידוע לפי phone.", {
    lead_id: str("מזהה איש הקשר אם ידוע"),
    ai_autopilot: { type: "boolean", description: "הפעלת מענה AI אוטומטי" },
    ...CONTACT_FIELDS,
  }),
  fn("delete_contact", "מחיקת איש קשר. רק כשהמשתמש ביקש זאת במפורש.", {
    lead_id: str("מזהה איש הקשר"),
    phone: str("טלפון איש הקשר אם אין מזהה"),
  }),
  fn("merge_contacts", "איחוד שני כרטיסים כפולים לכרטיס אחד.", {
    primary_lead_id: str("הכרטיס שנשמר"),
    duplicate_lead_id: str("הכרטיס שיימחק"),
  }, ["primary_lead_id", "duplicate_lead_id"]),
  fn("create_property", "הוספת נכס חדש.", PROPERTY_FIELDS, ["address"]),
  fn("update_property", "עדכון נכס קיים לפי listing_id, ואם אינו ידוע לפי כתובת ועיר.", {
    listing_id: str("מזהה הנכס"),
    ...PROPERTY_FIELDS,
  }),
  fn("delete_property", "מחיקת נכס.", { listing_id: str("מזהה הנכס") }, ["listing_id"]),
  fn("create_note", "שמירת הערה.", {
    content: str("תוכן ההערה"),
    lead_id: str("איש קשר משויך"),
    phone: str("טלפון הלקוח כשאין lead_id"),
    full_name: str("שם הלקוח כשאין lead_id וטלפון"),
    listing_id: str("נכס משויך"),
  }, ["content"]),
  fn("log_call", "תיעוד שיחה שהתקיימה.", {
    content: str("סיכום השיחה"),
    lead_id: str("איש קשר משויך"),
    phone: str("טלפון הלקוח כשאין lead_id"),
    full_name: str("שם הלקוח כשאין lead_id וטלפון"),
    channel: str("phone או whatsapp"),
  }, ["content"]),
  fn("create_reminder", "קביעת תזכורת בזמן מוחלט.", {
    title: str("כותרת"),
    content: str("פירוט"),
    due_at: str("זמן ISO 8601 מוחלט, בין 09:00 ל-21:00 שעון ישראל"),
    priority: str("high, medium או low"),
    lead_id: str("איש קשר משויך"),
    phone: str("טלפון הלקוח כשאין lead_id"),
    full_name: str("שם הלקוח כשאין lead_id וטלפון"),
    listing_id: str("נכס משויך"),
  }, ["title", "due_at"]),
  fn("create_task", "פתיחת משימה.", {
    title: str("כותרת"),
    content: str("פירוט"),
    due_at: str("זמן ISO 8601 מוחלט"),
    priority: str("high, medium או low"),
    action_type: str("follow_up, call, property_search או status_check"),
    lead_id: str("איש קשר משויך"),
    phone: str("טלפון הלקוח כשאין lead_id"),
    full_name: str("שם הלקוח כשאין lead_id וטלפון"),
    listing_id: str("נכס משויך"),
  }, ["title"]),
  fn("schedule_tour", "תיאום סיור בנכס או בכמה נכסים ללקוח. חובה להשתמש בכלי זה בכל בקשה לתאם סיור.", {
    lead_id: str("מזהה הלקוח"),
    full_name: str("שם הלקוח אם אין מזהה"),
    phone: str("טלפון הלקוח אם אין מזהה"),
    addresses: str("כתובות הנכסים, מופרדות בנקודה פסיק"),
    city: str("עיר"),
    starts_at: str("זמן ISO 8601 מוחלט של תחילת הסיור"),
    duration_minutes: str("משך בדקות"),
    notes: str("הערות"),
  }, ["addresses", "starts_at"]),
  fn("search_schedule", "שליפת משימות, תזכורות וסיורים פתוחים של סביבת העבודה הפעילה. חובה בכל שאלה על משימות, סיורים, מה מתוכנן או מה הלאה.", {
    kind: str("tasks, tours או all"),
    query: str("שם לקוח, כותרת או כתובת לסינון"),
    days_ahead: num("כמה ימים קדימה, ברירת מחדל 30"),
  }),
  fn("update_task", "עדכון כותרת, פירוט או מועד של משימה קיימת לפי task_id.", {
    task_id: str("מזהה המשימה"),
    title: str("כותרת חדשה"),
    content: str("פירוט חדש"),
    due_at: str("מועד חדש ISO 8601 מוחלט"),
  }, ["task_id"]),
  fn("update_tour", "שינוי מועד, הערות או ביטול של סיור קיים לפי tour_id.", {
    tour_id: str("מזהה הסיור"),
    starts_at: str("מועד חדש ISO 8601 מוחלט"),
    notes: str("הערות"),
    cancel: { type: "boolean", description: "ביטול הסיור" },
  }, ["tour_id"]),
  fn("complete_task", "סימון משימה כהושלמה.", { task_id: str("מזהה המשימה") }, ["task_id"]),
  fn("delete_task", "מחיקת משימה.", { task_id: str("מזהה המשימה") }, ["task_id"]),
];

export const PUBLIC_PROPERTY_TOOL_DEFS = CRM_TOOL_DEFS.filter(
  (tool) => tool.function.name === "search_properties" || tool.function.name === "market_research" || tool.function.name === "web_lookup",
);

const READ_TOOL_NAMES = new Set(["search_group_posts", "scan_leads_whatsapp", "prepare_followup_drafts", "get_crm_counts", "search_contacts", "search_properties", "market_research", "web_lookup", "search_schedule"]);
const WRITE_TOOL_NAMES = new Set(CRM_TOOL_DEFS.map((t) => t.function.name).filter((name) => !READ_TOOL_NAMES.has(name)));

type RawToolCall = {
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: unknown };
};

/**
 * Translate native tool_calls into the internal CrmAction envelope executed by
 * executeCrmActions(). Unknown tools and unparsable arguments are dropped.
 */
export function toolCallsToActions(toolCalls: unknown): Record<string, any>[] {
  if (!Array.isArray(toolCalls)) return [];
  const out: Record<string, any>[] = [];
  for (const call of toolCalls as RawToolCall[]) {
    const name = String(call?.function?.name ?? "");
    if (!WRITE_TOOL_NAMES.has(name)) continue;
    const rawArgs = call?.function?.arguments;
    let args: Record<string, any> = {};
    if (typeof rawArgs === "string") {
      try {
        const p = JSON.parse(rawArgs || "{}");
        if (p && typeof p === "object") args = p as Record<string, any>;
      } catch {
        // Malformed arguments: skip this call rather than guessing.
        continue;
      }
    } else if (rawArgs && typeof rawArgs === "object") {
      args = rawArgs as Record<string, any>;
    }
    out.push({ ...args, kind: name });
  }
  return out;
}

export function hasNativeToolCall(toolCalls: unknown, name: string): boolean {
  if (!Array.isArray(toolCalls)) return false;
  return (toolCalls as RawToolCall[]).some((call) => call?.function?.name === name);
}

export function nativeToolArguments(toolCalls: unknown, name: string): Record<string, unknown>[] {
  if (!Array.isArray(toolCalls)) return [];
  const out: Record<string, unknown>[] = [];
  for (const call of toolCalls as RawToolCall[]) {
    if (call?.function?.name !== name) continue;
    const raw = call.function.arguments;
    if (raw && typeof raw === "object") out.push(raw as Record<string, unknown>);
    else if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw || "{}");
        if (parsed && typeof parsed === "object") out.push(parsed as Record<string, unknown>);
      } catch { /* malformed calls are ignored */ }
    }
  }
  return out;
}

/** Extra system-prompt clause pinning the model to native tool calling. */
export const NATIVE_TOOLS_CONTRACT = `
[NATIVE TOOL CALLING - MANDATORY]
שאלה כללית או בזמן אמת שאינה על נתוני TORAFF (שעה, מזג אוויר, חדשות, ריבית, ידע כללי) מחייבת web_lookup. נתוני המשתמש נשארים בכלים הפנימיים בלבד.
כל בקשת ספירה עדכנית, כולל "כמה אנשי קשר יש", מחייבת קריאה ל-get_crm_counts. אין לנחש מספרים מהיסטוריית השיחה.
כל בקשה לרשימת אנשי קשר או נכסים מחייבת search_contacts או search_properties. אין ליצור SQL לקריאות אלה.
בקשה לסרוק, לבדוק או לסכם קבוצת וואטסאפ ("תסרקי את הקבוצה X") מחייבת search_group_posts עם שם הקבוצה; לעולם לא לענות שאין אפשרות לסרוק קבוצות.
בקשה לעבור על הלידים או על שיחות הוואטסאפ מהימים האחרונים, לסרוק, לסכם או להציע פעולות מחייבת scan_leads_whatsapp. בקשה מפורשת להכין טיוטות הודעה למי שלא ענה מחייבת prepare_followup_drafts. אף אחת מהן אינה search_contacts.
אין לך כלי שכותב טיוטות להודעות בתוך קבוצות וואטסאפ. אם התבקשת לעבור על קבוצות, אמרי זאת במפורש והפני למסך "ניטור והתערבות בקבוצות". לעולם אל תבטיחי יכולת שאין לך כלי עבורה.
כל שאלה על משימות, תזכורות או סיורים מחייבת search_schedule. שינוי מועד או ביטול מתבצעים בכלים update_task או update_tour עם המזהה שהתקבל, ללא שאלה חוזרת כשהפרטים ידועים.
כל שאלה על שווי נכס, מחיר מומלץ, טווח מחירים, הערכת שווי, השוואת נכסים (CMA) או מצב השוק ברחוב מחייבת קריאה ל-market_research באותו תור. לכלי הזה יש גישה מלאה לעסקאות היסטוריות, למודעות עבר ולמודעות שהוסרו מהמקור (עסקאות שנסגרו בסבירות גבוהה), ולא רק לנכסים פעילים. אסור לומר שאין גישה לעסקאות שהושלמו או שהמידע מוגבל למלאי פעיל.
search_properties מסנן בקשיחות לפי התקציב: חובה להעביר את התקציב שהלקוח ציין ב-max_price, את סוג העסקה ב-deal_type ואת העיר והחדרים אם צוינו. בקשת נכסים מחייבת קריאה לכלי באותו תור, בלי הודעת המתנה או הבטחה לחזור מאוחר יותר. הכלי מרחיב את החיפוש בצעדים קטנים בלבד (עד 30%) ומסמן חלופות מעל התקציב. אסור להציג נכס שהכלי לא החזיר, ואסור להציג נכס יקר בהרבה מהתקציב כאילו הוא מתאים. אם הכלי מחזיר מערך ריק, שאל שאלה אחת בלבד: האם להעלות מעט את התקציב או לחפש באזור סמוך.
כל כתיבה ל-CRM (הוספה, עדכון, מחיקה, איחוד, הערות, שיחות, תזכורות, משימות) מתבצעת
אך ורק דרך קריאות הכלים הנייטיביות (function calling) שסופקו לך. אסור לחלוטין לכתוב
JSON, מעטפת actions, code fences, SQL של כתיבה, שמות שדות או UUID בתוך הטקסט שהמשתמש רואה.
אתה מפעיל את הכלים ישירות, ואת התשובה למשתמש כותב בעברית טבעית ומקצועית בלבד.
אסור לך להצהיר שפעולה בוצעה לפני שהכלי הוחזר בהצלחה; הדיווח הסופי נוצר מהתוצאה האמיתית במערכת.

[הוספת נכס מטקסט חופשי - חובה]
1. מפה כל פרט לשדה המובנה המתאים: כתובת, עיר, שכונה, חדרים, מ"ר, קומה, מחיר, סוג עסקה, תאריך כניסה.
2. כל פרט שאין לו שדה מובנה (מצב הדירה, מרחב מוגן/ממ"ד/ממ"ק, כיווני אוויר, מרפסת, מחסן,
   נגישות, מצב הבניין, מיקום וסביבה, ארנונה, ועד בית, ריהוט, הערות בעל הנכס) נכנס ל-extra_details
   כשורות עבריות מסודרות "תווית: ערך". אסור להשמיט אפילו פרט אחד מהטקסט המקורי.
3. אם הוזכרו שם או טלפון של בעל הנכס - העבר owner_name / owner_phone באותה קריאה. המערכת מאתרת
   או פותחת כרטיס איש קשר ומקשרת אותו לנכס לבד.
4. אפס חיכוך: לעולם אל תעצור יצירת נכס ואל תבקש פרטים שכבר נמצאים בטקסט. צור, ואז דווח בעברית
   קצרה מה נוצר, אילו פרטים נשמרו בהערות, ולמי הנכס קושר.
[פתיחת או עדכון כרטיס לקוח - חובה]
מפה כל פרט מהבקשה לשדה המובנה המתאים, כולל lead_kind, עיר, שכונה, כתובת, תקציב מדויק, סוג נכס, חדרים, שטח, מימון, דרישות והערות. כל דרישה נוספת נכנסת ל-preferences; כל פרט אחר ל-extra_details. raw_details שומר את פרטי הבקשה המקורית. אין להשמיט פרטים ואין להסתפק בשם ובטלפון. קונה מוגדר buyer ושוכר renter. אין להמציא דרישות, ואין לשנות מגדר שמור.
`.trim();

