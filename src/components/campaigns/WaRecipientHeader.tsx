import { useEffect, useState, type ReactNode } from 'react';
import { Filter, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { WaFeatureIcon } from './waFeatureIcons';
import type { WaFeature } from './waFeatureIcons';

/**
 * One header for every recipient list (contacts, groups, story, clients):
 * a centered title with its feature icon, a magnifier on the right edge (RTL start) that
 * opens the search field below, and an optional filter button inside the field.
 */
export function WaRecipientHeader({ feature, title, leading, row, search, onSearch, searchLabel = 'חיפוש לפי שם או מספר', searchable = true, filterActive = false, filterOpen, onFilter, children }: {
  feature: WaFeature;
  title: ReactNode;
  leading?: ReactNode;
  /** When given (a list picker), the magnifier and the leading button sit beside it under the title, and the field opens in its place. */
  row?: ReactNode;
  search: string;
  onSearch: (value: string) => void;
  searchLabel?: string;
  searchable?: boolean;
  filterActive?: boolean;
  filterOpen?: boolean;
  onFilter?: () => void;
  /** Filter options, shown under the field while the search is open. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const shown = searchable && (open || !!search || !!filterActive);
  // The field slides open leftwards from the magnifier, over the title, up to the button on the far side.
  const [wide, setWide] = useState(false);
  useEffect(() => { if (!shown) { setWide(false); return; } const frame = requestAnimationFrame(() => setWide(true)); return () => cancelAnimationFrame(frame); }, [shown]);
  const close = () => { onSearch(''); setOpen(false); };
  const searchButton = searchable && <Button type="button" variant="ghost" size="icon" aria-label={shown ? 'סגירת החיפוש' : 'חיפוש'} aria-expanded={shown} className={cn('wa-bare-icon relative h-10 w-10 shrink-0', shown && 'text-success')} onClick={() => { if (shown) close(); else setOpen(true); }}><Search className="h-5 w-5" />{shown && <CornerClose />}</Button>;
  const field = <div className="relative w-full min-w-[8rem]">
    <Input autoFocus aria-label={searchLabel} value={search} onChange={event => onSearch(event.target.value)} placeholder={searchLabel} className={cn('h-10', onFilter ? 'pe-11' : undefined)} />
    {onFilter && <button type="button" aria-label="סינון" aria-expanded={!!filterOpen} onClick={onFilter} className={cn('absolute end-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md', filterOpen || filterActive ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:bg-muted')}><Filter className="h-4 w-4" /></button>}
  </div>;
  if (row) return <div className="space-y-2">
    <h2 className="flex min-w-0 items-center justify-center gap-2 text-center text-lg font-bold"><WaFeatureIcon feature={feature} /><span className="min-w-0 truncate">{title}</span></h2>
    <div className="flex min-w-0 items-center gap-1">{searchButton}<div className="flex min-w-0 flex-1 items-center gap-2">{shown ? field : row}</div>{leading}</div>
    {shown && children}
  </div>;
  return <div className="space-y-2">
    <div className="relative grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-1">
      <div className="relative z-20 flex justify-start">{searchable && <Button type="button" variant="ghost" size="icon" aria-label={shown ? 'סגירת החיפוש' : 'חיפוש'} aria-expanded={shown} className={cn('wa-bare-icon relative h-10 w-10', shown && 'text-success')} onClick={() => { if (shown) close(); else setOpen(true); }}><Search className="h-5 w-5" />{shown && <CornerClose />}</Button>}</div>
      <h2 className={cn('flex min-w-0 items-center justify-center gap-2 text-center text-lg font-bold transition-opacity duration-200', shown && 'opacity-0')} aria-hidden={shown}><WaFeatureIcon feature={feature} /><span className="min-w-0 truncate">{title}</span></h2>
      <div className="relative z-20 flex justify-end">{leading}</div>
      {shown && <div className="absolute inset-y-0 start-11 z-10 flex items-center overflow-hidden transition-[width] duration-200 ease-out" style={{ width: wide ? 'calc(100% - 5.5rem)' : '0%' }}>
        <div className="relative w-full min-w-[8rem]">
          <Input autoFocus aria-label={searchLabel} value={search} onChange={event => onSearch(event.target.value)} placeholder={searchLabel} className={cn('h-10', onFilter ? 'pe-11' : undefined)} />
          {onFilter && <button type="button" aria-label="סינון" aria-expanded={!!filterOpen} onClick={onFilter} className={cn('absolute end-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md', filterOpen || filterActive ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:bg-muted')}><Filter className="h-4 w-4" /></button>}
        </div>
      </div>}
    </div>
    {shown && children}
  </div>;
}

/** A small round X on the top right corner of an icon button that is open, to close it again. */
export function CornerClose() {
  return <span aria-hidden className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-foreground text-background"><X className="h-3 w-3" strokeWidth={3} /></span>;
}

export type WaSelectionFilter = 'all' | 'selected' | 'unselected';
const SELECTION_LABELS: Record<WaSelectionFilter, string> = { all: 'הכל', selected: 'נבחרים', unselected: 'לא נבחרים' };

/** Quick focus on the current picks, shown inside the search filter. */
export function WaSelectionFilterChips({ value, onChange }: { value: WaSelectionFilter; onChange: (value: WaSelectionFilter) => void }) {
  return <div className="flex flex-wrap items-center gap-2" role="group" aria-label="סינון לפי בחירה">
    {(Object.keys(SELECTION_LABELS) as WaSelectionFilter[]).map(option => <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)} className={cn('rounded-full border px-2.5 py-1 text-sm font-semibold', value === option ? 'border-success bg-success/10 text-foreground' : 'border-border text-muted-foreground')}>{SELECTION_LABELS[option]}</button>)}
  </div>;
}
