import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Hand, Activity, CreditCard, Loader2, Mail, Megaphone, MessageCircle, Mic, Paperclip, UserPlus, Users, X, Zap, Phone, Play, FileText, ListChecks, Smartphone, Home } from 'lucide-react';
import { toast } from 'sonner';
import { useWorkspace } from '@/hooks/useWorkspace';
import { LeadRitaModeBadge } from '@/components/inbox/LeadRitaModeBadge';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import ritaAvatar from '@/assets/rita-avatar.jpg';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { WhatsAppTicks } from '@/components/inbox/WhatsAppTicks';
import { ChatDateDivider } from '@/components/inbox/ChatDateDivider';
import { MediaMessage, extractChatMedia } from '@/components/inbox/MediaMessage';
import { RitaChatAttachment, fileToBase64, isMediaPlaceholder, tickStatus, type RitaChatMedia } from '@/components/admin/RitaChatAttachment';
import { ChatComposerField, ChatComposerForm } from '@/components/chat/ChatComposer';
import { ChatAudioButton } from '@/components/chat/ChatAudioButton';
import { ChatMessageInput } from '@/components/chat/ChatMessageInput';
import { MessageModeAvatar, type MessageMode } from '@/components/chat/MessageModeAvatar';
import { formatChatTime, shouldShowChatDateDivider } from '@/lib/chatDateDividers';
import { setRitaChatHero } from '@/lib/ritaChatHero';
import { useNavigate, useLocation } from '@/lib/router-compat';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { stripStrayReplyPrefix } from '../../../../supabase/functions/_shared/ritaReplyClean';
import { tidyDetail, titleHe, useUserActivity, type ActivityRow } from './UserActivityDialog';

export type ConvSource = 'official' | 'personal' | 'site' | 'voice' | 'email';
export type ConvRow = {
  id: string; at: string; source: ConvSource; direction: 'in' | 'out'; sender: 'user' | 'rita' | 'admin';
  mode: MessageMode | null; content: string; media: RitaChatMedia | null; meta: Record<string, unknown> | null; delivery: string | null;
};

/** Where a message was sent from and where it arrived, in the fewest words. */
export const SOURCE_LABEL: Record<ConvSource, { short: string; full: string }> = {
  official: { short: 'הוואטסאפ של ריטה', full: 'הוואטסאפ של ריטה' },
  personal: { short: 'הוואטסאפ שלי', full: 'הוואטסאפ שלי' },
  site: { short: 'באפליקציה', full: 'צ׳אט עם ריטה בתוך האפליקציה והאתר' },
  voice: { short: 'קולי', full: 'שיחה קולית עם ריטה' },
  email: { short: 'מייל', full: 'מייל' },
};

export function SourceGlyph({ source, className = 'h-3 w-3' }: { source: ConvSource; className?: string }) {
  const label = SOURCE_LABEL[source].full;
  if (source === 'official') return <WhatsAppIcon official className={className} aria-label={label} />;
  if (source === 'personal') return <WhatsAppIcon className={cn(className, 'text-[#25D366]')} aria-label={label} />;
  if (source === 'voice') return <Mic className={cn(className, 'text-violet-600')} aria-label={label} />;
  if (source === 'email') return <Mail className={className} aria-label={label} />;
  return <Smartphone className={cn(className, 'text-primary')} aria-label={label} />;
}

