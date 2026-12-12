export type PersonalWaSendResultJob = {
  id: string; batch: string | null; target: string; status: string; error: string | null;
  scheduled: string; body: string; acceptedAt: string | null; providerId: string | null; deliveryStatus: string | null;
};
export function personalWaResultState(job: PersonalWaSendResultJob) {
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