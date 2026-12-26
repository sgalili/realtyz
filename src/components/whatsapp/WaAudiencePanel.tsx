import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import VoterAvatar from '@/components/VoterAvatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { emptyWaAudienceFilters, filterWaAudience, waAudienceFacetCounts, type WaAudienceLead, type WaAudienceFilters } from '@/lib/waAudience';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { ChevronDown } from 'lucide-react';
import { WaRecipientHeader } from '@/components/campaigns/WaRecipientHeader';
import { ISRAELI_CITIES } from '@/data/israeliCities';
import { personalWaContactId } from '@/lib/personalWhatsAppCampaignPolicy';
import { WaRecipientList } from './WaRecipientList';

const facets: { field: keyof WaAudienceFilters; label: string }[] = [
  { field: 'city', label: 'עיר' }, { field: 'lead_category', label: 'קהל יעד' },
  { field: 'status', label: 'סטטוס' }, { field: 'loyalty_tier', label: 'נאמנות' },
];
const CORE_OPTIONS: Partial<Record<keyof WaAudienceFilters, string[]>> = { lead_category: ['seller', 'buyer', 'landlord', 'renter'], status: ['active', 'inactive', 'opted_out'] };
const labels: Record<string, string> = { active: 'פעיל', inactive: 'לא פעיל', opted_out: 'ביקש לא לקבל הודעות', buyer: 'קונים', seller: 'מוכרים', renter: 'שוכרים', landlord: 'משכירים', sale: 'מכירה', rent: 'השכרה', broker: 'מתווכים', affiliate: 'שותפים' };

/** Israeli mobile display 05X-XXX-XXXX from any stored form; null when the number cannot receive WhatsApp. */
function israeliMobile(phone: string | null) {
  const id = personalWaContactId(phone);
  const digits = id?.replace(/\D/g, '') ?? '';
  const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
  return /^05\d{8}$/.test(local) ? `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}` : null;
}

