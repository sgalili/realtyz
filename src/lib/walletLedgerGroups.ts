import { parseActionNote } from '@/lib/credits';

type Groupable = { id: string; amount_ils: number; type: string; note: string | null; created_at: string; reference_id: string | null };

/** Israel calendar day of a movement, used to fold same-day repeats that have no shared reference. */
const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

/** Kind of movement plus what it belongs to: one conversation, one campaign, or else one day. */
export function ledgerGroupKey(row: Groupable): string {
  const action = parseActionNote(row.note)?.key ?? row.note ?? '';
  return `${row.type}|${action}|${Math.sign(row.amount_ils)}|${row.reference_id ?? day(row.created_at)}`;
}

/** Folds consecutive movements (newest first) of the same kind and owner into groups, keeping order. */
export function groupLedgerRows<T extends Groupable>(rows: T[]): { key: string; rows: T[]; total: number }[] {
  const groups: { key: string; rows: T[]; total: number }[] = [];
  for (const row of rows) {
    const key = ledgerGroupKey(row);
    const last = groups[groups.length - 1];
    if (last && last.key.startsWith(`${key}#`)) { last.rows.push(row); last.total = Math.round((last.total + row.amount_ils) * 10000) / 10000; continue; }
    groups.push({ key: `${key}#${row.id}`, rows: [row], total: row.amount_ils });
  }
  return groups;
}
