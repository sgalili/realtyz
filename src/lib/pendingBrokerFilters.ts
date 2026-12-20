import { discoveryInProgress } from './adminImportPresentation';
import type { DiscoveryRowState } from './brokerDiscoveryPriority';

export const pendingBrokerOptions = [
  ['missing', 'מספרי וואטסאפ חסרים'],
  ['found', 'מספרי וואטסאפ שאותרו'],
  ['waiting', 'מספרי וואטסאפ שממתינים לאיתור'],
  ['unverified', 'חשבונות לא מאומתים'],
  ['verified', 'חשבונות מאומתים'],
  ['failed', 'חשבונות שלא הצלחנו לאמת'],
  ['gender', 'לא הוגדר מגדר'],
  ['note', 'הערה פעילה'],
] as const;
export type PendingBrokerFilter = 'all' | typeof pendingBrokerOptions[number][0];
export type PendingBrokerFacts = { user_id: string; whatsapp_phone?: string | null; license_verified?: boolean; registry_no_match?: boolean; gender?: string | null; active_note?: boolean };
export function matchesPendingBroker(row: PendingBrokerFacts, filter: PendingBrokerFilter, states: ReadonlyMap<string, DiscoveryRowState>): boolean {
  const state = states.get(row.user_id);
  const found = !!row.whatsapp_phone;
  switch (filter) {
    case 'missing': return !found;
    case 'found': return found;
    case 'waiting': return !found && discoveryInProgress(state?.source_status ?? undefined, state?.scanner_status ?? undefined);
    case 'unverified': return !row.license_verified;
    case 'verified': return !!row.license_verified;
    case 'failed': return !row.license_verified && !!row.registry_no_match;
    case 'gender': return row.gender !== 'male' && row.gender !== 'female';
    case 'note': return !!row.active_note;
    default: return true;
  }
}
export function pendingBrokerCounts(rows: PendingBrokerFacts[], states: ReadonlyMap<string, DiscoveryRowState>) {
  return Object.fromEntries(pendingBrokerOptions.map(([key]) => [key, rows.filter(row => matchesPendingBroker(row, key, states)).length])) as Record<Exclude<PendingBrokerFilter, 'all'>, number>;
}
/** The automatic reply mode each waiting account is in, for the second group of the same menu. */
export const replyModeOptions = [
  ['mode_auto_rita', 'מענה אוטומטי בשם ריטה'],
  ['mode_auto_self', 'מענה אוטומטי בשמי'],
  ['mode_semi_rita', 'חצי אוטומטי בשם ריטה'],
  ['mode_semi_self', 'חצי אוטומטי בשמי'],
  ['mode_off', 'התראה בלבד'],
] as const;
export type ReplyModeFilter = typeof replyModeOptions[number][0];
export const isReplyModeFilter = (value: string): value is ReplyModeFilter => replyModeOptions.some(([key]) => key === value);
export function replyModeKey(mode: 'off' | 'semi' | 'autopilot', identity: 'self' | 'rita'): ReplyModeFilter {
  return mode === 'off' ? 'mode_off' : `mode_${mode === 'autopilot' ? 'auto' : 'semi'}_${identity}` as ReplyModeFilter;
}

/** The WhatsApp state of the latest invitation or Rita message, for the third group of the same menu. */
export const deliveryOptions = [
  ['delivery_read', 'ההודעה נקראה'],
  ['delivery_delivered', 'ההודעה נמסרה ולא נקראה'],
  ['delivery_sent', 'ההודעה נשלחה ולא נמסרה'],
  ['delivery_failed', 'ההודעה לא נמסרה (שגיאה)'],
] as const;
export type DeliveryFilter = typeof deliveryOptions[number][0];
export const isDeliveryFilter = (value: string): value is DeliveryFilter => deliveryOptions.some(([key]) => key === value);
export function deliveryKey(status: string | null | undefined): DeliveryFilter | null {
  if (status === 'read' || status === 'played') return 'delivery_read';
  if (status === 'delivered') return 'delivery_delivered';
  if (status === 'failed') return 'delivery_failed';
  if (status === 'sent' || status === 'accepted') return 'delivery_sent';
  return null;
}

/** How the broker answered the invitation, and real conversations (4 messages or more; 3 is usually invitation, auto reply, follow up). */
export const replySignalOptions = [
  ['reply_positive', 'ענו בחיוב'],
  ['reply_negative', 'ענו בשלילה או ביקשו הסרה'],
  ['chat_4plus', 'שיחה של 4 הודעות ומעלה'],
] as const;
export type ReplySignalFilter = typeof replySignalOptions[number][0];
export const isReplySignalFilter = (value: string): value is ReplySignalFilter => replySignalOptions.some(([key]) => key === value);
export type ReplySignal = { positive: boolean; negative: boolean; messages: number };
export const matchesReplySignal = (sig: ReplySignal | undefined, f: ReplySignalFilter) => !!sig && (f === 'reply_positive' ? sig.positive : f === 'reply_negative' ? sig.negative : sig.messages >= 4);
