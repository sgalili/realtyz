import { useState, type ReactNode } from 'react';
import { Filter, Search } from 'lucide-react';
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
export function WaRecipientHeader({ feature, title, leading, search, onSearch, searchLabel = 'חיפוש לפי שם או מספר', searchable = true, filterActive = false, filterOpen, onFilter, children }: {
  feature: WaFeature;
  title: ReactNode;
  leading?: ReactNode;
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
  return <div className="space-y-2">
    <div className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-1">
            <div className="flex justify-start">{searchable && <Button type="button" variant="ghost" size="icon" aria-label="חיפוש" aria-expanded={shown} className={cn('wa-bare-icon h-10 w-10', shown && 'text-success')} onClick={() => { if (shown) { onSearch(''); setOpen(false); } else setOpen(true); }}><Search className="h-5 w-5" /></Button>}</div>
      <h2 className="flex min-w-0 items-center justify-center gap-2 text-center text-lg font-bold"><WaFeatureIcon feature={feature} /><span className="min-w-0 truncate">{title}</span></h2>
      <div className="flex justify-end">{leading}</div>
    </div>
    {shown && <div className="relative">
      <Input autoFocus aria-label={searchLabel} value={search} onChange={event => onSearch(event.target.value)} placeholder={searchLabel} className={onFilter ? 'pe-11' : undefined} />
      {onFilter && <button type="button" aria-label="סינון" aria-expanded={!!filterOpen} onClick={onFilter} className={cn('absolute end-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md', filterOpen || filterActive ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:bg-muted')}><Filter className="h-4 w-4" /></button>}
    </div>}
    {shown && children}
  </div>;
}

export type WaSelectionFilter = 'all' | 'selected' | 'unselected';
const SELECTION_LABELS: Record<WaSelectionFilter, string> = { all: 'הכל', selected: 'נבחרים', unselected: 'לא נבחרים' };

/** Quick focus on the current picks, shown inside the search filter. */
export function WaSelectionFilterChips({ value, onChange }: { value: WaSelectionFilter; onChange: (value: WaSelectionFilter) => void }) {
  return <div className="flex flex-wrap items-center gap-2" role="group" aria-label="סינון לפי בחירה">
    {(Object.keys(SELECTION_LABELS) as WaSelectionFilter[]).map(option => <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)} className={cn('rounded-full border px-2.5 py-1 text-sm font-semibold', value === option ? 'border-success bg-success/10 text-foreground' : 'border-border text-muted-foreground')}>{SELECTION_LABELS[option]}</button>)}
  </div>;
}