/** Links inside a message, sent or received, open in a new browser tab. */
export function LinkedText({ text, onLink }: { text: string; /** Takes over a click on a link of ours (the Super Admin follows it inside the user's workspace). */ onLink?: (url: string) => void }) {
  const out: ReactNode[] = []; const re = /https?:\/\/[^\s)]+/g; let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    let shown = m[0]; try { shown = decodeURI(m[0]); } catch { /* keep as sent */ }
    out.push(<a key={m.index} href={m[0]} target="_blank" rel="noopener noreferrer" onClick={e => { e.stopPropagation(); if (onLink && /^https?:\/\/(www\.)?toraff\.co\.il\//i.test(e.currentTarget.href)) { e.preventDefault(); onLink(e.currentTarget.href); } }} className="break-all font-semibold text-blue-700 underline underline-offset-2">{shown}</a>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** Old stored replies opened with a bare status circle; never shown. */
export const shownText = (text: string) => stripStrayReplyPrefix(String(text ?? ''));

const norm = (text: string) => shownText(text).replace(/[*_`>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);

/** The same message saved by two sources (a transcript and a CRM row, a retry) shows once: the copy with a file wins. */
export function mergeConversation(rows: ConvRow[]): ConvRow[] {
  const rich = (r: ConvRow) => (r.media ? 2 : 0) + (r.meta && extractChatMedia({ metadata: r.meta }) ? 2 : 0) + (r.delivery ? 1 : 0);
  const sorted = [...rows].sort((a, b) => a.at.localeCompare(b.at));
  const out: ConvRow[] = [];
  for (const row of sorted) {
    const key = norm(row.content);
    const twin = key ? out.findIndex(o => o.direction === row.direction && norm(o.content) === key && Math.abs(Date.parse(o.at) - Date.parse(row.at)) < 180_000) : -1;
    if (twin < 0) { out.push(row); continue; }
    if (rich(row) > rich(out[twin]!)) out[twin] = { ...row, mode: row.mode ?? out[twin]!.mode };
  }
  return out;
}

export function useUserConversation(userId: string | null | undefined, live = false) {
  const gate = useSuperAdminGate();
  return useQuery({
    queryKey: ['super-admin-user-conversation', gate.uid, userId],
    enabled: gate.enabled && !!userId,
    staleTime: 15_000,
    refetchInterval: live ? 8000 : false,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('super_admin_user_conversation', { _user_id: userId, _limit: 800 });
      if (error) throw error;
      return mergeConversation((data ?? []) as ConvRow[]);
    },
  });
}

/** My own picture, for messages that went out in my name. */
function useMyFace() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['my-face', user?.id], enabled: !!user?.id, staleTime: 3600_000, queryFn: async () => {
    const { data } = await supabase.from('profiles').select('avatar_url,full_name').eq('id', user!.id).maybeSingle();
    return { avatar: data?.avatar_url ?? null, name: data?.full_name ?? 'אני' };
  } });
}

type Side = { name: string; avatar: string | null; /** The contact's photo opens their personal CRM card. */ onAvatar?: () => void; /** A link of ours opens in the contact's workspace. */ onLink?: (url: string) => void };

/** One bubble: the contact on the right, Rita and me on the left, each with a small square picture framed by the mode. */
export function ConversationBubble({ row, contact, me, compact = false, seen = false }: { row: ConvRow; contact: Side; me: Side; compact?: boolean; /** A reply came after it: read, when the channel reports no status. */ seen?: boolean }) {
  const inbound = row.direction === 'in';
  const who = inbound ? contact : row.sender === 'rita' ? { name: 'ריטה', avatar: ritaAvatar } : me;
  const size = compact ? 18 : 22;
  const title = inbound ? who.name : `${who.name}${row.mode ? `, ${row.mode === 'auto' ? 'אוטומטי' : row.mode === 'semi' ? 'חצי אוטומטי' : 'ידני'}` : ''}`;
  const avatar = <MessageModeAvatar src={who.avatar} mode={inbound ? null : row.mode} size={size} title={title} fallback={who.name} className="mt-0.5" />;
  const metaMedia = row.meta ? extractChatMedia({ metadata: row.meta }) : null;
  const text = shownText(row.content);
  const hideText = (row.media && isMediaPlaceholder(text, row.media)) || (metaMedia && /^\[[^\]]+\]$/.test(text.trim()));
  // The face sits at the top of the bubble, and a rounded tail at the bubble's top corner points to it (the page is always RTL:
  // the contact's bubbles open on the right, mine and Rita's on the left).
  return <div className={cn('flex items-start gap-2', inbound ? 'justify-start' : 'justify-end')}>
    {inbound && (contact.onAvatar ? <button type="button" onClick={contact.onAvatar} aria-label={`כרטיס הלקוח של ${contact.name}`} title="כרטיס הלקוח" className="shrink-0 self-start rounded">{avatar}</button> : avatar)}
    <article className={cn('relative min-w-0 rounded-lg px-2.5 py-1 leading-snug', compact ? 'max-w-[85%] text-[13px]' : 'max-w-[78%] text-base', inbound ? 'rounded-tr-none border border-slate-300 bg-whatsapp-bubble-in' : 'rounded-tl-none bg-whatsapp-bubble-out')}>
      <BubbleTail side={inbound ? 'right' : 'left'} bordered={inbound} />
      {row.media && <RitaChatAttachment messageId={row.id.replace(/^r:/, '')} media={row.media} />}
      {metaMedia && <MediaMessage media={metaMedia} />}
      {!hideText && <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]"><LinkedText text={text} onLink={contact.onLink} /></p>}
      {/* Same in every chat: the time with the status right of it, and the channel mark at the bubble's bottom right corner. */}
      <div dir="ltr" className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-muted-foreground" title={SOURCE_LABEL[row.source].full}>
        <span className="inline-flex items-center gap-1"><span className="tabular-nums">{formatChatTime(row.at)}</span>{!inbound && <WhatsAppTicks status={row.delivery ? tickStatus(row.delivery) : seen ? 'read' : 'sent'} />}</span>
        <SourceGlyph source={row.source} className="h-3.5 w-3.5" />
      </div>
    </article>
    {!inbound && avatar}
  </div>;
}

/** A small rounded tail at the bubble's top corner, in the bubble's own color (with the incoming bubble's thin border). */
function BubbleTail({ side, bordered }: { side: 'left' | 'right'; bordered: boolean }) {
  const right = side === 'right';
  return <svg aria-hidden viewBox="0 0 9 11" className={cn('pointer-events-none absolute h-[11px] w-[9px]', bordered ? '-top-px' : 'top-0', right ? '-right-[8px]' : '-left-[7px]')}>
    <path d={right ? 'M0 0 H7 Q9 0 7.8 1.8 L0 11 Z' : 'M9 0 H2 Q0 0 1.2 1.8 L9 11 Z'} className={bordered ? 'fill-whatsapp-bubble-in' : 'fill-whatsapp-bubble-out'} />
    {bordered && <path d={right ? 'M0 0.5 H7 Q8.6 0.5 7.6 1.9 L1.1 10' : 'M9 0.5 H2 Q0.4 0.5 1.4 1.9 L7.9 10'} className="fill-none stroke-slate-300" strokeWidth={1} strokeLinecap="round" />}
  </svg>;
}

/** The whole conversation, oldest first, with day dividers. */
export function ConversationList({ rows, contact, me, compact = false, calls = [] }: { rows: ConvRow[]; contact: Side; me: Side; compact?: boolean; /** Rita's phone calls with this person, shown in time order among the messages. */ calls?: CallRow[] }) {
  type Item = { at: string; row?: ConvRow; call?: CallRow; i?: number };
  const items: Item[] = [...rows.map((row, i) => ({ at: row.at, row, i })), ...calls.map(call => ({ at: call.created_at, call }))].sort((x, y) => x.at.localeCompare(y.at));
  return <>{items.map((item, k) => <div key={item.row?.id ?? `call-${item.call!.id}`}>
    {shouldShowChatDateDivider(item.at, k > 0 ? items[k - 1]?.at : null) && <ChatDateDivider date={item.at} />}
    {item.call ? <CallCard call={item.call} /> : <ConversationBubble row={item.row!} contact={contact} me={me} compact={compact} seen={item.row!.direction !== 'in' && rows.slice(item.i! + 1).some(r => r.direction === 'in' && r.source === item.row!.source)} />}
  </div>)}</>;
}

export type CallRow = { id: string; created_at: string; direction: string | null; status: string | null; duration_seconds: number | null; transcript_text: string | null; summary: string | null; needs_callback: boolean | null; callback_reason: string | null };

/** Rita's phone calls with one user, newest 50. */
export function useUserCalls(userId: string | null | undefined) {
  const gate = useSuperAdminGate();
  return useQuery({ queryKey: ['user-rita-calls', userId], enabled: gate.enabled && !!userId, staleTime: 30_000, queryFn: async () => {
    const { data, error } = await supabase.from('call_records').select('id,created_at,direction,status,duration_seconds,transcript_text,summary,needs_callback,callback_reason').eq('user_id', userId!).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return (data ?? []) as CallRow[];
  } });
}

/** One phone call inside the chat: what it was, play the recording, the full transcript, and the summary with what to do next. */
function CallCard({ call }: { call: CallRow }) {
  const [panel, setPanel] = useState<'transcript' | 'summary' | null>(null);
  const [audio, setAudio] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState(false);
  const secs = call.duration_seconds ?? 0;
  const length = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const failed = call.status === 'failed' || secs === 0;
  const play = async () => {
    if (audio || loading) return;
    setLoading(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/rita-call-audio`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.session?.access_token ?? ''}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '' }, body: JSON.stringify({ call_id: call.id }) });
      if (!res.ok) { setMissing(true); return; }
      if ((res.headers.get('content-type') ?? '').includes('application/json')) { const body = await res.json(); if (body.url) setAudio(body.url); else setMissing(true); return; }
      setAudio(URL.createObjectURL(await res.blob()));
    } catch { setMissing(true); } finally { setLoading(false); }
  };
  const btn = (active: boolean) => cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors', active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted');
  return <div className="mx-auto my-2 w-full max-w-[92%] rounded-xl border border-border bg-card p-3 text-right shadow-sm">
    <div className="flex items-center gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ef4444]/10 text-[#ef4444]"><Phone className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{call.direction === 'inbound' ? 'שיחת טלפון נכנסת לריטה' : 'ריטה התקשרה בטלפון'}</p>
        <p className="text-xs text-muted-foreground">{failed ? 'השיחה לא התקיימה' : `משך ${length}`} · {formatChatTime(call.created_at)}</p>
      </div>
    </div>
    {!failed && <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className={btn(!!audio)} onClick={() => void play()} disabled={loading || missing}>{loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}{missing ? 'אין הקלטה שמורה' : 'השמעה'}</button>
      {call.transcript_text && <button type="button" className={btn(panel === 'transcript')} onClick={() => setPanel(panel === 'transcript' ? null : 'transcript')}><FileText className="h-3.5 w-3.5" />תמליל</button>}
      {(call.summary || call.callback_reason) && <button type="button" className={btn(panel === 'summary')} onClick={() => setPanel(panel === 'summary' ? null : 'summary')}><ListChecks className="h-3.5 w-3.5" />תקציר</button>}
    </div>}
    {audio && <audio src={audio} controls autoPlay className="mt-2 w-full" />}
    {panel === 'transcript' && <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-2 text-sm leading-relaxed">{call.transcript_text}</p>}
    {panel === 'summary' && <div className="mt-2 space-y-2 rounded-lg bg-muted/50 p-2 text-sm leading-relaxed">
      {call.summary && <p className="whitespace-pre-wrap">{call.summary}</p>}
      {(call.needs_callback || call.callback_reason) && <p className="font-semibold text-[#b45309]">להמשך: {call.callback_reason || 'לחזור אליו בטלפון'}</p>}
    </div>}
  </div>;
}

