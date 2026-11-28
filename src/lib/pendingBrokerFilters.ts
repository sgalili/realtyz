import { discoveryInProgress } from './adminImportPresentation';
import type { DiscoveryRowState } from './brokerDiscoveryPriority';

export const pendingBrokerOptions = [
  ['missing', 'מספרי וואטסאפ חסרים'],
  ['found', 'מספרי וואטסאפ שאותרו'],
  ['waiting', 'מספרי וואטסאפ שממתינים לאיתור'],
  ['unverified', 'חשבונות שלא אומתו'],
  ['verified', 'רק חשבונות שאומתו'],
  ['failed', 'חשבונות שלא הצלחנו לאמת'],
  ['gender', 'ועדיין לא הוגדר זכר נקבה'],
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