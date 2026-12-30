import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { he } from 'date-fns/locale';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronLeft, Clock, Loader2, Plus } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { isPendingSignatureStatus, signatureStatusHebrew } from '@/lib/signatureStatus';
import { cn } from '@/lib/utils';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { fetchRitaLiveHistory, mergeRitaHistory } from '@/lib/ritaLiveHistory';
import { WhatsAppTicks } from '@/components/inbox/WhatsAppTicks';
import { MediaMessage, extractChatMedia } from '@/components/inbox/MediaMessage';
import type { DeliveryStatus } from '@/lib/chatReceipts';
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

type LastMsg = { lead_id: string; content: string | null; direction: string | null; created_at: string; status: string | null };
const firstLine = (text?: string | null) => (text ?? '').split('\n').map(l => l.trim()).find(Boolean) ?? '';
const tickStatus = (s?: string | null): DeliveryStatus => (s === 'read' || s === 'delivered' || s === 'failed' || s === 'pending' ? s : 'sent');
const CLIENT_BLUE = '#1d4ed8';

/** The latest client conversations: name with the time and status on its line, the last message's first line under it.
 *  A tap shows the whole conversation in the same card, with a way to the full chat page. */
export function DashboardChatsPanel() {
  const owner = useActiveWorkspaceOwnerId();
  const navigate = useNavigate();
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-recent-chats', owner],
    enabled: !!owner,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await (supabase.from('leads') as any)
        .select('id, full_name, phone_number, profile_picture_url, last_interaction_at')
        .eq('workspace_owner_id', owner).not('last_interaction_at', 'is', null)
        .order('last_interaction_at', { ascending: false }).limit(40);
      const leads = (data ?? []) as { id: string; full_name: string | null; phone_number: string; profile_picture_url: string | null; last_interaction_at: string | null }[];
      const last: Record<string, LastMsg> = {};
      if (leads.length) {
        const { data: rows } = await (supabase.rpc as any)('leads_last_message', { _lead_ids: leads.map(l => l.id) });
        for (const r of (rows ?? []) as LastMsg[]) last[r.lead_id] = r;
      }
      // Only clients with a real conversation (an import alone sets a contact time without any message).
      return leads.filter(l => last[l.id]).slice(0, 6).map(l => ({ ...l, last: last[l.id] ?? null }));
    },
  });
  if (isLoading) return <Loading />;
  if (!data?.length) return <Empty text="עדיין אין שיחות" />;
  const open = openId ? data.find(l => l.id === openId) : null;
  if (open) return <DashboardChatHistory lead={open} onBack={() => setOpenId(null)} onFull={() => navigate(`/inbox?chat=${open.id}`)} />;
  return (
    <div className="divide-y divide-border/60">
      {data.map((lead) => {
        const name = lead.full_name?.trim() || formatPhoneDisplay(lead.phone_number);
        const m = lead.last;
        const inbound = m?.direction === 'inbound';
        const line = firstLine(m?.content) || (m ? 'תמונה או קובץ' : '');
        return (
          <button key={lead.id} type="button" onClick={() => setOpenId(lead.id)} className="flex w-full items-center gap-3 py-2.5 text-start">
            <Avatar className="h-10 w-10 shrink-0"><AvatarImage src={lead.profile_picture_url ?? undefined} alt="" /><AvatarFallback>{name.slice(0, 1)}</AvatarFallback></Avatar>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{name}</span>
                <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
                  {m && !inbound && <WhatsAppTicks status={tickStatus(m.status)} />}{ago(m?.created_at ?? lead.last_interaction_at)}
                </span>
              </span>
              {line
                ? <span className="block truncate text-xs" style={{ color: inbound ? CLIENT_BLUE : undefined }}>{line}</span>
                : <span className="block truncate text-xs text-muted-foreground" dir="ltr" style={{ textAlign: 'right' }}>{formatPhoneDisplay(lead.phone_number)}</span>}
            </span>
          </button>
        );
      })}
      <button type="button" onClick={() => navigate('/inbox')} className="flex w-full items-center justify-center gap-1 pt-2.5 text-sm font-semibold text-primary">לכל הצ׳אטים<ChevronLeft className="h-4 w-4" /></button>
    </div>
  );
}

