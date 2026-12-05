export const PERSONAL_WA_SETUP_REQUEST_PREFIX = 'היי ריטה, אשמח להצטרף עם חשבון הוואטסאפ האישי שלי ל־3 ימי הניסיון ב־TORAFF.';

export function personalWaSetupRequest(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
  const formatted = /^05\d{8}$/.test(local) ? `${local.slice(0, 3)}-${local.slice(3)}` : local;
  return `${PERSONAL_WA_SETUP_REQUEST_PREFIX}\nהמספר שלי: ${formatted}`;
}

export function isPersonalWaSetupRequest(text: string): boolean {
  const clean = text.trim().normalize('NFC');
  return clean.startsWith(PERSONAL_WA_SETUP_REQUEST_PREFIX.normalize('NFC')) && clean.length <= PERSONAL_WA_SETUP_REQUEST_PREFIX.length + 40;
}

export function personalWaSetupReply(): string {
  return `היי, כאן ריטה מ־TORAFF. קיבלתי את בקשתך לחיבור הוואטסאפ האישי לניסיון.

בחיבור אפשר:
• לפרסם בקבוצות WhatsApp
• לפרסם סטטוסים
• להפעיל את ריטה במצב אוטומטי
• לשמור על תקשורת שוטפת עם אנשי קשר

חשוב להימנע מקמפיינים המוניים ומתוכן חוזר. קראו את מדריך הפעילות הבטוחה לפני שליחה כדי להפחית את הסיכון להגבלה או חסימה.

חזרו למסך הקמפיינים ב־TORAFF כדי להשלים את החיבור באמצעות קוד או QR. אני כאן אם תצטרכו עזרה.`;
}
