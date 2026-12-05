// Live web knowledge for Rita (chat and phone): Gemini 2.5 Flash with Google Search grounding.
// Used only for general/real-time questions that TORAFF's own data does not answer.
export const WEB_LOOKUP_MODEL = "google/gemini-3.8-flash";

export function israelNow(date = new Date()): string {
  return new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "full", timeStyle: "short" }).format(date);
}

export async function groundedWebAnswer(question: string, opts: { voice?: boolean } = {}): Promise<string> {
  const key = Deno.env.get("LOVABLE_API_KEY");
  const q = String(question ?? "").trim().slice(0, 800);
  if (!key || !q) return "";
  const style = opts.voice
    ? "ענה בעברית טבעית ומדוברת לשיחת טלפון: משפט אחד או שניים, בלי רשימות, בלי קישורים ובלי סימנים."
    : "ענה בעברית ברורה וקצרה. אפשר לציין מקור בשמו כשזה עוזר.";
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: WEB_LOOKUP_MODEL,
      max_tokens: opts.voice ? 300 : 700,
      tools: [{ type: "google_search" }],
      messages: [
        { role: "system", content: `את ריטה מ-TORAFF. התאריך והשעה עכשיו בישראל: ${israelNow()}. השתמשי בחיפוש בגוגל לכל מידע עדכני (מזג אוויר, חדשות, ריבית, נתוני שוק ציבוריים). אל תמציאי עובדות; אם לא נמצא מידע אמין, אמרי זאת בקצרה. ${style}` },
        { role: "user", content: q },
      ],
    }),
  });
  if (!res.ok) { console.error("[web_lookup] gateway", res.status, (await res.text()).slice(0, 300)); return ""; }
  const data = await res.json();
  return String(data?.choices?.[0]?.message?.content ?? "").replace(/[—–]/g, ",").trim();
}
