// One place for everything that happened around a property: shares, leads, interested visitors, tours and calls.
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@/lib/router-compat';
import { CalendarCheck, Eye, Loader2, Phone, Share2, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatPhoneDisplay } from '@/lib/formatPhone';

type Item = { key: string; at: string; kind: 'share' | 'lead' | 'interest' | 'tour' | 'call'; title: string; detail?: string; leadId?: string | null };

const KIND: Record<Item['kind'], { label: string; icon: ReactNode; tone: string }> = {
  share: { label: 'שיתופים', icon: <Share2 />, tone: 'text-primary' },
  lead: { label: 'לקוחות', icon: <UserPlus />, tone: 'text-success' },
  interest: { label: 'מתעניינים', icon: <Eye />, tone: 'text-warning' },
  tour: { label: 'סיורים', icon: <CalendarCheck />, tone: 'text-sale' },
  call: { label: 'שיחות', icon: <Phone />, tone: 'text-lead-phone' },
};

async function rows<T>(query: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  try { const { data, error } = await query; return error ? [] : data ?? []; } catch { return []; }
}

export function ListingActivityDialog({ listingId, title, open, onOpenChange, inline = false }: { listingId: string; title: string; open: boolean; onOpenChange: (open: boolean) => void; /** Shown inside the open card, below its header, instead of a window. */ inline?: boolean }) {
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ['listing-activity', listingId],
    enabled: open,
    staleTime: 30_000,
    queryFn: async () => {
      const [shares, links, interest, tours, calls] = await Promise.all([
        rows(supabase.from('property_shares').select('id, created_at, lead_phone, views_count').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(100)),
        rows(supabase.from('lead_listings').select('id, created_at, lead_id, relation').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(100)),
        rows(supabase.from('public_listing_interest').select('id, created_at, visitor_name, visitor_phone, lead_id, intent').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(100)),
        rows(supabase.from('property_tours').select('id, created_at, scheduled_at, client_name, client_phone, lead_id, status').eq('listing_id', listingId).order('scheduled_at', { ascending: false }).limit(100)),
        rows(supabase.from('rita_call_contexts').select('id, created_at, full_name, lead_phone, lead_id, direction, transcript_summary').eq('property_id', listingId).order('created_at', { ascending: false }).limit(100)),
      ]);
      const leadIds = [...new Set(links.map(l => l.lead_id).filter(Boolean))] as string[];
      const leads = leadIds.length ? await rows(supabase.from('leads').select('id, full_name, phone_number').in('id', leadIds)) : [];
      const leadName = new Map(leads.map(l => [l.id, l.full_name || formatPhoneDisplay(l.phone_number)]));
      const items: Item[] = [
        ...shares.map(s => ({ key: `s${s.id}`, at: s.created_at, kind: 'share' as const, title: s.lead_phone ? `נשלח אל ${formatPhoneDisplay(s.lead_phone)}` : 'קישור שיתוף נוצר', detail: s.views_count ? `${s.views_count} צפיות` : undefined })),
        ...links.map(l => ({ key: `l${l.id}`, at: l.created_at, kind: 'lead' as const, title: leadName.get(l.lead_id) ?? 'לקוח', detail: l.relation ?? undefined, leadId: l.lead_id })),
        ...interest.map(i => ({ key: `i${i.id}`, at: i.created_at, kind: 'interest' as const, title: i.visitor_name || formatPhoneDisplay(i.visitor_phone), detail: i.visitor_name && i.visitor_phone ? formatPhoneDisplay(i.visitor_phone) : undefined, leadId: i.lead_id })),
        ...tours.map(t => ({ key: `t${t.id}`, at: t.scheduled_at ?? t.created_at, kind: 'tour' as const, title: t.client_name || formatPhoneDisplay(t.client_phone), detail: t.scheduled_at ? new Date(t.scheduled_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : undefined, leadId: t.lead_id })),
        ...calls.map(c => ({ key: `c${c.id}`, at: c.created_at, kind: 'call' as const, title: c.full_name || formatPhoneDisplay(c.lead_phone), detail: c.transcript_summary ?? (c.direction === 'inbound' ? 'שיחה נכנסת' : 'שיחה יוצאת'), leadId: c.lead_id })),
      ].filter(item => item.at).sort((a, b) => b.at.localeCompare(a.at));
      return items;
    },
  });
  const counts = (Object.keys(KIND) as Item['kind'][]).map(kind => ({ kind, count: (data ?? []).filter(i => i.kind === kind).length }));
  const body = <>
      <div className="grid grid-cols-5 gap-1 text-center">
        {counts.map(({ kind, count }) => <div key={kind} className="rounded-lg border bg-muted/30 px-1 py-2">
          <span className={`mx-auto flex h-5 w-5 items-center justify-center [&_svg]:h-5 [&_svg]:w-5 ${KIND[kind].tone}`}>{KIND[kind].icon}</span>
          <div className="mt-1 text-lg font-bold tabular-nums">{count}</div>
          <div className="text-[11px] text-muted-foreground">{KIND[kind].label}</div>
        </div>)}
      </div>
      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : !data?.length ? <p className="py-8 text-center text-muted-foreground">עדיין אין פעילות סביב הנכס הזה</p>
        : <ol className="divide-y">
          {data.map(item => <li key={item.key}>
            <button type="button" disabled={!item.leadId} onClick={() => { if (item.leadId) { onOpenChange(false); navigate(`/lead-crm/${item.leadId}`, { state: { crmReturnTo: window.location.pathname + window.location.search } }); } }} className="flex w-full items-start gap-3 py-2.5 text-right enabled:hover:bg-muted/40 disabled:cursor-default">
              <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center [&_svg]:h-5 [&_svg]:w-5 ${KIND[item.kind].tone}`}>{KIND[item.kind].icon}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{item.title}</span>{item.detail && <span className="line-clamp-2 text-sm text-muted-foreground">{item.detail}</span>}</span>
              <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.at}>{new Date(item.at).toLocaleDateString('he-IL', { day: 'numeric', month: 'short' })}</time>
            </button>
          </li>)}
        </ol>}
  </>;
  if (inline) return open ? <section dir="rtl" className="space-y-3 rounded-lg border bg-card p-3" onClick={e => e.stopPropagation()}>
    <div className="flex items-start gap-2"><h3 className="min-w-0 flex-1 text-lg font-bold leading-snug">פעילות הנכס</h3><Button type="button" variant="ghost" size="icon" className="-my-1 h-8 w-8 shrink-0" aria-label="סגירת פעילות הנכס" onClick={() => onOpenChange(false)}><X className="h-5 w-5" /></Button></div>
    {body}
  </section> : null;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent dir="rtl" className="max-h-[85vh] space-y-4 overflow-y-auto sm:max-w-lg" onClick={e => e.stopPropagation()}>
      <DialogHeader><DialogTitle className="text-right text-lg leading-snug">פעילות הנכס<span className="block text-sm font-normal text-muted-foreground">{title}</span></DialogTitle></DialogHeader>
      {body}
    </DialogContent>
  </Dialog>;
}
