export type OutreachSender = { phoneNumberId: string; token: string; version: string };
/** Only already-authorized workspace rows or explicit platform credentials may be supplied. */
export function selectOutreachSender(configs: Record<string, unknown>[], platform: Record<string, unknown>): OutreachSender | null {
  for (const config of [...configs, platform]) {
    const phoneNumberId = String(config['phone_number_id'] ?? '');
    const token = String(config['access_token'] ?? '');
    const version = String(config['api_version'] ?? 'v25.0');
    if (phoneNumberId && token && /^v\d+\.0$/.test(version)) return { phoneNumberId, token, version };
  }
  return null;
}
export const BROKER_LOGIN_VOICE_DELAY_MS = 0;
