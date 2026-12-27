// Eligibility for automated invitation batches. The server re-checks every rule before queueing.
import { brokerInvitationPhone } from '../../supabase/functions/_shared/brokerInvitationTemplate';
export type QueueChannel = 'whatsapp' | 'email';
export type QueueItem = { id: string; broker_id: string; channel: QueueChannel; batch_id: string; status: 'queued' | 'waiting_wa' | 'sending' | 'sent' | 'failed' | 'skipped' | 'returned'; error: string | null; created_at: string; updated_at: string; send_after?: string | null };
type Candidate = { user_id: string; drafts: number; whatsapp_phone?: string | null; phone?: string | null; email: string | null; email_consent_at: string | null; email_invited_at: string | null; first_login_at: string | null; is_developer?: boolean };

export function batchCandidates<T extends Candidate>(rows: T[], channel: QueueChannel, queue: QueueItem[]): T[] {
  const taken = new Set(queue.filter(q => q.channel === channel && q.status !== 'returned').map(q => q.broker_id));
  return rows.filter(r => !r.is_developer && !r.first_login_at && !taken.has(r.user_id) && (channel === 'whatsapp'
    ? r.drafts > 1 && brokerInvitationPhone(r.whatsapp_phone ?? null, r.phone ?? null) !== null
    : r.drafts >= 1 && !!r.email && !!r.email_consent_at && !r.email_invited_at));
}

export const queueStatusLabel: Record<QueueItem['status'], string> = { queued: 'בתור', waiting_wa: 'ממתין למספר וואטסאפ מיד2', sending: 'בשליחה', sent: 'נשלח', failed: 'נכשל', skipped: 'דולג', returned: 'הוחזר לממתינים' };
