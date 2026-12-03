export const SIGNATURE_STATUS_HE: Record<string, string> = {
  draft: 'טיוטה',
  sent: 'ממתין לחתימה',
  awaiting_signature: 'ממתין לחתימה',
  viewed: 'נצפה, טרם נחתם',
  signed: 'נחתם',
  approved: 'אושר',
  expired: 'פג תוקף',
  cancelled: 'בוטל',
};

export function signatureStatusHebrew(status: unknown): string {
  const key = String(status ?? '').trim();
  return SIGNATURE_STATUS_HE[key] ?? 'סטטוס לא ידוע';
}

export function isPendingSignatureStatus(status: unknown): boolean {
  return ['draft', 'sent', 'awaiting_signature', 'viewed'].includes(String(status ?? ''));
}
