import { useEffect, useRef, useState } from 'react';
import { Check, CheckCheck, ChevronDown, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { activityChoiceToTreatment, treatmentToActivityChoice } from '@/lib/activityMode';
import { MONITORING_TREATMENTS, type MonitoringTreatment } from '@/lib/monitoringPresentation';

export type MonitorGroup = { id: string; name: string; photo?: string | null; archived?: boolean };
export type ScanDays = 0 | 1 | 3 | 7;
export const SCAN_DAYS: Record<ScanDays, string> = { 1: 'יום אחרון', 3: '3 ימים', 7: 'שבוע', 0: 'כל ההיסטוריה' };
export type MonitorSettingsValue = { groupIds: string[]; days: ScanDays; treatment: MonitoringTreatment };
type Where = 'all' | 'manual' | 'archived';

function GroupPhoto({ group }: { group: MonitorGroup }) {
  const [failed, setFailed] = useState(false);
  return group.photo && !failed
    ? <img src={group.photo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-8 w-8 shrink-0 rounded-full object-cover" />
    : <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{group.name.slice(0, 2)}</span>;
}

/** "איזה קבוצות לנטר?": a plain dropdown (archive, all groups, manual choice); archive and manual open a multi choice list with photos. */
export function GroupPicker({ groups, value, onChange, loading = false, error = false, onRefresh, startOpen = false }: { groups: MonitorGroup[]; value: string[]; onChange: (ids: string[]) => void; loading?: boolean; error?: boolean; onRefresh: () => void; startOpen?: boolean }) {
  const archivedIds = new Set(groups.filter(g => g.archived).map(g => g.id));
  const [where, setWhere] = useState<Where | null>(value.length ? (value.every(id => archivedIds.has(id)) && archivedIds.size ? 'archived' : 'manual') : startOpen ? null : 'all');
  const [open, setOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const box = useRef<HTMLDivElement>(null);
  // A tap outside closes the menu and the group list at once.
  useEffect(() => {
    if (!open && !listOpen) return;
    const close = (event: PointerEvent) => { if (box.current && !box.current.contains(event.target as Node)) { setOpen(false); setListOpen(false); } };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open, listOpen]);
  const options: Array<{ key: Where; label: string }> = [...(archivedIds.size ? [{ key: 'archived' as const, label: 'קבוצות בארכיון' }] : []), { key: 'all', label: 'כל הקבוצות' }, { key: 'manual', label: 'בחירת קבוצות ידנית' }];
  const label = where === 'all' ? 'כל הקבוצות' : where === 'archived' ? `קבוצות בארכיון${value.length ? ` (${value.length})` : ''}` : where === 'manual' ? `בחירת קבוצות ידנית${value.length ? ` (${value.length})` : ''}` : 'איזה קבוצות לנטר?';
  const list = where === 'archived' ? groups.filter(g => g.archived) : groups;
  const allArchived = [...archivedIds];
  const everyArchived = allArchived.length > 0 && allArchived.every(id => value.includes(id));
  return <div ref={box} className="space-y-2">
    <div className="relative">
      <button type="button" aria-label="איזה קבוצות לנטר?" aria-haspopup="listbox" aria-expanded={open} className="flex h-12 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-right text-base" onClick={() => { if (listOpen || open) { setOpen(false); setListOpen(false); } else setOpen(true); }}><span className={where ? 'text-foreground' : 'text-muted-foreground'}>{label}</span><ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open || listOpen ? 'rotate-180' : ''}`} /></button>
      {open && <ul role="listbox" aria-label="איזה קבוצות לנטר?" className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-md border border-border bg-popover shadow-lg">{options.map(option => <li key={option.key}><button type="button" role="option" aria-selected={where === option.key} className="flex h-11 w-full items-center justify-between px-3 text-right text-base hover:bg-muted" onClick={() => { setWhere(option.key); setOpen(false); setListOpen(option.key !== 'all'); if (option.key === 'all') onChange([]); else onChange(value.filter(id => option.key === 'archived' ? archivedIds.has(id) : true)); }}>{option.label}{where === option.key && <Check className="h-4 w-4 text-primary" />}</button></li>)}</ul>}
    </div>
    {listOpen && (where === 'manual' || where === 'archived') && <div className="space-y-2 rounded-md border border-border p-2">
      <div className="flex items-center gap-2">{where === 'archived' ? <Button type="button" variant={everyArchived ? 'secondary' : 'ghost'} size="icon" className="h-10 w-10 shrink-0" aria-label="בחירת כל הקבוצות בארכיון" aria-pressed={everyArchived} onClick={() => onChange(everyArchived ? value.filter(id => !archivedIds.has(id)) : [...new Set([...value, ...allArchived])])}><CheckCheck className="h-5 w-5" /></Button> : <Search className="h-5 w-5 shrink-0 text-muted-foreground" />}<Input aria-label="חיפוש קבוצה" placeholder="חיפוש קבוצה" className="h-10 text-base" value={filter} onChange={e => setFilter(e.target.value)} /><Button type="button" variant="ghost" size="icon" aria-label="רענון קבוצות" onClick={onRefresh}><RefreshCw /></Button></div>
      {loading && !groups.length && <p role="status" className="text-sm text-muted-foreground">טוענים קבוצות…</p>}
      {error && !groups.length && <Button type="button" variant="outline" onClick={onRefresh}>טעינת קבוצות מחדש</Button>}
      <div className="max-h-64 overflow-y-auto">{list.filter(g => g.name.includes(filter.trim())).map(group => <label key={group.id} className="flex min-h-12 items-center gap-3 border-b border-border py-1.5 text-base last:border-0"><Checkbox checked={value.includes(group.id)} onCheckedChange={checked => onChange(checked === true ? [...new Set([...value, group.id])] : value.filter(id => id !== group.id))} /><GroupPhoto group={group} /><span className="min-w-0 break-words">{group.name}</span></label>)}</div>
    </div>}
  </div>;
}

export function DaysChips({ value, onChange }: { value: ScanDays; onChange: (days: ScanDays) => void }) {
  return <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground">טווח סריקה</span><div className="flex gap-1" role="radiogroup" aria-label="טווח הסריקה">{([1, 3, 7, 0] as const).map(days => <Button key={days} type="button" role="radio" aria-checked={value === days} size="sm" variant={value === days ? 'secondary' : 'ghost'} className="h-8 px-2 text-sm" onClick={() => onChange(days)}>{SCAN_DAYS[days]}</Button>)}</div></div>;
}

/** "אופן פעילות ההמשך": folded to one line; a tap shows the cubes. */
export function ModeFold({ value, onChange }: { value: MonitoringTreatment; onChange: (treatment: MonitoringTreatment) => void }) {
  const [open, setOpen] = useState(false);
  return <div className="rounded-md border border-border">
    <button type="button" aria-expanded={open} className="flex h-12 w-full items-center justify-between gap-2 px-3 text-right text-base" onClick={() => setOpen(v => !v)}><span><span className="text-muted-foreground">אופן הפעילות: </span>{MONITORING_TREATMENTS[value]}</span><ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} /></button>
    {open && <div className="border-t border-border p-2"><ActivityModeCubes compact label="אופן הטיפול בהתאמה" value={treatmentToActivityChoice(value)} onChange={choice => onChange(activityChoiceToTreatment(choice))} /></div>}
  </div>;
}

export function MonitorSettings({ value, onChange, groups, loading, error, onRefresh, isNew = false }: { value: MonitorSettingsValue; onChange: (value: MonitorSettingsValue) => void; groups: MonitorGroup[]; loading?: boolean; error?: boolean; onRefresh: () => void; isNew?: boolean }) {
  return <div className="space-y-3">
    <GroupPicker groups={groups} value={value.groupIds} onChange={groupIds => onChange({ ...value, groupIds })} loading={loading} error={error} onRefresh={onRefresh} startOpen={isNew} />
    <DaysChips value={value.days} onChange={days => onChange({ ...value, days })} />
    <ModeFold value={value.treatment} onChange={treatment => onChange({ ...value, treatment })} />
  </div>;
}
