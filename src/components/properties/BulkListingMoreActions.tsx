import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Heart, Loader2, Megaphone, MoreHorizontal, Tag, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useNavigate } from '@/lib/router-compat';
import { returnState } from '@/lib/returnNav';
import { useListingFavorites } from '@/hooks/useListingFavorites';
import { CampaignServiceIcon } from '@/components/campaigns/CampaignServiceIcon';
import { LISTING_STATUS_LABELS } from './ListingStatusControl';
import { PROPERTY_CAMPAIGN_OPTIONS } from './PropertyToolbar';

type Pending =
  | { kind: 'campaign'; key: (typeof PROPERTY_CAMPAIGN_OPTIONS)[number]['key'] }
  | { kind: 'favorite' }
  | { kind: 'status'; status: string }
  | { kind: 'export' };

const BULK_STATUSES = ['live', 'hold', 'sold', 'rented', 'disabled'] as const;
const n = (count: number) => count === 1 ? 'נכס אחד' : `${count} נכסים`;

/** More actions for the selected My Properties rows: each one asks first, with the count and a green button. */
export function BulkListingMoreActions({ ids, onDone }: { ids: string[]; onDone?: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { favoriteIds, toggleFavorite } = useListingFavorites();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const count = ids.length;
  const notFav = ids.filter(id => !favoriteIds.has(id));

  const question = !pending ? '' : pending.kind === 'campaign'
    ? `לפתוח קמפיין ${PROPERTY_CAMPAIGN_OPTIONS.find(o => o.key === pending.key)?.label} עם ${n(count)}?`
    : pending.kind === 'favorite' ? `להוסיף למועדפים ${n(notFav.length)}?`
    : pending.kind === 'status' ? `לסמן ${n(count)} כ${LISTING_STATUS_LABELS[pending.status]}?`
    : `להוריד קובץ עם ${n(count)}?`;
  const confirmLabel = !pending ? '' : pending.kind === 'campaign' ? `פתיחת קמפיין עם ${n(count)}`
    : pending.kind === 'favorite' ? `הוספה של ${n(notFav.length)}`
    : pending.kind === 'status' ? `עדכון ${n(count)}` : `הורדת ${n(count)}`;

  const run = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      if (pending.kind === 'campaign') {
        const option = PROPERTY_CAMPAIGN_OPTIONS.find(o => o.key === pending.key)!;
        const tab = option.channel === 'facebook' || option.channel === 'instagram' ? 'create' : 'broadcast';
        navigate(`/campaigns?tab=${tab}&channel=${option.channel}${'wa' in option ? `&wa=${option.wa}` : ''}&properties=${ids.join(',')}&listing=${ids[0]}&fresh=1`, { state: { ...returnState(), returnTo: window.location.pathname + window.location.search } });
      } else if (pending.kind === 'favorite') {
        for (const id of notFav) await toggleFavorite(id);
        toast.success(`${n(notFav.length)} נוספו למועדפים`);
      } else if (pending.kind === 'status') {
        const { error } = await supabase.from('listings').update({ status: pending.status }).in('id', ids);
        if (error) throw error;
        toast.success(`${n(count)} סומנו כ${LISTING_STATUS_LABELS[pending.status]}`);
        void Promise.all(['properties-search', 'owner-listings', 'listings', 'public-listings', 'ready-board-properties'].map(key => qc.invalidateQueries({ queryKey: [key] })));
      } else {
        await exportListings(ids);
      }
      setPending(null);
      onDone?.();
    } catch {
      toast.error('הפעולה לא הושלמה. נסו שוב');
    } finally { setBusy(false); }
  };

  return <>
    <DropdownMenu dir="rtl">
      <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8 border-0 bg-transparent text-muted-foreground hover:bg-transparent" title="עוד פעולות לנבחרים" aria-label="עוד פעולות לנבחרים"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="gap-2 text-sm"><Megaphone className="h-4 w-4 text-primary" />קמפיין לנבחרים</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{PROPERTY_CAMPAIGN_OPTIONS.map(o => <DropdownMenuItem key={o.key} className="gap-2 text-sm" onSelect={() => setPending({ kind: 'campaign', key: o.key })}><CampaignServiceIcon channel={o.icon} className="h-4 w-4" />{o.label}</DropdownMenuItem>)}</DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="gap-2 text-sm"><Tag className="h-4 w-4 text-primary" />שינוי סטטוס</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{BULK_STATUSES.map(st => <DropdownMenuItem key={st} className="text-sm" onSelect={() => setPending({ kind: 'status', status: st })}>{LISTING_STATUS_LABELS[st]}</DropdownMenuItem>)}</DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem className="gap-2 text-sm" disabled={!notFav.length} onSelect={() => setPending({ kind: 'favorite' })}><Heart className="h-4 w-4 text-destructive" />הוספה למועדפים</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="gap-2 text-sm" onSelect={() => setPending({ kind: 'export' })}><Download className="h-4 w-4" />הורדה לקובץ אקסל</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {pending && <div role="group" aria-label="אישור פעולה לנבחרים" className="flex basis-full items-center gap-2 rounded-lg bg-muted/60 px-2 py-1.5 text-sm">
      <span className="min-w-0 flex-1">{question}</span>
      <Button size="sm" className="btn-green-3d h-8" disabled={busy} onClick={() => void run()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : confirmLabel}</Button>
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="ביטול" onClick={() => setPending(null)}><X className="h-4 w-4" /></Button>
    </div>}
  </>;
}

async function exportListings(ids: string[]) {
  const { data, error } = await supabase.from('listings').select('property_title,address,neighborhood,city,deal_type,asking_price,rooms,sqm,floor,status,source_url,created_at').in('id', ids);
  if (error) throw error;
  const head = ['כותרת', 'כתובת', 'שכונה', 'עיר', 'עסקה', 'מחיר', 'חדרים', 'מ״ר', 'קומה', 'סטטוס', 'קישור', 'נוצר'];
  const cell = (v: unknown) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const rows = (data ?? []).map(r => [r.property_title, r.address, r.neighborhood, r.city, r.deal_type === 'rent' ? 'השכרה' : 'מכירה', r.asking_price, r.rooms, r.sqm, r.floor, LISTING_STATUS_LABELS[r.status] ?? r.status, r.source_url, new Date(r.created_at).toLocaleDateString('he-IL')].map(cell).join(','));
  const blob = new Blob(['\uFEFF' + [head.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `נכסים ${new Date().toLocaleDateString('he-IL').replace(/\./g, ' ')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
