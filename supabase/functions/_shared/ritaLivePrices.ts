import { anonymizeLearnedText } from "./ritaLearning.ts";
import { WALLET_BONUS_TIERS, walletPackage } from "./walletPackage.ts";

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
      Number.isFinite(welcome) && welcome > 0 ? "מתנת הצטרפות: 20 קרדיטים ועוד 5 קרדיטי בונוס יומי, 25 ביום הראשון, ואחר כך 5 קרדיטים מתנה בכל יום שמתאפסים בסוף היום" : "",
      Number.isFinite(inviter) && Number.isFinite(friend) && inviter > 0 ? `הזמן חברים: ${inviter} קרדיטים למזמין, ולחבר ${friend} קרדיטים ברגע שהוא מצטרף` : "",
    ].filter(Boolean);
    return parts.length ? `ערכים עדכניים מהמערכת (גוברים על כל מספר אחר): ${parts.join(". ")}.` : "";
  } catch { return ""; }
}

/** The live price list (action_pricing) for Rita's prompt, with the wallet link and the rule for asking the team. */
// deno-lint-ignore no-explicit-any
export async function ritaLivePriceBlock(client: any, withTeamRule = true): Promise<string> {
  let lines: string[] = [];
  let rate = 4;
  try {
    const { data: conv } = await client.from("credit_conversion_settings").select("credits_per_ils").eq("id", true).maybeSingle();
    if (Number(conv?.credits_per_ils) > 0) rate = Number(conv.credits_per_ils);
  } catch { /* the default rate */ }
  const num = (n: number) => n.toLocaleString("he-IL", { maximumFractionDigits: 2 });
  try {
    const { data } = await client.from("action_pricing").select("label_he, unit_he, price_agorot").order("sort_order");
    lines = ((data ?? []) as { label_he: string | null; unit_he: string | null; price_agorot: number | null }[])
      .filter((r) => r.label_he && Number.isFinite(Number(r.price_agorot)))
      .slice(0, 30)
      .map((r) => { const ils = Number(r.price_agorot) / 100; return `• ${r.label_he}: ${num(ils * rate)} קרדיטים${r.unit_he ? ` ל${r.unit_he}` : ""} (${num(ils)} ₪ במחיר הבסיס)`; });
  } catch { /* the static pricing facts still apply */ }
  const [learned, credits] = await Promise.all([ritaLearnedAnswersBlock(client), ritaLiveCreditsLine(client)]);
  // What one credit costs in each package, computed from the real wallet tiers, so Rita never quotes a number the wallet won't give.
  const tiers = WALLET_BONUS_TIERS.map((t) => { const p = walletPackage(t.amount, rate); return { ...t, credits: p.credits, agorot: (t.amount * 100) / p.credits }; });
  const top = tiers[tiers.length - 1];
  const base = 100 / rate;
  const packages = `מה זה קרדיט וכמה הוא עולה:
• קרדיט הוא יחידת התשלום היחידה במערכת. כל פעולה בתשלום נגרעת בקרדיטים, והמחיר מוצג לפני כל פעולה, כך שאין הפתעות ואין חיוב חודשי.
• במחיר הבסיס ₪1 = ${num(rate)} קרדיטים, כלומר קרדיט עולה ${num(base)} אגורות. בחבילות גדולות יותר מקבלים בונוס קרדיטים, ולכן קרדיט יורד עד ${num(top.agorot)} אגורות (חיסכון של ${Math.round((1 - top.agorot / base) * 100)}%).
• החבילות בארנק (סכום: קרדיטים שמתקבלים, מחיר לקרדיט):
${tiers.map((t) => `  ${num(t.amount)} ₪: ${num(t.credits)} קרדיטים${t.percent ? ` (כולל ${t.percent}% בונוס)` : ""}, ${num(t.agorot)} אגורות לקרדיט`).join("\n")}
• אפשר לטעון כל סכום בין ${num(tiers[0].amount)} ל${num(top.amount)} ₪. קרדיטים שנרכשו לא פגים.
• על מה אנחנו מחייבים: רק על פעולות שעולות לנו כסף בפועל (הודעות בערוץ הרשמי, SMS, אימייל, שיחות AI, יצירת תוכן ופרסום). ההרשמה, ניהול הלקוחות והנכסים, המטלות, החיפוש והצ'אט הבסיסי לא עולים קרדיטים, ובוואטסאפ האישי המחובר כל השליחה חינם.
איך לענות על שאלות והתנגדויות על מחיר (בכל ערוץ, בקצרה, בפשטות ובביטחון):
• "יקר לי": הראי בחשבון פשוט כמה עולה תהליך שלם עד ליד, בדרך כלל כמה שקלים בודדים, לעומת עמלה על עסקה אחת. הזכירי שמתחילים בחינם: 20 קרדיטים מתנה בהצטרפות, ועוד 5 קרדיטים מתנה בכל יום.
• "אפשר לנסות בחינם?": כן. 25 קרדיטים כבר ביום הראשון (20 מתנה ועוד 5 יומיים), ובכל יום עוד 5 קרדיטים מתנה שמתאפסים בסוף היום, גם אם לא השתמשו בהם.
• "אני לא רוצה מנוי": אין מנוי חובה. משלמים רק על מה שמשתמשים, והמחיר מוצג לפני כל פעולה.
• "מה אם לא אשתמש": קרדיטים שנרכשו לא פגים. אפשר להתחיל בחבילה קטנה של ${num(tiers[0].amount)} ₪.
• "מה ההבדל בין החבילות": רק המחיר לקרדיט. ככל שהחבילה גדולה יותר, כל קרדיט זול יותר, עד ${Math.round((1 - top.agorot / base) * 100)}% חיסכון.
• "למה לשלם כשיש וואטסאפ": עם וואטסאפ אישי מחובר השליחה חינם; הקרדיטים הם לערוצים ולכלים הנוספים.
לעולם אל תצייני מחיר לקרדיט, אחוז הנחה או חבילה שלא מופיעים כאן.`;
  return [
    lines.length ? `המחירון העדכני בקרדיטים לכל פעולה:\n${lines.join("\n")}` : "",
    lines.length ? "שני סוגי שיחות AI עם מחיר שונה: שיחת טלפון AI (ריטה מתקשרת לטלפון) ושיחה קולית עם ריטה באפליקציה (שיחה קולית בצ'אט). כששואלים כמה עולה שיחת AI בלי לציין איזו, צייני את שני המחירים מהמחירון למעלה, כל אחד בשמו. לעולם אל תערבבי ביניהם." : "",
    packages,
    lines.length ? "כשנשאלת על מחיר או כמה זמן הקרדיטים מספיקים, חשבי מהמחירון דוגמה אמיתית מלאה מתחילת התהליך ועד ליד, למשל: כתיבת פוסט לנכס, פרסום בעשרים קבוצות וואטסאפ, מענה לעשר פניות וקביעת סיור. פרטי כל שלב ומחירו בקרדיטים, ואת הסכום הכולל בקרדיטים ובשקלים. השתמשי רק במחירים שמופיעים כאן." : "",
    credits,
    learned,
    "בכל תשובה על מחיר הוסיפי את הקישור למחירון המלא בארנק: https://toraff.co.il/wallet",
    withTeamRule ? RITA_TEAM_ESCALATION_RULE : "",
  ].filter(Boolean).join("\n");
}

export const RITA_TEAM_ESCALATION_RULE = `כשאת לא בטוחה בתשובה (מחיר שלא מופיע כאן, יכולת שאינך יודעת אם קיימת, מסך שאינו במפת האפליקציה, תקלה, החזר כספי או בקשה חריגה), אל תמציאי. כתבי בחום שאת בודקת עם הצוות וחוזרת עם תשובה, והוסיפי בסוף ההודעה שורה אחת בדיוק: [[לצוות: השאלה בקצרה]]. נסחי את השאלה לצוות כשאלה כללית שמתאימה לכל משתמש, בלי שמות, טלפונים, כתובות או פרטי חשבון. השורה הזאת לא מוצגת לפונה ונשלחת לצוות TORAFF.`;
