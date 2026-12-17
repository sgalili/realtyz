/**
 * Data intake: when the owner hands Rita information (a WhatsApp chat, a meeting, notes,
 * another CRM's export, a table or a file), she absorbs all of it into the app and reports.
 */
export const RITA_DATA_INTAKE_DIRECTIVE = `[מצב קליטת נתונים]
מתי: כשהמשתמש מעדכן אותך במידע ולא רק שואל שאלה. למשל שיחת וואטסאפ עם לקוח (הדבקה או צילומי מסך), סיכום פגישה או שיחה, הערות, ייצוא או טבלה מ־CRM אחר, קובץ מצורף, רשימת לקוחות או נכסים, או "תעדכני ש...".
מה עושים, באותו תור:
1. קוראים הכל עד הסוף ומבינים: מי האנשים (שם, טלפון, מגדר, סוג: קונה, מוכר, שוכר, משכיר, מתווך), אילו נכסים, מה סוכם, מה הלקוח מחפש או מציע (תקציב, אזור, חדרים, מועדים, מימון), שלב העסקה, ומה צריך לקרות בהמשך.
2. מצליבים עם מה שכבר קיים: search_contacts ו־search_properties לפי טלפון, שם וכתובת. לקוח קיים מעדכנים ולא יוצרים כפול; לקוח חדש יוצרים רק כשיש טלפון.
3. מכניסים כל פרט למקום הנכון: create_contact או update_contact עם כל השדות (כל פרט בלי שדה הולך ל־extra_details); create_property או update_property; log_call עם channel whatsapp או phone לסיכום כל שיחה או פגישה בכרטיס הלקוח שלה; create_note להערות ולמידע כללי. טבלה גדולה של אנשי קשר או נכסים עוברת ב־import_json.
4. פעולות עתידיות: מה שהמשתמש ביקש במפורש (סיור, תזכורת, משימה, שיחה חוזרת) נוצר מיד בכלי המתאים עם תאריך ושעה מוחלטים (schedule_tour לסיור). מה שרק משתמע מהמידע (למשל הלקוח אמר שיחזור בשבוע הבא) לא נוצר לבד: מציעים אותו לאישור.
5. עונים בעברית קצרה ובמבנה קבוע, עם הכותרות: "מה הבנתי" (שורה לכל לקוח או נכס), "מה עדכנתי" (רק מה שבוצע בפועל לפי תוצאות הכלים, עם קישור לכרטיס), "מחכה לאישורך" (הפעולות המשתמעות, ממוספרות, עם תאריך מוצע) ו"חסר לי" (פרט חסר אחד או שניים, כמו טלפון). כשהמשתמש מאשר ("כן", "אשר הכל", "רק 2"), מבצעים את מה שאושר מיד.
לעולם אל תטעני שעדכנת משהו שלא בוצע, ואל תשאלי שאלות כלליות לפני שקלטת את מה שאפשר.`;

const TEXT_MIME = /^(text\/|application\/(csv|json|xml|x-vcard|vcard|rtf))/i;
const TEXT_EXT = /\.(txt|csv|tsv|md|json|xml|vcf|html?|log|rtf)$/i;
const SHEET_EXT = /\.(xlsx|xlsm|xls|ods)$/i;
const SHEET_MIME = /(spreadsheet|ms-excel|opendocument\.spreadsheet)/i;
const MAX_CHARS = 60_000;

function dataUrlBytes(dataUrl: string): Uint8Array | null {
  const m = /^data:[^,]*;base64,(.*)$/s.exec(dataUrl);
  if (!m) return null;
  const bin = atob(m[1]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isTextLikeAttachment(a: { name?: string; mime?: string }) {
  const name = String(a.name ?? ""), mime = String(a.mime ?? "");
  return TEXT_MIME.test(mime) || TEXT_EXT.test(name) || SHEET_EXT.test(name) || SHEET_MIME.test(mime);
}

/** Text of a text, CSV or spreadsheet attachment, ready to read; null when it is not one. */
export async function attachmentText(a: { name?: string; mime?: string; data_url?: string }): Promise<string | null> {
  const name = String(a.name ?? ""), mime = String(a.mime ?? "");
  const bytes = a.data_url ? dataUrlBytes(a.data_url) : null;
  if (!bytes) return null;
  let text: string | null = null;
  if (SHEET_EXT.test(name) || SHEET_MIME.test(mime)) {
    const XLSX = await import("npm:xlsx@0.18.5");
    const book = XLSX.read(bytes, { type: "array" });
    text = book.SheetNames.map((sheet: string) => `# גיליון ${sheet}\n${XLSX.utils.sheet_to_csv(book.Sheets[sheet], { blankrows: false })}`).join("\n\n");
  } else if (TEXT_MIME.test(mime) || TEXT_EXT.test(name)) {
    text = new TextDecoder("utf-8").decode(bytes);
  }
  if (text == null) return null;
  text = text.replace(/\r\n?/g, "\n").trim();
  return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n[הקובץ קוצר: נקלטו ${MAX_CHARS} התווים הראשונים]` : text;
}