export function WaAudiencePanel({ onApply, continuousScroll = false, selectionOnly = false, initialSelection = [], applyInline = false }: { selectionOnly?: boolean; initialSelection?: string[]; continuousScroll?: boolean; /** The list scrolls with the page and the green add button sits beside "select all", always in view. */ applyInline?: boolean; onApply: (targets: { id: string; name: string; leadId: string; city: string | null }[]) => void }) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const [filters, setFilters] = useState({ ...emptyWaAudienceFilters });
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [selection, setSelection] = useState<string[] | null>(initialSelection);
  const cacheKey = `toraff-wa-clients:${user?.id ?? ''}:${workspace ?? ''}`;
  const leads = useQuery({
    queryKey: ['wa-full-system-audiences', workspace, user?.id], enabled: !!workspace && !!user,
    initialData: () => {
      if (!workspace || !user) return undefined;
      try {
        const cached: unknown = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
        return Array.isArray(cached) && cached.every(row => row && typeof row.id === 'string' && typeof row.full_name === 'string') ? cached as WaAudienceLead[] : undefined;
      } catch { return undefined; }
    },
    initialDataUpdatedAt: 0,
    staleTime: 60000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const rows: WaAudienceLead[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('leads')
          .select('id,full_name,phone_number,city,lead_category,status,loyalty_tier,profile_picture_url')
          .eq('workspace_owner_id', workspace ?? '').eq('is_demo', false)
          .order('created_at', { ascending: false }).order('id').range(from, from + 999);
        if (error) throw error;
        // Only clients with a full name and a valid Israeli mobile number are listed at all.
        rows.push(...data.filter(row => !!row.full_name?.trim() && !!israeliMobile(row.phone_number)));
        if (data.length < 1000) {
          try { localStorage.setItem(cacheKey, JSON.stringify(rows)); } catch { /* optional device copy */ }
          return rows;
        }
      }
    },
  });
  const rows = (leads.data ?? []) as (WaAudienceLead & { profile_picture_url?: string | null })[];
  const photos = useMemo(() => new Map(rows.map(row => [row.id, row.profile_picture_url ?? null])), [rows]);
  const visible = useMemo(() => filterWaAudience(rows, filters, search), [rows, filters, search]);
  const eligible = visible.filter(row => row.status !== 'opted_out' && personalWaContactId(row.phone_number));
  const selected = selection === null ? eligible : eligible.filter(row => selection.includes(row.id));
  const activeFilters = Object.values(filters).filter(value => value !== 'all').length;
  const allChecked = eligible.length > 0 && selected.length === eligible.length;
  const apply = () => {
    const targets = new Map<string, { id: string; name: string; leadId: string; city: string | null }>();
    for (const row of selected) {
      const id = personalWaContactId(row.phone_number);
      if (id && !targets.has(id)) targets.set(id, { id, name: row.full_name || id, leadId: row.id, city: row.city });
    }
    onApply([...targets.values()]);
  };
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const selectedKey = selected.map(row => row.id).join(',');
  useEffect(() => { if (selectionOnly && leads.isSuccess) applyRef.current(); }, [selectionOnly, selectedKey, leads.isSuccess]);
  const categoryCount = (value: string) => rows.filter(row => row.lead_category === value).length;
  return <div className="space-y-3">
    <WaRecipientHeader feature="clients" title={<>בחירה מ <span className="tabular-nums">{rows.length.toLocaleString('he-IL')}</span> לקוחות</>} search={search} onSearch={value => { setSearch(value); setSelection(null); }} searchLabel="חיפוש לפי שם או מספר" filterActive={activeFilters > 0} filterOpen={filtersOpen} onFilter={() => setFiltersOpen(open => !open)} />
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {(['seller', 'buyer', 'landlord', 'renter'] as const).map(value => <button key={value} type="button" aria-pressed={filters.lead_category === value} onClick={() => { setFilters(previous => ({ ...previous, lead_category: previous.lead_category === value ? 'all' : value })); setSelection([]); }} className={`rounded-full border px-2.5 py-1 text-sm font-semibold ${filters.lead_category === value ? 'border-success bg-success/10 text-foreground' : 'border-border text-muted-foreground'}`}>{labels[value]} <span className="tabular-nums">({categoryCount(value)})</span></button>)}
    </div>
    {filtersOpen && <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3">{facets.map(({ field, label }, index) => {
      const counts = waAudienceFacetCounts(rows, filters, field);
      const countOf = new Map(counts.options);
      const values = field === 'city' ? [...new Set([...counts.options.map(([value]) => value), ...ISRAELI_CITIES])] : [...new Set([...(CORE_OPTIONS[field] ?? []), ...counts.options.map(([value]) => value)])];
      const text = (value: string) => `${labels[value] ?? value} (${countOf.get(value) ?? 0})`;
      const choose = (value: string) => { setFilters(previous => ({ ...previous, [field]: value })); setSelection(null); };
      return <div key={field} className="min-w-0 space-y-1">
        <label className="text-sm" htmlFor={`wa-audience-${field}`}>{index + 1}. {label}</label>
        {field === 'city' ? <Popover open={cityOpen} onOpenChange={setCityOpen}><PopoverTrigger asChild><Button id="wa-audience-city" variant="outline" className="h-10 w-full min-w-0 justify-between font-normal"><span className="truncate">{filters.city === 'all' ? `הכול (${counts.total})` : text(filters.city)}</span><ChevronDown className="h-4 w-4 shrink-0 opacity-50" /></Button></PopoverTrigger>
          <PopoverContent align="start" dir="rtl" className="w-64 p-0"><Command><CommandInput placeholder="חיפוש עיר" /><CommandList className="max-h-64"><CommandEmpty>לא נמצאה עיר</CommandEmpty>
            <CommandItem value="הכול" onSelect={() => { choose('all'); setCityOpen(false); }}>הכול ({counts.total})</CommandItem>
            {values.map(value => <CommandItem key={value} value={value} onSelect={() => { choose(value); setCityOpen(false); }}>{text(value)}</CommandItem>)}
          </CommandList></Command></PopoverContent></Popover>
        : <Select dir="rtl" value={filters[field]} onValueChange={choose}>
          <SelectTrigger id={`wa-audience-${field}`} className="w-full min-w-0"><SelectValue /></SelectTrigger>
          <SelectContent dir="rtl"><SelectItem value="all">הכול ({counts.total})</SelectItem>{values.map(value => <SelectItem key={value} value={value}>{text(value)}</SelectItem>)}</SelectContent>
        </Select>}
      </div>;
    })}</div>}
    {leads.isFetching && <p role="status" className="text-sm text-muted-foreground">טעינת לקוחות</p>}
    {leads.isPending ? null : leads.isError && !rows.length ? <p role="alert" className="text-destructive">לא ניתן לטעון את הרשימה המלאה. <Button variant="ghost" onClick={() => void leads.refetch()}>ניסיון נוסף</Button></p> : <>
      {applyInline ? <div className="sticky top-0 z-10 -mx-3 flex items-center justify-between gap-2 bg-card px-3 py-2">
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={allChecked} onCheckedChange={checked => setSelection(checked === true ? null : [])} />בחירת כל הקהל ({eligible.length})</label>
        {selected.length > 0 && <Button variant="success" className="h-10 px-3 text-sm font-bold" onClick={apply}>הוספת המסומנים ({new Set(selected.map(row => personalWaContactId(row.phone_number))).size})</Button>}
      </div> : selected.length > 0 && <label className="flex items-center gap-2 text-sm"><Checkbox checked={allChecked} onCheckedChange={checked => setSelection(checked === true ? null : [])} />בחירת כל הקהל ({eligible.length})</label>}
      <div>{visible.length === 0 ? <p className="py-3 text-sm text-muted-foreground">לא נמצאו לקוחות לבחירה שנקבעה</p> : <WaRecipientList pageScroll={applyInline} reserveBelow={!selectionOnly && !applyInline && selected.length > 0 ? 60 : 0} rows={visible} label="רשימת לקוחות" renderRow={(row, index) => {
        const available = row.status !== 'opted_out' && !!personalWaContactId(row.phone_number);
        return <label key={row.id} className="flex min-w-0 items-start gap-2 py-2 text-sm">
          <Checkbox disabled={!available} checked={available && selected.some(target => target.id === row.id)} onCheckedChange={checked => setSelection(previous => {
            const current = previous ?? eligible.map(target => target.id);
            return checked === true ? [...new Set([...current, row.id])] : current.filter(id => id !== row.id);
          })} />
          <span className="leading-5 text-muted-foreground tabular-nums">{index + 1}.</span><VoterAvatar fullName={row.full_name} profilePictureUrl={photos.get(row.id) ?? null} className="h-8 w-8 shrink-0" /><span className="min-w-0 flex-1 break-words leading-5">{row.full_name}<span className="block text-xs text-muted-foreground" dir="ltr">{israeliMobile(row.phone_number)}</span>{row.status === 'opted_out' && <span className="text-xs text-muted-foreground">ביקש לא לקבל הודעות</span>}</span>
        </label>;
      }} />}</div>
    </>}
    {!selectionOnly && !applyInline && selected.length > 0 && <div className="flex justify-end"><Button variant="success" className="h-12 px-4 text-base font-bold" onClick={apply}>נבחרו {new Set(selected.map(row => personalWaContactId(row.phone_number))).size} והמשך</Button></div>}
  </div>;
}