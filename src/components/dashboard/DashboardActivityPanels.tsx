import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { he } from 'date-fns/locale';
import { ChevronLeft, Loader2 } from 'lucide-react';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { useCreditWallet } from '@/hooks/useSubscription';
import { ilsToCredits } from '@/lib/credits';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { CAMPAIGN_CHANNELS, campaignChannelOf } from '@/lib/campaignChannels';
import { CampaignServiceIcon } from '@/components/campaigns/CampaignServiceIcon';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

const ago = (iso?: string | null) => (iso ? formatDistanceToNow(new Date(iso), { addSuffix: true, locale: he }) : '');
const Empty = ({ text }: { text: string }) => <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;
const Loading = () => <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

/** The latest client conversations, each opening its chat in one tap. */
export function DashboardChatsPanel() {
  const owner = useActiveWorkspaceOwnerId();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-recent-chats', owner],
    enabled: !!owner,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await (supabase.from('leads') as any)
        .select('id, full_name, phone_number, profile_picture_url, last_interaction_at')
        .eq('workspace_owner_id', owner).not('last_interaction_at', 'is', null)
        .order('last_interaction_at', { ascending: false }).limit(6);
      return (data ?? []) as { id: string; full_name: string | null; phone_number: string; profile_picture_url: string | null; last_interaction_at: string | null }[];
    },
  });
  if (isLoading) return <Loading />;
  if (!data?.length) return <Empty text="עדיין אין שיחות" />;
  return (
    <div className="divide-y divide-border/60">
      {data.map((lead) => {
        const name = lead.full_name?.trim() || formatPhoneDisplay(lead.phone_number);
        return (
          <button key={lead.id} type="button" onClick={() => navigate(`/inbox?chat=${lead.id}`)} className="flex w-full items-center gap-3 py-2.5 text-start">
            <Avatar className="h-10 w-10 shrink-0"><AvatarImage src={lead.profile_picture_url ?? undefined} alt="" /><AvatarFallback>{name.slice(0, 1)}</AvatarFallback></Avatar>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{name}</span>
              {lead.full_name && <span className="block truncate text-xs text-muted-foreground" dir="ltr" style={{ textAlign: 'right' }}>{formatPhoneDisplay(lead.phone_number)}</span>}
            </span>
            <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">{ago(lead.last_interaction_at)}</span>
          </button>
        );
      })}
      <button type="button" onClick={() => navigate('/inbox')} className="flex w-full items-center justify-center gap-1 pt-2.5 text-sm font-semibold text-primary">לכל הצ׳אטים<ChevronLeft className="h-4 w-4" /></button>
    </div>
  );
}

const RUNNING = ['processing', 'publishing', 'sending', 'posting', 'queued', 'pending', 'scheduled'];
const statusText = (status: string) => {
  const s = status.toLowerCase();
  if (s === 'scheduled') return 'מתוזמן';
  if (RUNNING.includes(s)) return 'רץ עכשיו';
  if (s === 'failed' || s === 'error') return 'נכשל';
  if (s === 'draft') return 'טיוטה';
  return 'נשלח';
};

