// One place for everything that happened around a property: shares, leads, interested visitors, tours and calls.
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@/lib/router-compat';
import { CalendarCheck, ChevronDown, Eye, Loader2, Megaphone, Phone, Share2, UserPlus } from 'lucide-react';
import { CAMPAIGN_CHANNELS, campaignChannelOf } from '@/lib/campaignChannels';
import { useState, type ReactNode } from 'react';
import { publicUrl } from '@/lib/publicUrl';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatPhoneDisplay } from '@/lib/formatPhone';

type Item = { key: string; at: string; kind: 'share' | 'lead' | 'interest' | 'tour' | 'call' | 'campaign'; title: string; detail?: string; leadId?: string | null; facts: Fact[] };

const KIND: Record<Item['kind'], { label: string; icon: ReactNode; tone: string }> = {
  share: { label: 'שיתופים', icon: <Share2 />, tone: 'text-[#ff5fa8]' },
  lead: { label: 'לקוחות', icon: <UserPlus />, tone: 'text-success' },
  interest: { label: 'מתעניינים', icon: <Eye />, tone: 'text-warning' },
  tour: { label: 'סיורים', icon: <CalendarCheck />, tone: 'text-sale' },
  call: { label: 'שיחות', icon: <Phone />, tone: 'text-lead-phone' },
  campaign: { label: 'קמפיינים', icon: <Megaphone />, tone: 'text-[#f97316]' },
};

type Fact = { label: string; value: string; link?: boolean };
/** 17/12/26 · 14:05 */
function stamp(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} · ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function facts(list: [string, string | null | undefined, boolean?][]): Fact[] {
  return list.filter(([, v]) => !!v && String(v).trim()).map(([label, value, link]) => ({ label, value: String(value), link }));
}

