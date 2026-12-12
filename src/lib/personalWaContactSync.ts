import { mergePersonalWaRecipients, type PersonalWaRecipient } from './personalWaRecipients';

export const CONTACT_SYNC_BATCH = 12;
export function contactAvatarResult(value: unknown): { valid: boolean; value: Record<string, unknown> } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { valid: false, value: {} };
  const record = value as Record<string, unknown>;
  return { valid: typeof record['urlAvatar'] === 'string' || record['available'] === false, value: record };
}
/** An authoritative address book controls membership; saved details fill gaps only. */
export function prepareContactSync(live: PersonalWaRecipient[], saved: PersonalWaRecipient[]) {
  return mergePersonalWaRecipients(live, saved);
}
export function applyContactSyncDetails(rows: PersonalWaRecipient[], details: { id: string; name: string | null; photo: string | null }[]) {
  const byId = new Map(details.map(row => [row.id, row]));
  return rows.map(row => {
    const detail = byId.get(row.id);
    if (!detail) return row;
    // A successful empty avatar response removes a deleted/private photo. Failed reads never enter this map.
    return { ...row, name: row.name !== row.id ? row.name : detail.name || row.name, photo: detail.photo };
  });
}