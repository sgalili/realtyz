export type PersonalWaSendResultJob = {
  targetRef?: string | null; instanceId?: string | null; photo?: string | null;
  id: string; batch: string | null; target: string; status: string; error: string | null;
  scheduled: string; body: string; acceptedAt: string | null; providerId: string | null; deliveryStatus: string | null;
};
export function personalWaResultState(job: PersonalWaSendResultJob) {
  if (!job.providerId && /uncertain_(provider_response|delivery_review)/.test(job.error ?? '')) return 'השליחה לא אומתה';
  if (job.deliveryStatus === 'read') return 'נקראה';
  if (job.deliveryStatus === 'delivered') return 'נמסרה';
  if (job.deliveryStatus === 'sent') return 'נשלחה';
  if (job.deliveryStatus === 'failed' || job.status === 'failed') return 'נכשלה';
  if (job.providerId && job.status === 'completed') return 'התקבלה בוואטסאפ';
  if (job.status === 'cancelled') return 'בוטלה';
  if (job.status === 'processing') return 'נשלחת';
  return job.error?.includes('provider_rate_limit') ? 'ממתינה לאחר עומס' : 'בתור';
}
export function personalWaResultTime(job: PersonalWaSendResultJob) {
  return job.providerId && job.acceptedAt ? job.acceptedAt : job.scheduled;
}
export function personalWaResultError(error: string | null) {
  if (/group_admin_only|forbidden/i.test(error ?? '')) return 'לא נשלחה: רק מנהלי הקבוצה יכולים לפרסם בה, או שהקבוצה חסמה את השליחה.';
  if (error?.includes('provider_read_unavailable')) return 'בדיקת החיבור לא הושלמה ולא בוצעה בקשת שליחה.';
  if (/uncertain_(provider_response|delivery_review)/.test(error ?? '')) return 'לא התקבל אישור ודאי לשליחה. לא תתבצע שליחה חוזרת אוטומטית כדי למנוע הודעה כפולה.';
  return error?.replace(/\s*\([^)]*provider[^)]*\)/g, '') ?? null;
}
