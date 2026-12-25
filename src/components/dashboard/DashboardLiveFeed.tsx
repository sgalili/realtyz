import { useEffect, useRef } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AlarmClock, BellRing, CalendarCheck, FileSignature, Home, Loader2, MessageCircle, MessageSquare, PauseCircle, UserPlus, type LucideIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { CampaignServiceIcon } from '@/components/campaigns/CampaignServiceIcon';
import { CAMPAIGN_CHANNELS, campaignChannelOf } from '@/lib/campaignChannels';

type FeedItem = { key: string; at: string; text: string; color: string; icon?: LucideIcon; channel?: string; to?: string };

const PAGE = 25;
const FEED_RETURN_KEY = 'dashboard-feed-return';
const PER_SOURCE = 14;

const time = (iso: string) => {
  const d = new Date(iso); const now = new Date();
  const hm = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return hm;
  if (days === 1) return `אתמול ${hm}`;
  return `${d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })} ${hm}`;
};

async function rows<T>(query: PromiseLike<{ data: unknown }>): Promise<T[]> {
  try { const { data } = await query; return (data ?? []) as T[]; } catch { return []; }
}

/** One page of everything that happened in the workspace before `before`, newest first. */
async function fetchFeed(ws: string, before: string): Promise<FeedItem[]> {
  const db = supabase as any;
  const [leads, items, campaigns, docs, listings, talks, rita] = await Promise.all([
    rows<{ id: string; full_name: string | null; created_at: string }>(db.from('leads').select('id, full_name, created_at').eq('workspace_owner_id', ws).lt('created_at', before).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    rows<{ id: string; title: string | null; item_type: string | null; created_at: string }>(db.from('scheduled_items').select('id, title, item_type, created_at').eq('workspace_owner_id', ws).lt('created_at', before).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    rows<{ id: string; campaign_name: string | null; channel: string | null; status: string | null; created_at: string }>(db.from('campaign_logs').select('id, campaign_name, channel, status, created_at').eq('workspace_owner_id', ws).lt('created_at', before).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    rows<{ id: string; title: string | null; created_at: string }>(db.from('closing_documents').select('id, title, created_at').eq('workspace_owner_id', ws).lt('created_at', before).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    rows<{ id: string; property_title: string | null; city: string | null; created_at: string }>(db.from('listings').select('id, property_title, city, created_at').eq('workspace_owner_id', ws).is('canonical_duplicate_of', null).lt('created_at', before).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    rows<{ id: string; full_name: string | null; last_interaction_at: string }>(db.from('leads').select('id, full_name, last_interaction_at').eq('workspace_owner_id', ws).not('last_interaction_at', 'is', null).lt('last_interaction_at', before).order('last_interaction_at', { ascending: false }).limit(PER_SOURCE)),
    rows<{ id: string; phone: string | null; last_message_at: string }>(db.from('rita_live_sessions').select('id, phone, last_message_at').eq('user_id', ws).not('last_message_at', 'is', null).lt('last_message_at', before).order('last_message_at', { ascending: false }).limit(PER_SOURCE)),
  ]);
  // A "conversation" line only for a client with real messages, ending with how many the conversation holds.
  const talkCounts = new Map<string, number>();
  if (talks.length) {
    const msgs = await rows<{ lead_id: string }>(db.from('messages').select('lead_id').in('lead_id', talks.map(t => t.id)).limit(10000));
    for (const m of msgs) talkCounts.set(m.lead_id, (talkCounts.get(m.lead_id) ?? 0) + 1);
  }
  const name = (value: string | null | undefined) => value?.trim() || 'לקוח';
  const out: FeedItem[] = [
    ...leads.map((l) => ({ key: `lead:${l.id}`, at: l.created_at, text: `נכנס לקוח חדש: ${name(l.full_name)}`, color: '#ea580c', icon: UserPlus, to: `/lead-crm/${l.id}` })),
    ...items.map((i) => {
      const kind = String(i.item_type ?? '');
      const reminder = kind === 'reminder' || kind === 'follow_up';
      const tour = kind === 'tour';
      return { key: `item:${i.id}`, at: i.created_at, text: `${reminder ? 'נוספה תזכורת' : tour ? 'נקבע סיור' : 'נוספה משימה'}${i.title ? `: ${i.title}` : ''}`, color: reminder ? '#db2777' : tour ? '#ea580c' : '#7c3aed', icon: reminder ? AlarmClock : tour ? CalendarCheck : BellRing, to: tour ? `/command-center?tab=tours&focus=${encodeURIComponent(i.id)}` : `/command-center?tab=tasks&focus=${encodeURIComponent(`task-${i.id}`)}` };
    }),
    ...campaigns.map((c) => {
      const ch = campaignChannelOf(c.channel);
      const meta = CAMPAIGN_CHANNELS.find((x) => x.id === ch);
      const status = String(c.status ?? '').toLowerCase();
      const stopped = ['paused', 'stopped', 'cancelled', 'canceled'].includes(status);
      const verb = stopped ? 'קמפיין הופסק' : status === 'scheduled' ? 'קמפיין תוזמן' : status === 'failed' ? 'קמפיין נכשל' : 'קמפיין פורסם';
      return { key: `camp:${c.id}`, at: c.created_at, text: `${verb}${meta ? ` ב${meta.label}` : ''}${c.campaign_name ? `: ${c.campaign_name}` : ''}`, color: stopped || status === 'failed' ? '#dc2626' : '#c2410c', icon: stopped ? PauseCircle : undefined, channel: meta?.icon, to: `/campaigns?tab=published${ch ? `&feed=${ch}` : ''}` };
    }),
    ...docs.map((d) => ({ key: `doc:${d.id}`, at: d.created_at, text: `נשלח מסמך לחתימה${d.title ? `: ${d.title}` : ''}`, color: '#0d9488', icon: FileSignature, to: '/signatures' })),
    ...listings.map((l) => ({ key: `listing:${l.id}`, at: l.created_at, text: `נוסף נכס: ${[l.property_title, l.city].filter(Boolean).join(', ') || 'נכס חדש'}`, color: '#16a34a', icon: Home, to: `/properties/${l.id}` })),
    ...talks.filter((t) => (talkCounts.get(t.id) ?? 0) > 0).map((t) => ({ key: `talk:${t.id}:${t.last_interaction_at}`, at: t.last_interaction_at, text: `שיחה עם ${name(t.full_name)} (${talkCounts.get(t.id)})`, color: '#2563eb', icon: MessageSquare, to: `/inbox?chat=${t.id}` })),
    ...rita.map((r) => ({ key: `rita:${r.id}:${r.last_message_at}`, at: r.last_message_at, text: 'צ׳אט עם ריטה', color: '#06b6c4', icon: MessageCircle })),
  ];
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, PAGE);
}

/**
 * The dashboard's live log: everything that happens in the account, newest first, refreshed in real
 * time, loading the next group as the list scrolls to its end. A small icon and a colored line per event.
 */
export function DashboardLiveFeed() {
  const ws = useActiveWorkspaceOwnerId();
  const navigate = useNavigate();
  const end = useRef<HTMLDivElement>(null);
  const feed = useInfiniteQuery({
    queryKey: ['dashboard-live-feed', ws],
    enabled: !!ws,
    initialPageParam: new Date(Date.now() + 60_000).toISOString(),
    queryFn: ({ pageParam }) => fetchFeed(ws!, pageParam),
    getNextPageParam: (last) => (last.length < PAGE ? undefined : last[last.length - 1]!.at),
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;
  useEffect(() => {
    const node = end.current;
    if (!node || !hasNextPage) return;
    const observer = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const seen = new Set<string>();
  const items = (feed.data?.pages ?? []).flat().filter((item) => (seen.has(item.key) ? false : (seen.add(item.key), true)));
  // Back from a line's page: return to that same line, loading more of the log until it is there.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current || feed.isLoading) return;
    let saved: { key: string; y: number } | null = null;
    try { saved = JSON.parse(window.sessionStorage.getItem(FEED_RETURN_KEY) ?? 'null'); } catch { /* storage unavailable */ }
    if (!saved) { restoredRef.current = true; return; }
    const node = document.querySelector(`[data-feed-key="${CSS.escape(saved.key)}"]`);
    if (!node && hasNextPage && (feed.data?.pages.length ?? 0) < 20) { if (!isFetchingNextPage) void fetchNextPage(); return; }
    restoredRef.current = true;
    try { window.sessionStorage.removeItem(FEED_RETURN_KEY); } catch { /* storage unavailable */ }
    const y = saved.y;
    [60, 300, 700].forEach(d => window.setTimeout(() => { if (node) node.scrollIntoView({ block: 'center' }); else window.scrollTo({ top: y }); }, d));
  }, [feed.isLoading, feed.data?.pages.length, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const open = (item: FeedItem) => {
    if (!item.to) return;
    try { window.sessionStorage.setItem(FEED_RETURN_KEY, JSON.stringify({ key: item.key, y: window.scrollY })); } catch { /* storage unavailable */ }
    navigate(item.to);
  };
  if (feed.isLoading) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!items.length) return null;
  return (
    <section dir="rtl" aria-label="מה קורה עכשיו" className="rounded-2xl border border-border/70 bg-card px-3 py-1 shadow-sm">
      <h2 className="sr-only">מה קורה עכשיו</h2>
      <ul className="divide-y divide-border/50">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.key} data-feed-key={item.key}>
              <button type="button" disabled={!item.to} onClick={() => open(item)} className="flex w-full items-center gap-2.5 py-2.5 text-start disabled:cursor-default">
                {item.channel && !Icon ? <CampaignServiceIcon channel={item.channel as never} className="h-4 w-4 shrink-0" /> : Icon ? <Icon className="h-4 w-4 shrink-0" style={{ color: item.color }} aria-hidden /> : null}
                <span className="min-w-0 flex-1 truncate text-sm font-medium" style={{ color: item.color }}>{item.text}</span>
                <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">{time(item.at)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div ref={end} className="flex justify-center py-2">{isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}</div>
    </section>
  );
}