/** A row opens downward only when it has details to show; the arrow appears only then. */
function ActivityRow({ item, onOpenLead }: { item: Item; onOpenLead: (leadId: string) => void }) {
  const [open, setOpen] = useState(false);
  const expandable = item.facts.length > 0;
  return <li>
    <button type="button" disabled={!expandable && !item.leadId} aria-expanded={expandable ? open : undefined} onClick={() => { if (expandable) setOpen(v => !v); else if (item.leadId) onOpenLead(item.leadId); }} className="flex w-full items-start gap-3 py-2.5 text-right enabled:hover:bg-muted/40 disabled:cursor-default">
      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center [&_svg]:h-5 [&_svg]:w-5 ${KIND[item.kind].tone}`}>{KIND[item.kind].icon}</span>
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{item.title}</span>{item.detail && <span className="line-clamp-2 text-sm text-muted-foreground">{item.detail}</span>}</span>
      <time className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground" dateTime={item.at}>{stamp(item.at)}</time>
      {expandable && <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />}
    </button>
    {expandable && open && <dl className="mb-2.5 space-y-1.5 rounded-lg bg-muted/40 p-3 text-sm">
      {item.facts.map(f => <div key={f.label} className="flex min-w-0 gap-2"><dt className="shrink-0 text-muted-foreground">{f.label}:</dt><dd className="min-w-0 break-words">{f.link ? <a href={f.value} target="_blank" rel="noopener noreferrer" dir="ltr" className="break-all text-primary underline-offset-2 hover:underline">{f.value}</a> : f.value}</dd></div>)}
      {item.leadId && <button type="button" onClick={() => onOpenLead(item.leadId!)} className="pt-1 text-sm font-semibold text-primary hover:underline">פתיחת כרטיס הלקוח</button>}
    </dl>}
  </li>;
}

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
      const [shares, links, interest, tours, calls, campaigns] = await Promise.all([
        rows(supabase.from('property_shares').select('id, created_at, lead_phone, views_count, token, expires_at, updated_at').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(100)),
        rows(supabase.from('lead_listings').select('id, created_at, lead_id, relation').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(100)),
        rows(supabase.from('public_listing_interest').select('id, created_at, visitor_name, visitor_phone, lead_id, intent, callback_window, rita_engaged_at, unlocked_at').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(100)),
        rows(supabase.from('property_tours').select('id, created_at, scheduled_at, client_name, client_phone, lead_id, status, property_address').eq('listing_id', listingId).order('scheduled_at', { ascending: false }).limit(100)),
        rows(supabase.from('rita_call_contexts').select('id, created_at, full_name, lead_phone, lead_id, direction, transcript_summary, status').eq('property_id', listingId).order('created_at', { ascending: false }).limit(100)),
        rows((supabase.from('campaign_logs') as any).select('id, created_at, channel, campaign_name, status, total_sent, view_count').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(100) as PromiseLike<{ data: { id: string; created_at: string; channel: string | null; campaign_name: string | null; status: string | null; total_sent: number | null; view_count: number | null }[] | null; error: unknown }>),
      ]);
      const leadIds = [...new Set(links.map(l => l.lead_id).filter(Boolean))] as string[];
      const leads = leadIds.length ? await rows(supabase.from('leads').select('id, full_name, phone_number').in('id', leadIds)) : [];
      const leadName = new Map(leads.map(l => [l.id, l.full_name || formatPhoneDisplay(l.phone_number)]));
      const items: Item[] = [
        ...shares.map(s => ({ key: `s${s.id}`, at: s.created_at, kind: 'share' as const, title: s.lead_phone ? `נשלח אל ${formatPhoneDisplay(s.lead_phone)}` : 'קישור שיתוף נוצר', detail: s.views_count ? `${s.views_count} צפיות` : undefined,
          facts: facts([['קישור', s.token ? publicUrl(`/share/property/${s.token}`) : null, true], ['נשלח אל', s.lead_phone ? formatPhoneDisplay(s.lead_phone) : null], ['נוצר', stamp(s.created_at)], ['צפיות', s.views_count ? String(s.views_count) : null], ['צפייה אחרונה', s.views_count && s.updated_at !== s.created_at ? stamp(s.updated_at) : null], ['בתוקף עד', stamp(s.expires_at)]]) })),
        ...links.map(l => ({ key: `l${l.id}`, at: l.created_at, kind: 'lead' as const, title: leadName.get(l.lead_id) ?? 'לקוח', detail: ({ interested: 'מתעניין', owner: 'בעל הנכס', matched: 'מתאים לנכס', buyer: 'קונה', renter: 'שוכר', seller: 'מוכר', landlord: 'משכיר' } as Record<string, string>)[String(l.relation ?? '')] ?? (l.relation || undefined), leadId: l.lead_id, facts: [] as Fact[] })),
        ...interest.map(i => ({ key: `i${i.id}`, at: i.created_at, kind: 'interest' as const, title: i.visitor_name || formatPhoneDisplay(i.visitor_phone), detail: i.visitor_name && i.visitor_phone ? formatPhoneDisplay(i.visitor_phone) : undefined, leadId: i.lead_id,
          facts: facts([['טלפון', i.visitor_phone ? formatPhoneDisplay(i.visitor_phone) : null], ['כוונה', i.intent], ['זמן נוח לחזרה', i.callback_window], ['ריטה בשיחה', stamp(i.rita_engaged_at)], ['פרטים נפתחו', stamp(i.unlocked_at)]]) })),
        ...tours.map(t => ({ key: `t${t.id}`, at: t.scheduled_at ?? t.created_at, kind: 'tour' as const, title: t.client_name || formatPhoneDisplay(t.client_phone), detail: t.scheduled_at ? stamp(t.scheduled_at) ?? undefined : undefined, leadId: t.lead_id,
          facts: facts([['מועד', stamp(t.scheduled_at)], ['כתובת', t.property_address], ['טלפון', t.client_phone ? formatPhoneDisplay(t.client_phone) : null], ['סטטוס', t.status], ['נקבע', stamp(t.created_at)]]) })),
        ...calls.map(c => ({ key: `c${c.id}`, at: c.created_at, kind: 'call' as const, title: c.full_name || formatPhoneDisplay(c.lead_phone), detail: c.direction === 'inbound' ? 'שיחה נכנסת' : 'שיחה יוצאת', leadId: c.lead_id,
          facts: facts([['סיכום', c.transcript_summary], ['טלפון', c.lead_phone ? formatPhoneDisplay(c.lead_phone) : null], ['סטטוס', c.status]]) })),
        ...campaigns.map(c => { const channel = CAMPAIGN_CHANNELS.find(x => x.id === campaignChannelOf(c.channel))?.label ?? 'פייסבוק'; const scheduled = /schedul|pending|queued/i.test(String(c.status ?? '')); return { key: `m${c.id}`, at: c.created_at, kind: 'campaign' as const, title: `קמפיין ב${channel.replace(/^הוואטסאפ שלי$/, 'וואטסאפ האישי')}`, detail: scheduled ? 'מתוזמן' : c.total_sent ? `נשלח אל ${c.total_sent}` : c.view_count ? `${c.view_count} צפיות` : 'פורסם',
          facts: facts([['קמפיין', c.campaign_name], ['ערוץ', channel], ['סטטוס', scheduled ? 'מתוזמן' : /fail|error/i.test(String(c.status ?? '')) ? 'נכשל' : 'פורסם'], ['נשלח אל', c.total_sent ? String(c.total_sent) : null], ['צפיות', c.view_count ? String(c.view_count) : null]]) }; }),
      ].filter(item => item.at).sort((a, b) => b.at.localeCompare(a.at));
      return items;
    },
  });
  const counts = (Object.keys(KIND) as Item['kind'][]).map(kind => ({ kind, count: (data ?? []).filter(i => i.kind === kind).length }));
  const body = <>
      <div className="grid grid-cols-3 gap-1 text-center sm:grid-cols-6">
        {counts.map(({ kind, count }) => <div key={kind} className="rounded-lg border bg-muted/30 px-1 py-2">
          <span className={`mx-auto flex h-5 w-5 items-center justify-center [&_svg]:h-5 [&_svg]:w-5 ${KIND[kind].tone}`}>{KIND[kind].icon}</span>
          <div className="mt-1 text-lg font-bold tabular-nums">{count}</div>
          <div className="text-[11px] text-muted-foreground">{KIND[kind].label}</div>
        </div>)}
      </div>
      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : !data?.length ? <p className="py-8 text-center text-muted-foreground">עדיין אין פעילות סביב הנכס הזה</p>
        : <ol className="divide-y">
          {data.map(item => <ActivityRow key={item.key} item={item} onOpenLead={leadId => { onOpenChange(false); navigate(`/lead-crm/${leadId}`, { state: { crmReturnTo: window.location.pathname + window.location.search } }); }} />)}
        </ol>}
  </>;
  if (inline) return open ? <section dir="rtl" className="space-y-3 p-3" onClick={e => e.stopPropagation()}>
    {body}
  </section> : null;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent dir="rtl" className="max-h-[85vh] space-y-4 overflow-y-auto sm:max-w-lg" onClick={e => e.stopPropagation()}>
      <DialogHeader><DialogTitle className="text-right text-lg leading-snug">פעילות הנכס<span className="block text-sm font-normal text-muted-foreground">{title}</span></DialogTitle></DialogHeader>
      {body}
    </DialogContent>
  </Dialog>;
}
