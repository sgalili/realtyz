import { anonymizeLearnedText } from "./ritaLearning.ts";

/** Generic answers the TORAFF team gave to questions Rita escalated. Read by every channel. */
// deno-lint-ignore no-explicit-any
export async function ritaLearnedAnswersBlock(client: any): Promise<string> {
  try {
    const { data } = await client.from("rita_team_answers").select("question, answer").eq("active", true).order("created_at", { ascending: false }).limit(40);
    const learned = ((data ?? []) as { question: string; answer: string }[])
      .map((r) => `• ש: ${anonymizeLearnedText(r.question).slice(0, 200)}\n  ת: ${anonymizeLearnedText(r.answer).slice(0, 500)}`);
    return learned.length ? `תשובות שצוות TORAFF כבר נתן לשאלות קודמות. הן מחייבות, ענייני לפיהן בלי לשאול שוב:\n${learned.join("\n")}` : "";
  } catch { return ""; }
}

/** The live welcome gift and invite bonus (both configurable by Super Admin), so Rita never quotes old numbers. */
// deno-lint-ignore no-explicit-any
export async function ritaLiveCreditsLine(client: any): Promise<string> {
  try {
    const [signup, invite] = await Promise.all([
      client.from("signup_bonus_settings").select("bonus_credits").eq("id", true).maybeSingle(),
      client.from("invite_bonus_settings").select("referrer_credits, friend_credits").eq("id", true).maybeSingle(),
    ]);
    const welcome = Number(signup?.data?.bonus_credits);
    const inviter = Number(invite?.data?.referrer_credits);
    const friend = Number(invite?.data?.friend_credits);
    const parts = [
      Number.isFinite(welcome) && welcome > 0 ? `מתנת הצטרפות: ${welcome} קרדיטים` : "",
      Number.isFinite(inviter) && Number.isFinite(friend) && inviter > 0 ? `הזמן חברים: ${inviter} קרדיטים למזמין, ולחבר ${friend} קרדיטים ברגע שהוא מצטרף` : "",
    ].filter(Boolean);
    return parts.length ? `ערכים עדכניים מהמערכת (גוברים על כל מספר אחר): ${parts.join(". ")}.` : "";
  } catch { return ""; }
}

/** The live price list (action_pricing) for Rita's prompt, with the wallet link and the rule for asking the team. */
// deno-lint-ignore no-explicit-any
export async function ritaLivePriceBlock(client: any, withTeamRule = true): Promise<string> {
  let lines: string[] = [];
  try {
    const { data } = await client.from("action_pricing").select("label_he, unit_he, price_agorot").order("sort_order");
    lines = ((data ?? []) as { label_he: string | null; unit_he: string | null; price_agorot: number | null }[])
      .filter((r) => r.label_he && Number.isFinite(Number(r.price_agorot)))
      .slice(0, 30)
      .map((r) => `• ${r.label_he}: ${(Number(r.price_agorot) / 100).toLocaleString("he-IL", { maximumFractionDigits: 2 })} ₪${r.unit_he ? ` ל${r.unit_he}` : ""}`);
  } catch { /* the static pricing facts still apply */ }
  const [learned, credits] = await Promise.all([ritaLearnedAnswersBlock(client), ritaLiveCreditsLine(client)]);
  return [
    lines.length ? `המחירון העדכני (בשקלים, נגרע בקרדיטים לפי שער המערכת):\n${lines.join("\n")}` : "",
    lines.length ? "כשנשאלת על מחיר או כמה זמן הקרדיטים מספיקים, חשבי מהמחירון דוגמה אמיתית מלאה מתחילת התהליך ועד ליד, למשל: כתיבת פוסט לנכס, פרסום בעשרים קבוצות וואטסאפ, מענה לעשר פניות וקביעת סיור. פרטי כל שלב ומחירו, ואת הסכום הכולל בשקלים. השתמשי רק במחירים שמופיעים כאן." : "",
    credits,
    learned,
    "בכל תשובה על מחיר הוסיפי את הקישור למחירון המלא בארנק: toraff.co.il/wallet",
    withTeamRule ? RITA_TEAM_ESCALATION_RULE : "",
  ].filter(Boolean).join("\n");
}

export const RITA_TEAM_ESCALATION_RULE = `כשאת לא בטוחה בתשובה (מחיר שלא מופיע כאן, יכולת שאינך יודעת אם קיימת, מסך שאינו במפת האפליקציה, תקלה, החזר כספי או בקשה חריגה), אל תמציאי. כתבי בחום שאת בודקת עם הצוות וחוזרת עם תשובה, והוסיפי בסוף ההודעה שורה אחת בדיוק: [[לצוות: השאלה בקצרה]]. נסחי את השאלה לצוות כשאלה כללית שמתאימה לכל משתמש, בלי שמות, טלפונים, כתובות או פרטי חשבון. השורה הזאת לא מוצגת לפונה ונשלחת לצוות TORAFF.`;
