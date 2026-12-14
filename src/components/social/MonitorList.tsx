import type { ReactNode } from 'react';
import { Pencil, Play, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

export type MonitorRow = { id: string; title: string; enabled: boolean; detail: string; terms?: string; status?: ReactNode; scanning: boolean };
export const SCAN_DAYS = { 1: 'יום אחרון', 3: '3 ימים', 7: 'שבוע' } as const;
export type ScanDays = keyof typeof SCAN_DAYS;

/** All saved monitors in one compact card, right under the search field. "סריקה עכשיו" is always available. */
export function MonitorList({ rows, days, onDays, note, onToggle, onScan, onEdit, onRemove }: {
  rows: MonitorRow[]; days?: ScanDays; onDays?: (days: ScanDays) => void; note?: string | null;
  onToggle: (id: string, enabled: boolean) => void; onScan: (id: string) => void; onEdit: (id: string) => void; onRemove: (id: string) => void;
}) {
  if (!rows.length) return null;
  return <section aria-label="הניטורים שלי" className="overflow-hidden rounded-lg border border-border bg-card">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
      <h2 className="text-base font-semibold">הניטורים שלי ({rows.length})</h2>
      {days && onDays && <div className="flex gap-1" role="radiogroup" aria-label="טווח הסריקה">{([1, 3, 7] as const).map(value => <Button key={value} type="button" role="radio" aria-checked={days === value} size="sm" variant={days === value ? 'secondary' : 'ghost'} className="h-8 px-2 text-sm" onClick={() => onDays(value)}>{SCAN_DAYS[value]}</Button>)}</div>}
    </div>
    {note && <p role="status" className="border-b border-border px-3 py-2 text-sm text-muted-foreground">{note}</p>}
    <ul className="divide-y divide-border">{rows.map(row => <li key={row.id} className="space-y-1 px-3 py-2">
      <div className="flex items-start justify-between gap-3"><p className="line-clamp-2 min-w-0 break-words text-base font-semibold">{row.title}</p><Switch checked={row.enabled} aria-label={`הפעלת ${row.title}`} onCheckedChange={enabled => onToggle(row.id, enabled)} /></div>
      <p className="text-sm text-muted-foreground">{row.detail}{row.terms ? ` · ריטה מחפשת: ${row.terms}` : ''}</p>
      {row.status}
      <div className="flex items-center justify-between gap-2"><Button type="button" variant="outline" size="sm" className="h-9 gap-1 text-sm" disabled={row.scanning} onClick={() => onScan(row.id)}><Play className="h-4 w-4" />{row.scanning ? 'סורקים…' : 'סריקה עכשיו'}</Button><div className="flex gap-1"><Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`עריכת ${row.title}`} onClick={() => onEdit(row.id)}><Pencil className="h-4 w-4" /></Button><Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`מחיקת ${row.title}`} onClick={() => onRemove(row.id)}><Trash2 className="h-4 w-4" /></Button></div></div>
    </li>)}</ul>
  </section>;
}
