export type WaAvatarStatus =
  | 'updated'
  | 'no_photo'
  | 'invalid_phone'
  | 'connection_missing'
  | 'connection_unauthorized'
  | 'permission_denied'
  | 'not_whatsapp'
  | 'rate_limited'
  | 'network_error'
  | 'provider_error'
  | 'save_failed';

export interface WaAvatarDiagnostic {
  lead_id: string;
  full_name: string | null;
  phone: string | null;
  normalized_phone: string | null;
  status: WaAvatarStatus;
  reason: string;
  checked_at: string;
}

/** E.164 digits for Green API; Israeli local numbers become 9725XXXXXXXX. */
export function normalizeWhatsAppDigits(raw: unknown): string | null {
  const source = String(raw ?? '').trim();
  if (/[a-z\u05d0-\u05ea]/i.test(source)) return null;
  let digits = source.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) {
    if (!/^05\d{8}$/.test(digits)) return null;
    digits = `972${digits.slice(1)}`;
  }
  if (digits.startsWith('972') && !/^9725\d{8}$/.test(digits)) return null;
  if (!/^\d{8,15}$/.test(digits) || /^(\d)\1+$/.test(digits)) return null;
  return digits;
}

export function avatarConnectionDiagnostic(reason: string): Pick<WaAvatarDiagnostic, 'status' | 'reason'> {
  return {
    status: reason === 'credentials_missing' ? 'connection_missing' : 'connection_unauthorized',
    reason: reason === 'credentials_missing'
      ? 'לא נמצא חיבור Green API פעיל לקריאת תמונות פרופיל. יש לחבר ולאמת חשבון WhatsApp מתאים.'
      : 'חיבור WhatsApp קיים אך אינו מורשה או מחובר כרגע. יש לחבר מחדש את החשבון ולנסות שוב.',
  };
}

export function avatarProviderDiagnostic(httpStatus: number, networkError = false): Pick<WaAvatarDiagnostic, 'status' | 'reason'> {
  if (networkError) return { status: 'network_error', reason: 'שגיאת רשת או פסק זמן בעת הפנייה לשירות התמונות של WhatsApp.' };
  if (httpStatus === 401 || httpStatus === 403) return { status: 'permission_denied', reason: `שירות התמונות דחה את ההרשאה (HTTP ${httpStatus}). יש לבדוק את חיבור Green API וההרשאות.` };
  if (httpStatus === 429) return { status: 'rate_limited', reason: 'שירות התמונות הגביל זמנית את קצב הבקשות. ניתן לנסות שוב מאוחר יותר.' };
  if (httpStatus === 400 || httpStatus === 404) return { status: 'not_whatsapp', reason: `WhatsApp לא זיהה מספר זה כחשבון פעיל או שהמספר אינו תקין (HTTP ${httpStatus}).` };
  return { status: 'provider_error', reason: `שירות התמונות של WhatsApp נכשל (HTTP ${httpStatus || 0}).` };
}

export const NO_WHATSAPP_PHOTO_REASON = 'המספר פעיל ב־WhatsApp אך לא הוחזרה תמונה: אין לו תמונת פרופיל או שהגדרות הפרטיות שלו מסתירות אותה מאיתנו (WhatsApp אינו מבחין בין השניים).';
export const NOT_ON_WHATSAPP_REASON = 'המספר אינו רשום ב־WhatsApp, ולכן אין תמונת פרופיל.';
export const INVALID_WHATSAPP_PHONE_REASON = 'מספר הטלפון אינו תקין ולא ניתן לנרמל אותו למספר WhatsApp בפורמט בינלאומי.';
export const AVATAR_SAVE_FAILED_REASON = 'התמונה נמצאה אך שמירתה בכרטיס איש הקשר נכשלה.';