/**
 * The full conversation screen with one user (official and personal WhatsApp, Rita's chats), opened from the users page.
 * A reply goes out through Rita's chat with that user: the official WhatsApp when there is one, otherwise the app chat.
 */
export function UserConversationScreen({ userId }: { userId: string }) {
  const gate = useSuperAdminGate();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const conv = useUserConversation(userId, true);
  const calls = useUserCalls(userId);
  const mine = useMyFace();
  const person = useQuery({ queryKey: ['conv-person', userId], enabled: gate.enabled, staleTime: 60_000, queryFn: async () => {
    const [{ data: p }, { data: sessions }] = await Promise.all([
      supabase.from('profiles').select('full_name,avatar_url').eq('id', userId).maybeSingle(),
      supabase.from('rita_live_sessions').select('id,channel,last_message_at,mode').eq('user_id', userId).order('last_message_at', { ascending: false }).limit(20),
    ]);
    const list = (sessions ?? []) as { id: string; channel: string; mode?: string }[];
    return { ids: list.map(x => x.id), human: list.some(x => x.mode === 'human'), name: p?.full_name?.trim() || 'משתמש', avatar: p?.avatar_url ?? null, session: (list.find(s => s.channel === 'whatsapp') ?? list[0])?.id ?? null, official: list.some(s => s.channel === 'whatsapp') };
  } });
  const name = person.data?.name ?? '';
  const avatar = person.data?.avatar ?? null;
  const back = useRef<() => void>(() => {});
  // The name or photo in the hero opens the user's personal CRM; its back arrow returns to this exact conversation and tab.
  const openCrm = useRef<() => void>(() => {});
  const { user: me0 } = useAuth();
  const { activeWorkspaceId, setActiveWorkspace } = useWorkspace();
  // The user's card lives in my own workspace: while I am inside another one, it can be neither read nor created.
  const inOwnWorkspace = !!me0?.id && activeWorkspaceId === me0.id;
  // The person's card in my own CRM (same last 9 phone digits); created on first need, never another account's page.
  const myLead = useQuery({ queryKey: ['conv-my-lead', me0?.id, userId, inOwnWorkspace], enabled: !!me0?.id && gate.enabled && inOwnWorkspace, staleTime: 60_000, queryFn: async () => {
    const { data: profile } = await supabase.from('profiles').select('phone,full_name').eq('id', userId).maybeSingle();
    // Imported brokers often have no profile phone: their WhatsApp number (or the one Rita talks with) is used instead.
    let phone = String(profile?.phone ?? '').trim();
    if (phone.replace(/\D/g, '').length < 9) {
      const [{ data: wa }, { data: sess }] = await Promise.all([
        (supabase as any).from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', userId).maybeSingle(),
        (supabase as any).from('rita_live_sessions').select('phone').eq('user_id', userId).not('phone', 'is', null).order('last_message_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      phone = String(wa?.whatsapp_phone ?? sess?.phone ?? '').trim();
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('972')) phone = `0${digits.slice(3)}`;
    const owner = { phone: phone || null, full_name: profile?.full_name ?? null };
    const tail = String(owner.phone ?? '').replace(/\D/g, '').slice(-9);
    if (tail.length < 9) return { id: null as string | null, photo: null as string | null, phone: null as string | null, name: owner?.full_name ?? null };
    const { data } = await supabase.from('leads').select('id,phone_number,rita_mode,ai_autopilot,profile_picture_url').eq('workspace_owner_id', me0!.id).ilike('phone_number', `%${tail.slice(-4)}`).order('created_at', { ascending: true }).limit(50);
    const lead = ((data ?? []) as { id: string; phone_number: string | null; rita_mode: string | null; ai_autopilot: boolean | null; profile_picture_url: string | null }[]).find(l => String(l.phone_number ?? '').replace(/\D/g, '').slice(-9) === tail);
    return { id: lead?.id ?? null, photo: lead?.profile_picture_url ?? null, mode: lead?.rita_mode ?? null, autopilot: lead?.ai_autopilot ?? null, phone: owner?.phone ?? null, name: owner?.full_name ?? null };
  } });
  const ensureMyLead = async () => {
    if (myLead.data?.id) return myLead.data.id;
    if (!me0?.id || !myLead.data?.phone) throw new Error('לא נמצא טלפון למשתמש');
    const { data, error } = await supabase.from('leads').insert({ full_name: myLead.data.name ?? 'משתמש', phone_number: myLead.data.phone, workspace_owner_id: me0.id, assigned_to: me0.id, status: 'new', lead_stage: 'new', ...(avatar ? { profile_picture_url: avatar } : {}) } as never).select('id').single();
    if (error) throw error;
    void qc.invalidateQueries({ queryKey: ['conv-my-lead', me0.id, userId] });
    return (data as { id: string }).id;
  };
  openCrm.current = async () => {
    try {
      if (me0?.id && !inOwnWorkspace) {
        // Back to my own workspace first; the card opens once its client is readable there.
        await setActiveWorkspace(me0.id);
        pendingCrm.current = true;
        return;
      }
      const id = await ensureMyLead();
      // The card shows the same photo as the chat.
      if (avatar && !myLead.data?.photo) await supabase.from('leads').update({ profile_picture_url: avatar } as never).eq('id', id);
      navigate(`/lead-crm/${id}`, { state: { crmReturnTo: window.location.pathname + window.location.search, ...(location.state && typeof location.state === 'object' ? { crmReturnState: location.state } : {}) } });
    } catch (e) { const m = e instanceof Error ? e.message : (e as { message?: string } | null)?.message; console.error('[user-conversation] open card failed', e); toast.error(m ? `פתיחת כרטיס הלקוח נכשלה: ${m}` : 'פתיחת כרטיס הלקוח נכשלה'); }
  };
  const pendingCrm = useRef(false);
  useEffect(() => { if (pendingCrm.current && inOwnWorkspace && myLead.isSuccess) { pendingCrm.current = false; void openCrm.current(); } }, [inOwnWorkspace, myLead.isSuccess]);
  // The one back arrow in the hero: to the exact users card it came from, at the same scroll.
  // Back exactly to where the chat was opened from; with no page before it, the hero shows no arrow at all.
  const backState = location.state as { returnTo?: string; returnScroll?: number; __TSR_index?: number } | null;
  const canGoBack = !!backState?.returnTo || (typeof backState?.__TSR_index === 'number' && backState.__TSR_index > 0);
  // With no page before it (a link opened straight), back leads to the list of Rita's chats and calls.
  back.current = () => { if (backState?.returnTo) navigate(backState.returnTo, { state: { restoreScroll: backState.returnScroll ?? 0 } }); else if (canGoBack) navigate(-1); else navigate('/super-admin?section=rita-chats'); };
  useEffect(() => {
    setRitaChatHero({ name, avatarUrl: avatar, onAvatar: () => openCrm.current(), onBack: () => back.current(), backLabel: canGoBack ? 'חזרה למסך הקודם' : "חזרה לצ'אטים ושיחות עם ריטה",
      extra: myLead.data ? <LeadRitaModeBadge key={myLead.data.id ?? 'new'} leadId={myLead.data.id} leadName={name} leadMode={myLead.data.mode ?? null} leadAutopilot={myLead.data.autopilot ?? null} iconSize={32} ensureLead={ensureMyLead} /> : null });
    return () => setRitaChatHero(null);
  }, [name, avatar, myLead.data, canGoBack]);
  const boxRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // Which conversation to show: Rita's own channels (official WhatsApp, the app chat, voice), my personal WhatsApp, or everything.
  const [view, setView] = useState<'rita' | 'personal' | 'all' | null>(null);
  const counts = useMemo(() => { const rows = conv.data ?? []; const personal = rows.filter(r => r.source === 'personal').length; return { all: rows.length, personal, rita: rows.length - personal }; }, [conv.data]);
  const shownView = view ?? (counts.rita > 0 ? 'rita' : 'all');
  // Taking over pauses Rita on every line of this person at once, and handing back resumes all of them.
  const takeover = useMutation({
    mutationFn: async (m: 'ai' | 'human') => {
      for (const id of person.data?.ids ?? []) {
        const { data, error } = await supabase.functions.invoke('rita-live', { body: { session_id: id, action: 'set_mode', mode: m } });
        if (error || data?.error) throw new Error(typeof data?.message === 'string' ? data.message : 'הפעולה נכשלה');
      }
    },
    onSuccess: (_, m) => { toast.success(m === 'human' ? 'השתלטת על השיחה. ריטה לא תענה עד שתחזיר לה.' : 'השיחה הוחזרה לריטה'); void qc.invalidateQueries({ queryKey: ['conv-person', userId] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const human = !!person.data?.human;
  // Rita answers, in one WhatsApp message, everything the user asked since her last reply.
  const answer = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('rita-live', { body: { action: 'answer_pending', user_id: userId, preview: true } });
      if (error || data?.error) throw new Error(typeof data?.message === 'string' ? data.message : 'הכנת ההמשך נכשלה');
      return data as { answer: string };
    },
    // Rita's suggested reply waits in the message box: edit it and send from there.
    onSuccess: d => { setText(d.answer); setFailed(null); window.setTimeout(() => { const el = document.querySelector<HTMLTextAreaElement>('[aria-label="תוכן ההודעה"]'); el?.focus(); el?.setSelectionRange(0, 0); el?.scrollTo({ top: 0 }); }, 50); },
    onError: (e: Error) => toast.error(e.message),
  });
  const rows = useMemo(() => (conv.data ?? []).filter(r => shownView === 'all' || (shownView === 'personal' ? r.source === 'personal' : r.source !== 'personal')), [conv.data, shownView]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [rows.length, shownView]);
  const [frameH, setFrameH] = useState(0);
  useEffect(() => {
    const fit = () => { const el = boxRef.current?.parentElement; if (el) setFrameH(Math.max(420, Math.round(window.innerHeight - el.getBoundingClientRect().top - 2))); };
    fit(); const t = window.setTimeout(fit, 300); window.addEventListener('resize', fit);
    return () => { window.clearTimeout(t); window.removeEventListener('resize', fit); };
  }, []);
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const session = person.data?.session ?? null;
  const reply = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('rita-live', { body: { action: 'admin_reply', session_id: session, content: text.trim(), ...(attachment ? { file: { base64: await fileToBase64(attachment), name: attachment.name, mime: attachment.type || 'application/octet-stream' } } : {}) } });
      if (error || data?.error) throw new Error(typeof data?.message === 'string' ? data.message : 'השליחה נכשלה');
    },
    onSuccess: () => { setText(''); setAttachment(null); setFailed(null); void qc.invalidateQueries({ queryKey: ['super-admin-user-conversation', gate.uid, userId] }); },
    onError: (e: Error) => setFailed(e.message),
  });
  const canSend = !!session && (!!text.trim() || !!attachment) && !reply.isPending;
  // A link of ours, clicked by the Super Admin: the user's own workspace, where the user landed when they opened it.
  const followLink = async (url: string) => { try { await setActiveWorkspace(userId); } catch { /* opens in the current workspace */ } window.open(url, '_blank', 'noopener'); };
  const contact = { name, avatar, onAvatar: () => openCrm.current(), onLink: (url: string) => void followLink(url) };
  const me = { name: mine.data?.name ?? 'אני', avatar: mine.data?.avatar ?? null };
  return <div dir="rtl" style={frameH ? { height: frameH } : undefined} className="flex h-[calc(100dvh-10.5rem)] min-h-[420px] min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card text-right">
    {human && <div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-1.5 text-sm">
      <button type="button" disabled={takeover.isPending} onClick={() => takeover.mutate('ai')} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 font-semibold hover:bg-muted disabled:opacity-50">
        <Hand className="h-4 w-4" />החזרה לריטה
      </button>
    </div>}
    {(counts.all > 0 || person.data?.official) && <div role="tablist" aria-label="איזו שיחה להציג" className="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1.5">
      {([['rita', 'ריטה'], ['personal', 'הוואטסאפ שלי'], ['all', 'הכול']] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={shownView === k} onClick={() => setView(k)}
        className={cn('flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors', shownView === k ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground')}>
        {k === 'rita' ? <img src={ritaAvatar} alt="" className="h-4 w-4 rounded-full object-cover" /> : k === 'personal' ? (mine.data?.avatar ? <img src={mine.data.avatar} alt="" className="h-4 w-4 rounded-full object-cover" /> : <WhatsAppIcon className="h-3.5 w-3.5" />) : null}
        {/* My line shows as me: my photo and full name instead of the logo and the generic label. */}
        <span className="whitespace-nowrap">{k === 'personal' && mine.data?.name && mine.data.name !== 'אני' ? mine.data.name : label}</span>
        {counts[k] > 0 && <span className="tabular-nums">{counts[k]}</span>}</button>)}
      {person.data?.official && <button type="button" disabled={answer.isPending} onClick={() => answer.mutate()} title="ריטה מכינה המשך שעונה על כל מה שנשאר פתוח, לעריכה ושליחה" className="ms-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-success px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {answer.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WhatsAppIcon className="h-3.5 w-3.5" />}המשך
      </button>}
    </div>}
    <div ref={boxRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-muted/30 p-3">
      {conv.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : conv.isError ? <p role="alert" className="text-sm text-destructive">טעינת השיחה נכשלה</p>
        : !rows.length && !calls.data?.length ? <p className="py-6 text-center text-sm text-muted-foreground">עדיין אין הודעות</p>
        : <ConversationList rows={rows} contact={contact} me={me} calls={shownView === 'personal' ? [] : calls.data ?? []} />}
      <div ref={endRef} />
    </div>
    {failed && <p role="alert" className="shrink-0 px-3 py-1 text-xs text-destructive">{failed}</p>}
    {session && <ChatComposerForm onSubmit={() => { if (canSend) reply.mutate(); }}>
      <input ref={fileRef} type="file" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) setAttachment(f); e.target.value = ''; }} />
      <ChatComposerField>
        <ChatMessageInput aria-label="תוכן ההודעה" placeholder={attachment ? `מצורף: ${attachment.name}` : person.data?.official ? 'הודעה מהוואטסאפ של ריטה' : 'הודעה בצ׳אט עם ריטה'} value={text} onChange={e => setText(e.target.value)} onText={t => setText(c => c ? `${c} ${t}` : t)} />
        {attachment && <button type="button" aria-label="הסרת הקובץ המצורף" title="הסרת הקובץ המצורף" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => setAttachment(null)}><X className="h-5 w-5" /></button>}
        <button type="button" aria-label="צירוף קובץ" title="צירוף קובץ" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => fileRef.current?.click()}><Paperclip className="h-6 w-6 text-[#54656f]/55" /></button>
      </ChatComposerField>
      <ChatAudioButton hasContent={!!text.trim() || !!attachment} pending={reply.isPending} onRecorded={setAttachment} onSend={() => { if (canSend) reply.mutate(); }} className="h-11 w-11 bg-[#00a884] text-white hover:bg-[#008f6f] [&_svg]:!size-5" />
    </ChatComposerForm>}
  </div>;
}

