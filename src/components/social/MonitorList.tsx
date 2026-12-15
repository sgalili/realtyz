import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, Pencil, Play, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { MONITORING_TREATMENTS } from '@/lib/monitoringPresentation';
import { MonitorSettings, SCAN_DAYS, type MonitorGroup, type MonitorSettingsValue } from './MonitorSettings';

export type MonitorRow = { id: string; title: string; enabled: boolean; settings: MonitorSettingsValue; terms?: string; status?: ReactNode; error?: string | null; result?: string | null; scanning: boolean; source?: string | null;
  /** Buttons at the row's top left (automation, chat). */ actions?: ReactNode;
  /** This monitor's own results, folded under it with their count. */ findings?: { count: number; node: ReactNode } };

/** Saved monitors in one card, folded by default. Each monitor opens to its own settings, editable while it runs. */
export function MonitorList({ focusId = null, rows, groups, groupsLoading, groupsError, onRefreshGroups, note, onToggle, onScan, onEdit, onRemove, onSettings, renderEditor }: {
  /** Full editing (keywords and every setting) inside the monitor itself. */ renderEditor?: (id: string, close: () => void) => ReactNode;
  focusId?: string | null; rows: MonitorRow[]; groups: MonitorGroup[]; groupsLoading?: boolean; groupsError?: boolean; onRefreshGroups: () => void; note?: string | null;
  onToggle: (id: string, enabled: boolean) => void; onScan: (id: string) => void; onEdit: (id: string) => void; onRemove: (id: string) => void;
  onSettings: (id: string, value: MonitorSettingsValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [resultsOpen, setResultsOpen] = useState<Record<string, boolean>>({});
  // A monitor that was just created opens right away, so its settings are in view while it runs.
  useEffect(() => { if (focusId) { setOpen(true); setExpanded(focusId); } }, [focusId]);
  if (!rows.length) return null;
  return <section aria-label="הניטורים שלי" className="overflow-hidden rounded-lg border border-border bg-card">
    <button type="button" aria-expanded={open} className="flex h-12 w-full items-center justify-between gap-2 px-3 text-right" onClick={() => setOpen(v => !v)}><span className="text-base font-semibold">הניטורים שלי ({rows.length})</span><ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} /></button>
    {open && <>
      {note && <p role="status" className="border-t border-border px-3 py-2 text-sm text-muted-foreground">{note}</p>}
      <ul className="divide-y divide-border border-t border-border">{rows.map(row => { const isOpen = expanded === row.id; return <li key={row.id} className="space-y-2 px-3 py-2">
        <div className="flex items-start justify-between gap-3">
          <button type="button" aria-expanded={isOpen} className="min-w-0 flex-1 text-right" onClick={() => setExpanded(isOpen ? null : row.id)}><span className="flex items-start gap-1"><ChevronDown aria-hidden className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} /><span className="line-clamp-2 break-words text-base font-semibold">{row.title}</span></span><span className="block ps-5 text-sm text-muted-foreground">{MONITORING_TREATMENTS[row.settings.treatment]} · {SCAN_DAYS[row.settings.days]}{row.terms ? ` · ריטה מחפשת: ${row.terms}` : ''}</span></button>
          {row.actions && <div className="flex shrink-0 items-center gap-0.5">{row.actions}</div>}
          <Switch checked={row.enabled} aria-label={`הפעלת ${row.title}`} onCheckedChange={enabled => onToggle(row.id, enabled)} />
        </div>
        {row.source && <p className="text-sm text-muted-foreground">{row.source}</p>}
        {row.error && <p role="alert" className="text-sm text-destructive">הסריקה האחרונה נכשלה: {row.error}</p>}
        {!row.error && !row.scanning && row.result && <p role="status" className="text-sm text-muted-foreground">{row.result}</p>}
        {row.status}
        {isOpen && editing === row.id && renderEditor ? renderEditor(row.id, () => setEditing(null))
          : isOpen && !renderEditor && <MonitorSettings value={row.settings} onChange={value => onSettings(row.id, value)} groups={groups} loading={groupsLoading} error={groupsError} onRefresh={onRefreshGroups} />}
        <div className="flex items-center justify-between gap-2"><Button type="button" variant="outline" size="sm" className="h-9 gap-1 text-sm" disabled={row.scanning} onClick={() => onScan(row.id)}><Play className="h-4 w-4" />{row.scanning ? 'סורקים…' : 'סריקה עכשיו'}</Button><div className="flex gap-1">{(isOpen || renderEditor) && <Button type="button" variant={editing === row.id ? 'secondary' : 'ghost'} size="icon" className="h-9 w-9" aria-label={`עריכת הניטור ${row.title}`} aria-pressed={editing === row.id} onClick={() => { if (renderEditor) { const next = editing === row.id ? null : row.id; setEditing(next); if (next) setExpanded(row.id); } else onEdit(row.id); }}><Pencil className="h-4 w-4" /></Button>}<Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`מחיקת ${row.title}`} onClick={() => onRemove(row.id)}><Trash2 className="h-4 w-4" /></Button></div></div>
        {row.findings && row.findings.count > 0 && <div className="rounded-md border border-border">
          <button type="button" aria-expanded={!!resultsOpen[row.id]} className="flex h-10 w-full items-center justify-between gap-2 px-3 text-right text-sm font-semibold" onClick={() => setResultsOpen(current => ({ ...current, [row.id]: !current[row.id] }))}>הודעות שנמצאו ({row.findings.count})<ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${resultsOpen[row.id] ? 'rotate-180' : ''}`} /></button>
          {resultsOpen[row.id] && <div className="space-y-3 border-t border-border p-2">{row.findings.node}</div>}
        </div>}
      </li>; })}</ul>
    </>}
  </section>;
}
