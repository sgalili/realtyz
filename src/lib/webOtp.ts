/** SMS line that lets Android Chrome (WebOTP) read the code; it must be the message's last line. */
export function webOtpSmsLine(code: string, host = 'toraff.co.il'): string {
  return `@${host} #${code}`;
}

/**
 * Android Chrome only: waits for the login SMS and returns its code after the user taps Allow.
 * Resolves null where WebOTP is unavailable (iOS uses autocomplete one-time-code instead) or on abort.
 */
export async function readWebOtp(signal: AbortSignal): Promise<string | null> {
  if (typeof window === 'undefined' || !('OTPCredential' in window) || !navigator.credentials?.get) return null;
  try {
    const credential = await navigator.credentials.get({ otp: { transport: ['sms'] }, signal } as CredentialRequestOptions) as (Credential & { code?: string }) | null;
    const code = String(credential?.code ?? '').replace(/\D/g, '');
    return code || null;
  } catch {
    return null;
  }
}