/** A reminder I sent from the users page ("<line>:\n<text>"), as a message in the timeline. */
export type SentNote = { content: string; created_at: string };
export function noteToRow(n: SentNote, i: number): ConvRow | null {
  const [via, ...rest] = n.content.split('\n');
  const text = rest.join('\n').trim();
  if (!via || !text || !/וואטסאפ/.test(via)) return null;
  return { id: `n:${i}:${n.created_at}`, at: n.created_at, source: /הרשמי|של ריטה/.test(via) ? 'official' : 'personal', direction: 'out', sender: /ריטה/.test(via) ? 'rita' : 'admin', mode: 'semi', content: text, media: null, meta: null, delivery: null };
}

const KIND_ICON: Record<string, typeof Activity> = { signup: UserPlus, listing: Home, lead: Users, campaign: Megaphone, credit: CreditCard, action: Zap };
const FILTERS: [string, string, (k: string) => boolean][] = [
  ['all', 'הכל', () => true],
  ['msg', 'הודעות', k => k === 'msg'],
  ['work', 'נכסים ולקוחות', k => k === 'listing' || k === 'lead'],
  ['campaign', 'קמפיינים', k => k === 'campaign'],
  ['credit', 'ארנק', k => k === 'credit'],
  ['action', 'פעולות', k => k === 'action' || k === 'signup'],
];
type Item = { at: string; kind: string; row?: ConvRow; act?: ActivityRow };

