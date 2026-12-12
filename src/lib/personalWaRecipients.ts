import { personalWaAvatar } from './personalWaAvatar';
export type PersonalWaRecipient = { id: string; name: string; photo?: string | null; archived?: boolean };
/** Refresh membership from the live list without losing previously resolved presentation. */
export function mergePersonalWaRecipients<T extends PersonalWaRecipient>(rows: T[], saved: PersonalWaRecipient[] = []): T[] {
  const previous = new Map(saved.map(row => [row.id, row]));
  return rows.map(row => {
    const old = previous.get(row.id);
    if (!old) return row;
    const name = personalWaRecipientName({ name: row.name, id: row.id }) ? row.name : old.name;
    const photo = row.photo || old.photo;
    return { ...row, name, ...(photo ? { photo } : {}) };
  });
}
export function personalWaRecipientName(row: Record<string, unknown>): string {
  for (const field of ['name', 'contactName', 'fullName', 'displayName', 'pushName']) {
    const name = typeof row[field] === 'string' ? row[field].trim() : '';
    if (name && name !== row['id'] && !/^\+?[\d\s()-]+$/.test(name) && !/@(?:c|g)\.us$/.test(name)) return name.slice(0, 200);
  }
  return '';
}
export function personalWaRecipientPhoto(row: Record<string, unknown>): string | null {
  for (const field of ['photo', 'avatar', 'urlAvatar', 'avatarUrl', 'profilePictureUrl']) {
    const photo = personalWaAvatar(row[field]);
    if (photo) return photo;
  }
  return null;
}
function text(value: string) { return value.normalize('NFKD').replace(/[\u0591-\u05C7]/g, '').toLocaleLowerCase().replace(/\s+/g, ' ').trim(); }
export function personalWaRecipientMatches(row: { id: string; name: string }, query: string, extra = ''): boolean {
  const normalized = text(query);
  if (!normalized) return true;
  const words = text(`${row.name} ${extra}`);
  if (normalized.split(' ').every(word => words.includes(word))) return true;
  if (/[a-z\u05d0-\u05ea]/i.test(normalized)) return false;
  const digits = normalized.replace(/\D/g, '');
  const phone = row.id.split('@')[0] ?? '';
  return !!digits && (phone.includes(digits) || (phone.startsWith('972') ? `0${phone.slice(3)}` : phone).includes(digits));
}