/** Running campaigns first, then the latest ones, with one tap to every channel's page. */
export function DashboardCampaignsPanel() {
  const owner = useActiveWorkspaceOwnerId();
  const navigate = useNavigate();
  const counts = useSidebarCounts();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-recent-campaigns', owner],
    enabled: !!owner,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await (supabase.from('campaign_logs') as any)
        .select('id, campaign_name, name, channel, status, created_at')
        .eq('workspace_owner_id', owner).eq('is_archived', false)
        .order('created_at', { ascending: false }).limit(200);
      type Row = { id: string; campaign_name: string | null; name: string | null; channel: string | null; status: string | null; created_at: string };
      // Personal WhatsApp launches live in the queue, one card per batch, like the campaigns page.
      const { data: queue } = await (supabase.from('campaign_activity_queue') as any)
        .select('wa_batch:payload->>wa_batch, status, created_at')
        .eq('workspace_owner_id', owner).not('wa_instance_id', 'is', null)
        .order('created_at', { ascending: false }).limit(500);
      const batches = new Map<string, Row>();
      for (const q of (queue ?? []) as { wa_batch: string | null; status: string | null; created_at: string }[]) {
        if (!q.wa_batch) continue;
        const current = batches.get(q.wa_batch);
        const live = ['pending', 'queued', 'processing'].includes(String(q.status ?? ''));
        if (!current) batches.set(q.wa_batch, { id: `wa:${q.wa_batch}`, campaign_name: null, name: null, channel: 'whatsapp_personal', status: live ? 'running' : 'sent', created_at: q.created_at });
        else if (live) current.status = 'running';
      }
      return [...((data ?? []) as Row[]), ...batches.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });
  if (isLoading) return <Loading />;
  const rows = data ?? [];
  // The same counts as the tile and the campaigns page.
  const totals = counts.data?.campaignChannels as Record<string, number> | undefined;
  const local = new Map<string, number>();
  for (const row of rows) { const ch = campaignChannelOf(row.channel); if (ch) local.set(ch, (local.get(ch) ?? 0) + 1); }
  const countOf = (id: string) => totals?.[id] ?? local.get(id) ?? 0;
  const channels = CAMPAIGN_CHANNELS.filter((c) => countOf(c.id) > 0);
  const latest = [...rows].sort((a, b) => Number(RUNNING.includes(String(b.status ?? '').toLowerCase())) - Number(RUNNING.includes(String(a.status ?? '').toLowerCase()))).slice(0, 6);
  if (!rows.length && !channels.length) return <Empty text="עדיין אין קמפיינים" />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-center gap-2">
        {channels.map((c) => (
          <button key={c.id} type="button" onClick={() => navigate(`/campaigns?tab=published&feed=${c.id}`)} title={c.label}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-background px-3 text-sm font-bold tabular-nums">
            <CampaignServiceIcon channel={c.icon} className="h-5 w-5" />{countOf(c.id)}
          </button>
        ))}
      </div>
      <div className="divide-y divide-border/60">
        {latest.map((row) => {
          const ch = campaignChannelOf(row.channel);
          const meta = CAMPAIGN_CHANNELS.find((c) => c.id === ch);
          const running = statusText(String(row.status ?? '')) === 'רץ עכשיו';
          return (
            <button key={row.id} type="button" onClick={() => navigate(`/campaigns?tab=published${ch ? `&feed=${ch}` : ''}`)} className="flex w-full items-center gap-3 py-2.5 text-start">
              {meta ? <CampaignServiceIcon channel={meta.icon} className="h-6 w-6" /> : <span className="h-6 w-6" />}
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{row.campaign_name || row.name || meta?.label || 'קמפיין'}</span>
              <span className="shrink-0 text-xs font-semibold" style={{ color: running ? '#16a34a' : undefined }}>{statusText(String(row.status ?? ''))}</span>
              <span className="shrink-0 whitespace-nowrap text-end text-xs text-muted-foreground">{ago(row.created_at)}</span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => navigate('/campaigns')} className="flex w-full items-center justify-center gap-1 text-sm font-semibold text-primary">לכל הקמפיינים<ChevronLeft className="h-4 w-4" /></button>
    </div>
  );
}

/** Balance split into paid and bonus credits, the latest movements, and a green top up button. */
export function DashboardCreditsPanel() {
  const navigate = useNavigate();
  const { data, isLoading } = useCreditWallet();
  if (isLoading) return <Loading />;
  if (!data) return <Empty text="אין נתוני קרדיטים" />;
  const c = (ils: number) => Math.floor(ilsToCredits(ils)).toLocaleString('he-IL');
  const bonus = data.dailyBonus + data.welcomeBonus;
  const topUp = () => navigate('/wallet?topup=1');
  // The daily bonus never shows in the history: deposits and recent credit actions only.
  const moves = data.transactions.filter(t => !/בונוס יומי/.test(t.note ?? ''));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl border border-border/70 p-3"><p className="text-xs text-muted-foreground">קרדיטים בונוס</p><p className="text-xl font-extrabold tabular-nums" style={{ color: '#7c3aed' }}>{c(bonus)}</p></div>
        <button type="button" onClick={topUp} className="rounded-xl border border-border/70 p-3 hover:bg-muted/40"><p className="text-xs text-muted-foreground">קרדיטים בתשלום</p><p className="text-xl font-extrabold tabular-nums" style={{ color: '#16a34a' }}>{c(Math.max(0, data.balance - bonus))}</p></button>
      </div>
      {moves.length > 0 && (
        <div className="divide-y divide-border/60">
          {moves.slice(0, 4).map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{(t.note ?? '').split('|').pop() || (Number(t.amount_ils) > 0 ? 'הפקדה' : 'חיוב')}</span>
              <span className="shrink-0 font-bold tabular-nums" dir="ltr" style={{ color: Number(t.amount_ils) > 0 ? '#16a34a' : undefined }}>{Number(t.amount_ils) > 0 ? '+' : ''}{Math.round(ilsToCredits(Number(t.amount_ils)))}</span>
              <span className="shrink-0 whitespace-nowrap text-end text-xs text-muted-foreground">{ago(t.created_at)}</span>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={topUp} className="h-11 w-full rounded-xl text-sm font-bold" style={{ backgroundColor: '#16a34a', color: '#fff' }}>טעינת קרדיטים</button>
    </div>
  );
}
