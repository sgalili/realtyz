export type CallbackPhoneChallenge = { status?: string | null; otp_verified_at?: string | null; cleared_until?: string | null };

export function hasVerifiedCallbackPhone(challenges: CallbackPhoneChallenge[] | null | undefined, now = Date.now()): boolean {
  return (challenges ?? []).some(row => row.status === 'cleared' && !!row.otp_verified_at && Number.isFinite(new Date(String(row.cleared_until)).getTime()) && new Date(String(row.cleared_until)).getTime() > now);
}