/** One client's whole conversation, from the first message, inside the dashboard card. */
function DashboardChatHistory({ lead, onBack, onFull }: { lead: { id: string; full_name: string | null; phone_number: string; profile_picture_url: string | null }; onBack: () => void; onFull: () => void }) {
  const owner = useActiveWorkspaceOwnerId();
  const gate = useSuperAdminGate();
  const ownWorkspace = gate.enabled && owner === gate.uid;
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-chat-history', lead.id, ownWorkspace],
    staleTime: 15_000,
    queryFn: async () => {
      const { data } = await (supabase as any).from('messages').select('id, content, direction, created_at, metadata')
        .eq('lead_id', lead.id).order('created_at', { ascending: true }).limit(1000);
      const base = (data ?? []) as { id: string; content: string | null; direction: string | null; created_at: string; metadata: Record<string, any> | null }[];
      // Rita's own WhatsApp conversation with this person, for a Super Admin in their own workspace.
      const rita = ownWorkspace ? await fetchRitaLiveHistory([lead.phone_number], lead.id).catch(() => []) : [];
      return rita.length ? mergeRitaHistory(base, rita) : base;
    },
  });
  const name = lead.full_name?.trim() || formatPhoneDisplay(lead.phone_number);
  // Only the conversation scrolls to its newest message, never the page (scrollIntoView moved the page behind Rita's bar).
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [data?.length]);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Avatar className="h-8 w-8 shrink-0"><AvatarImage src={lead.profile_picture_url ?? undefined} alt="" /><AvatarFallback>{name.slice(0, 1)}</AvatarFallback></Avatar>
        <span className="min-w-0 flex-1 truncate text-sm font-bold">{name}</span>
        <button type="button" onClick={onBack} aria-label="חזרה לרשימת הצ'אטים" title="חזרה" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><ArrowLeft className="h-4 w-4" /></button>
      </div>
      <div ref={listRef} className="space-y-1.5 overflow-y-auto overscroll-contain rounded-xl bg-muted/30 p-2" style={{ maxHeight: 'max(14rem, calc(var(--dashboard-panel-h, 26rem) - 7.5rem))' }}>
        {isLoading ? <Loading /> : !data?.length ? <Empty text="עדיין אין הודעות" /> : data.map(msg => {
          const inbound = msg.direction === 'inbound';
          return <div key={msg.id} className={cn('flex', inbound ? 'justify-start' : 'justify-end')}>
            <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-[13px] leading-5" style={{ backgroundColor: inbound ? '#fff' : '#d9fdd3' }}>
              {(() => { const media = extractChatMedia(msg); const text = String(msg.content ?? '').trim(); return media ? <>{<MediaMessage media={media} />}{text && <div className="mt-1">{text}</div>}</> : (text || 'הודעה'); })()}
              <span dir="ltr" className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                {new Date(msg.created_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}
                {!inbound && <WhatsAppTicks status={tickStatus(msg.metadata?.status ?? msg.metadata?.delivery_status)} />}
              </span>
            </div>
          </div>;
        })}
      </div>
      <button type="button" onClick={onFull} className="h-10 w-full rounded-xl text-sm font-bold" style={{ backgroundColor: '#16a34a', color: '#fff' }}>מעבר לצ'אט המלא</button>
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

type SignatureDoc = { id: string; title: string | null; status: string; signer_name: string | null; approved_at: string | null; created_at: string; lead_id: string | null };
const SIGNATURE_STATUS: Record<string, string> = { draft: 'טיוטה', sent: 'ממתין לחתימה', awaiting_signature: 'ממתין לחתימה', viewed: 'נצפה, טרם נחתם', signed: 'נחתם, ממתין לאישור', expired: 'פג תוקף', cancelled: 'בוטל' };

/** Signatures: the same three counters as the signatures page, the latest documents, and one green button for a new document. */
export function DashboardSignaturesPanel() {
  const owner = useActiveWorkspaceOwnerId();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-signatures', owner],
    enabled: !!owner,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await (supabase.from('closing_documents') as any)
        .select('id,title,status,signer_name,approved_at,created_at,lead_id')
        .eq('workspace_owner_id', owner).order('created_at', { ascending: false }).limit(500);
      return (data ?? []) as SignatureDoc[];
    },
  });
  if (isLoading) return <Loading />;
  const docs = data ?? [];
  const counts = {
    pending: docs.filter(d => isPendingSignatureStatus(d.status)).length,
    signed: docs.filter(d => d.status === 'signed' && !d.approved_at).length,
    approved: docs.filter(d => !!d.approved_at).length,
  };
  const cubes = [
    { key: 'pending', label: 'בתהליך', Icon: Clock, color: 'hsl(var(--warning))' },
    { key: 'signed', label: 'לאישור', Icon: HandSignature, color: 'hsl(var(--signature))' },
    { key: 'approved', label: 'אושרו', Icon: CheckCircle2, color: 'hsl(var(--success))' },
  ] as const;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {cubes.map(({ key, label, Icon, color }) => (
          <button key={key} type="button" onClick={() => navigate(`/signatures?filter=${key}`)}
            className="flex flex-col items-center gap-0.5 rounded-xl border border-border/70 bg-background px-1 py-2 shadow-sm">
            <span className="flex items-center gap-1.5"><Icon className="h-5 w-5" style={{ color }} /><span className="text-base font-extrabold tabular-nums" style={{ color }}>{counts[key]}</span></span>
            <span className="text-xs font-bold">{label}</span>
          </button>
        ))}
      </div>
      {docs.length > 0 ? (
        <div className="divide-y divide-border/60">
          {docs.slice(0, 5).map((d) => {
            const status = d.approved_at ? 'אושר' : SIGNATURE_STATUS[d.status] ?? signatureStatusHebrew(d.status);
            return (
              <button key={d.id} type="button" onClick={() => navigate('/signatures')} className="flex w-full items-center gap-3 py-2.5 text-start">
                <HandSignature className="h-5 w-5 shrink-0" style={{ color: 'hsl(var(--signature))' }} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{d.title || 'מסמך'}{d.signer_name ? <span className="font-normal text-muted-foreground"> · {d.signer_name}</span> : null}</span>
                <span className="shrink-0 text-xs font-semibold" style={{ color: d.approved_at ? 'hsl(var(--success))' : d.status === 'signed' ? 'hsl(var(--signature))' : undefined }}>{status}</span>
                <span className="hidden shrink-0 whitespace-nowrap text-end text-xs text-muted-foreground sm:inline">{ago(d.created_at)}</span>
              </button>
            );
          })}
        </div>
      ) : <Empty text="עדיין לא נשלחו מסמכים לחתימה" />}
      <div className="flex justify-center">
        <button type="button" onClick={() => navigate('/signatures?new=1')}
          className="inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold text-white shadow-sm" style={{ background: 'hsl(var(--success))' }}>
          <Plus className="h-4 w-4" />מסמך חדש לחתימה
        </button>
      </div>
    </div>
  );
}
