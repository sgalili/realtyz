import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { emptyWaAudienceFilters, filterWaAudience, waAudienceFacetCounts, type WaAudienceLead, type WaAudienceFilters } from '@/lib/waAudience';
import { personalWaContactId } from '@/lib/personalWhatsAppCampaignPolicy';

const facets: { field: keyof WaAudienceFilters; label: string }[] = [
  { field: 'city', label: 'עיר' }, { field: 'lead_category', label: 'קהל יעד' },
  { field: 'status', label: 'סטטוס' }, { field: 'loyalty_tier', label: 'נאמנות' },
];
const labels: Record<string, string> = { active: 'פעיל', inactive: 'לא פעיל', opted_out: 'ביקש לא לקבל הודעות', buyer: 'קונים', seller: 'מוכרים', renter: 'שוכרים', landlord: 'משכירים', sale: 'מכירה', rent: 'השכרה', broker: 'מתווכים', affiliate: 'שותפים' };

export function WaAudiencePanel({ onApply }: { onApply: (targets: { id: string; name: string; leadId: string; city: string | null }[]) => void }) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const [filters, setFilters] = useState({ ...emptyWaAudienceFilters });
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<string[] | null>(null);
  const leads = useQuery({
    queryKey: ['wa-full-system-audiences', workspace, user?.id], enabled: !!workspace && !!user,
    queryFn: async () => {
      const rows: WaAudienceLead[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('leads')
          .select('id,full_name,phone_number,city,lead_category,status,loyalty_tier')
          .eq('workspace_owner_id', workspace ?? '').eq('is_demo', false)
          .order('created_at', { ascending: false }).order('id').range(from, from + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) return rows;
      }
    },
  });
  const rows = leads.data ?? [];
  const visible = useMemo(() => filterWaAudience(rows, filters, search), [rows, filters, search]);
  const eligible = visible.filter(row => row.status !== 'opted_out' && personalWaContactId(row.phone_number));
  const selected = selection === null ? eligible : eligible.filter(row => selection.includes(row.id));
  const allChecked = eligible.length > 0 && selected.length === eligible.length;
  const apply = () => {
    const targets = new Map<string, { id: string; name: string; leadId: string; city: string | null }>();
    for (const row of selected) {
      const id = personalWaContactId(row.phone_number);
      if (id && !targets.has(id)) targets.set(id, { id, name: row.full_name || id, leadId: row.id, city: row.city });
    }
    onApply([...targets.values()]);
  };
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3">{facets.map(({ field, label }, index) => {
      const counts = waAudienceFacetCounts(rows, filters, field);
      return <div key={field} className="min-w-0 space-y-1">
        <label className="text-sm" htmlFor={`wa-audience-${field}`}>{index + 1}. {label}</label>
        <Select dir="rtl" value={filters[field]} onValueChange={value => { setFilters(previous => ({ ...previous, [field]: value })); setSelection(null); }}>
          <SelectTrigger id={`wa-audience-${field}`} className="w-full min-w-0"><SelectValue /></SelectTrigger>
          <SelectContent dir="rtl"><SelectItem value="all">הכול ({counts.total})</SelectItem>{counts.options.map(([value, count]) => <SelectItem key={value} value={value}>{labels[value] ?? value} ({count})</SelectItem>)}</SelectContent>
        </Select>
      </div>;
    })}</div>
    <Input aria-label="חיפוש נמענים" value={search} onChange={event => { setSearch(event.target.value); setSelection(null); }} placeholder="חיפוש לפי שם או מספר" />
    {leads.isPending ? <p role="status">טוען את כל הנמענים…</p> : leads.isError ? <p role="alert" className="text-destructive">לא ניתן לטעון את הרשימה המלאה. <Button variant="ghost" onClick={() => void leads.refetch()}>ניסיון נוסף</Button></p> : <>
      <p className="text-sm tabular-nums">כל הלידים: {rows.length} · בקהל שנבחר: {visible.length} · זמינים לשליחה: {eligible.length}</p>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={allChecked} onCheckedChange={checked => setSelection(checked === true ? null : [])} />בחירת כל הקהל ({eligible.length})</label>
      <div className="max-h-[30dvh] overflow-y-auto">{visible.length === 0 ? <p className="py-3 text-sm text-muted-foreground">לא נמצאו נמענים לקהל שנבחר</p> : visible.map((row, index) => {
        const available = row.status !== 'opted_out' && !!personalWaContactId(row.phone_number);
        return <label key={row.id} className="flex min-w-0 items-center gap-2 py-2 text-sm">
          <Checkbox disabled={!available} checked={available && selected.some(target => target.id === row.id)} onCheckedChange={checked => setSelection(previous => {
            const current = previous ?? eligible.map(target => target.id);
            return checked === true ? [...new Set([...current, row.id])] : current.filter(id => id !== row.id);
          })} />
          <span className="text-muted-foreground tabular-nums">{index + 1}.</span><span className="min-w-0 flex-1 break-words">{row.full_name || 'ללא שם'}<span className="block text-xs text-muted-foreground" dir="ltr">{row.phone_number}</span>{!available && <span className="text-xs text-muted-foreground">{row.status === 'opted_out' ? 'ביקש לא לקבל הודעות' : 'אין מספר תקין לשליחה'}</span>}</span>
        </label>;
      })}</div>
    </>}
    <div className="flex justify-end"><Button disabled={leads.isPending || leads.isError || selected.length === 0} onClick={apply}>בחירת נמענים ({new Set(selected.map(row => personalWaContactId(row.phone_number))).size})</Button></div>
  </div>;
}