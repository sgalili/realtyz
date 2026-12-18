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
  let learned: string[] = [];
  try {
    const { data } = await client.from("rita_team_answers").select("question, answer").eq("active", true).order("created_at", { ascending: false }).limit(40);
    learned = ((data ?? []) as { question: string; answer: string }[]).map((r) => `• ש: ${r.question.slice(0, 200)}\n  ת: ${r.answer.slice(0, 500)}`);
  } catch { /* no learned answers yet */ }
  return [
    lines.length ? `המחירון העדכני (בשקלים, נגרע בקרדיטים לפי שער המערכת):\n${lines.join("\n")}` : "",
    lines.length ? "כשנשאלת על מחיר או כמה זמן הקרדיטים מספיקים, חשבי מהמחירון דוגמה אמיתית מלאה מתחילת התהליך ועד ליד, למשל: כתיבת פוסט לנכס, פרסום בעשרים קבוצות וואטסאפ, מענה לעשר פניות וקביעת סיור. פרטי כל שלב ומחירו, ואת הסכום הכולל בשקלים. השתמשי רק במחירים שמופיעים כאן." : "",
    learned.length ? `תשובות שצוות TORAFF כבר נתן לשאלות קודמות. הן מחייבות, ענייני לפיהן בלי לשאול שוב:\n${learned.join("\n")}` : "",
    "בכל תשובה על מחיר הוסיפי את הקישור למחירון המלא בארנק: toraff.co.il/wallet",
    withTeamRule ? RITA_TEAM_ESCALATION_RULE : "",
  ].filter(Boolean).join("\n");
}

export const RITA_TEAM_ESCALATION_RULE = `כשאת לא בטוחה בתשובה (מחיר שלא מופיע כאן, יכולת שאינך יודעת אם קיימת, תקלה, החזר כספי או בקשה חריגה), אל תמציאי. כתבי בחום שאת בודקת עם הצוות וחוזרת עם תשובה, והוסיפי בסוף ההודעה שורה אחת בדיוק: [[לצוות: השאלה בקצרה]]. השורה הזאת לא מוצגת לפונה ונשלחת לצוות TORAFF.`;