/**
 * One timeline in the user's card: every message (where it went out from and where it arrived, with the mode frame)
 * and every other activity, oldest first and scrolled to the newest.
 */
export function UserTimeline({ userId, contact, notes, className, children }: { userId: string; contact: Side; notes?: SentNote[]; className?: string; children?: ReactNode }) {
  const conv = useUserConversation(userId);
  const feed = useUserActivity(userId);
  const mine = useMyFace();
  const [filter, setFilter] = useState('all');
  const boxRef = useRef<HTMLOListElement>(null);
  const items = useMemo(() => {
    const rows = mergeConversation([...(conv.data ?? []), ...(notes ?? []).map(noteToRow).filter((r): r is ConvRow => !!r)]);
    // Rita chat rows already come with the conversation; the feed adds everything else.
    const acts = (feed.data ?? []).filter(a => a.kind !== 'rita_user' && a.kind !== 'rita_reply');
    return [...rows.map(row => ({ at: row.at, kind: 'msg', row })), ...acts.map(act => ({ at: act.at, kind: act.kind, act }))].sort((a, b) => a.at.localeCompare(b.at)) as Item[];
  }, [conv.data, feed.data, notes]);
  const test = FILTERS.find(([k]) => k === filter)?.[2] ?? (() => true);
  const shown = items.filter(i => test(i.kind));
  useEffect(() => { const el = boxRef.current; if (el) el.scrollTop = el.scrollHeight; }, [shown.length, filter]);
  const me = { name: mine.data?.name ?? 'אני', avatar: mine.data?.avatar ?? null };
  if (conv.isLoading || feed.isLoading) return <p role="status" className="py-6 text-center text-sm text-muted-foreground">טוען…</p>;
  return <div className={cn('flex min-h-0 flex-col gap-2', className)}>
    {children}
    <div role="tablist" aria-label="סוג פעילות" className="flex flex-wrap gap-1">
      {FILTERS.map(([key, label, t]) => <button key={key} role="tab" type="button" aria-selected={filter === key} onClick={() => setFilter(key)}
        className={cn('h-7 rounded-md border px-2 text-xs', filter === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background')}>{label} ({items.filter(i => t(i.kind)).length})</button>)}
    </div>
    {(conv.isError || feed.isError) && <p role="alert" className="text-xs text-destructive">חלק מההיסטוריה לא נטען</p>}
    {!shown.length ? <p className="py-6 text-center text-sm text-muted-foreground">אין פעילות להצגה</p>
      : <ol ref={boxRef} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-auto rounded-lg bg-muted/30 p-2">
        {shown.map((item, i) => <li key={`${item.at}:${i}`}>
          {shouldShowChatDateDivider(item.at, i > 0 ? shown[i - 1]?.at : null) && <ChatDateDivider date={item.at} />}
          {item.row ? <ConversationBubble row={item.row} contact={contact} me={me} compact />
            : (() => { const a = item.act!; const Icon = KIND_ICON[a.kind] ?? Activity; return <div className="flex justify-center">
              <span className="inline-flex max-w-[92%] items-start gap-1 rounded-full bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground">
                <Icon className="mt-0.5 h-3 w-3 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 break-words"><b className="font-semibold text-foreground/80">{titleHe(a.title)}</b>{a.detail ? ` ${tidyDetail(a.kind, a.detail).slice(0, 140)}` : ''} · {formatChatTime(a.at)}</span>
              </span></div>; })()}
        </li>)}
      </ol>}
  </div>;
}
