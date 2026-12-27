import { useUsersPulse } from '@/components/admin/users/useUsersPulse';
import { userStatusKey, USER_STATUS_FRAME, USER_STATUS_LABEL, type UserStatusKey } from '@/lib/userStatus';
import { outreachEventLabel } from '@/lib/outreachEventLabels';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, ChevronLeft, Loader2, UserRound, Hand, Mail, Flag, RefreshCw, Paperclip, X, Search, Phone, ArrowUpDown } from 'lucide-react';
import { resumeBrokerOutreach } from '@/lib/brokerOutreach.functions';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useNavigate, useSearchParams } from '@/lib/router-compat';
import { ChatComposerField, ChatComposerForm } from '@/components/chat/ChatComposer';
import { ChatAudioButton } from '@/components/chat/ChatAudioButton';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { WhatsAppTicks } from '@/components/inbox/WhatsAppTicks';
import { RitaChatAttachment, fileToBase64, isMediaPlaceholder, tickStatus, type RitaChatMedia } from '@/components/admin/RitaChatAttachment';
import { ChatMessageInput } from '@/components/chat/ChatMessageInput';
import { setRitaChatHero } from '@/lib/ritaChatHero';
import { Badge } from '@/components/ui/badge';
import { RitaAvatar } from '@/components/RitaAvatar';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { ChatDateDivider, ChatFloatingDay } from '@/components/inbox/ChatDateDivider';
import { formatChatTime, shouldShowChatDateDivider } from '@/lib/chatDateDividers';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { useHealedAvatar } from '@/hooks/useHealedAvatar';
import { UserConversationScreen, shownText } from '@/components/admin/users/UserConversation';

type Session = { id: string; user_id: string | null; visitor_token_hash?: string | null; mode: 'ai' | 'human'; last_message: string | null; last_role: string | null; last_message_at: string; channel?: string | null };
type Journey = { broker_id: string; stage: string | null; voice_status: string | null; call_status: string | null; opted_out_at: string | null; first_otp_login_at: string | null; last_error?: string | null; updated_at?: string };
type Profile = { id: string; full_name: string | null; avatar_url: string | null; gender?: string | null; phone?: string | null };
type Msg = { id: string; role: 'user' | 'assistant' | 'admin' | 'event'; content: string; created_at: string; channel?: string | null; error?: boolean; eventKind?: string; delivery_status?: string | null; media?: RitaChatMedia | null };

export function mergeRitaTranscript(current: Msg[], incoming: Msg[]) {
  return [...new Map([...current, ...incoming].map(message => [message.id, message])).values()]
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

const EVENT_LABEL: Record<string, string> = {
  conversation_followup_sent: 'ריטה המשיכה את השיחה ביוזמתה',
  decline_farewell_sent: 'נשלחה הודעת פרידה אחרי סירוב',
  login_welcome_sent: 'ריטה בירכה אחרי הכניסה הראשונה',
  otp_reminder_sent: 'נשלחה תזכורת עדינה על קוד שלא נוצל',
  removal_confirmed: 'נשלח אישור הסרה מהרשימה',
  initial_reply_accepted: 'הגיב להזמנה',
  positive_reply: 'הגיב בחיוב',
  login_link_requested: 'התקבלה הסכמה לקישור הכניסה',
  permission_question_sent: 'נשלחה שאלת הרשאה לקישור הכניסה',
  permission_question_failed: 'שליחת שאלת ההרשאה נכשלה',
  login_link_preparation_sent: 'הודעת ההכנה לאזור האישי נשלחה',
  login_link_preparation_failed: 'שליחת הודעת ההכנה נכשלה',
  voice_accepted: 'ההודעה הקולית נשלחה',
  voice_sent: 'הודעה קולית נשלחה',
  voice_retryable: 'יצירת או שליחת ההודעה הקולית נכשלה',
  voice_needs_review: 'שליחת ההודעה הקולית דורשת בדיקה',
  login_link_accepted: 'קישור הכניסה נשלח',
  login_link_failed: 'שליחת קישור הכניסה נכשלה',
  reply_handoff_failed: 'טיפול בתשובה נכשל',
  call_started: 'שיחת הדגמה התחילה',
  call_completed: 'שיחת הדגמה הסתיימה',
  opted_out: 'הסיר את עצמו',
  first_login: 'נכנס לחשבון',
  auto_reply_detected: 'התקבל מענה אוטומטי',
  auto_reply_nudge_sent: 'נשלחה פנייה אישית אחרי המענה האוטומטי',
};
const ERROR_EVENTS = new Set(['permission_question_failed', 'login_link_preparation_failed', 'voice_retryable', 'voice_needs_review', 'login_link_failed', 'reply_handoff_failed']);
const readableEventReason = (reason: string) => reason
  .split(/<!doctype\s+html|<html[\s>]/i)[0]!
  .replace(/^Error:\s*/i, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 300);

type Card = Session & { sessionIds: string[] };

/** Turns markdown links and bare URLs/paths into active links; site paths stay same-origin. */
function Linkified({ text }: { text: string }) {
  const out: ReactNode[] = []; const re = /\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s)]+)/g; let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const raw = m[2] ?? m[3] ?? ''; const ext = /^https?:\/\//.test(raw); const href = ext ? raw : `/${raw.replace(/^\/+/, '')}`;
    if (ext || /^\/[\w\-/?=&.#%]*$/.test(href)) out.push(<a key={m.index} href={href} target="_blank" rel="noopener noreferrer" className="break-all font-semibold underline underline-offset-2">{m[1] ?? raw}</a>);
    else out.push(m[0]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** Short Hebrew progress label for an invited broker's onboarding journey. */
export function invitationStatus(j?: Journey, gender?: string | null): string | null {
  if (!j) return null;
  const f = gender === 'female';
  if (j.opted_out_at) return f ? 'הסירה את עצמה' : 'הסיר את עצמו';
  if (j.first_otp_login_at) return f ? 'נכנסה לחשבון' : 'נכנס לחשבון';
  if (['completed', 'done', 'ended'].includes(j.call_status ?? '')) return 'שיחה הסתיימה';
  if (['dialing', 'in_progress', 'queued', 'ready_to_schedule', 'scheduled'].includes(j.call_status ?? '')) return 'שיחת הדגמה';
  if (['sent', 'delivered', 'read', 'accepted'].includes(j.voice_status ?? '')) return 'הודעה קולית נשלחה';
  if (j.stage === 'interested' || j.stage === 'positive_reply') return f ? 'הגיבה בחיוב' : 'הגיב בחיוב';
  if (j.stage === 'outreach_accepted') return 'הזמנה נשלחה';
  return j.stage ? 'בתהליך הצטרפות' : null;
}

const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function useSessions() {
  const gate = useSuperAdminGate();
  const sessionsQuery = useQuery({
    queryKey: ['rita-live-sessions', gate.uid],
    enabled: gate.enabled,
    staleTime: 5000,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('rita_live_sessions').select('id,user_id,visitor_token_hash,mode,last_message,last_role,last_message_at,channel').order('last_message_at', { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as Session[];
    },
  });
  const sessions = sessionsQuery.data ?? [];
  const ids = [...new Set(sessions.map(s => s.user_id).filter(Boolean))].sort() as string[];
  const waIds = [...new Set(sessions.filter(s => s.channel === 'whatsapp' && s.user_id).map(s => s.user_id!))].sort();
  const metadata = useQuery({
    queryKey: ['rita-live-session-meta', gate.uid, ids, waIds],
    enabled: gate.enabled && ids.length > 0,
    staleTime: 30000,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const [{ data: profiles, error: profileError }, { data: journeys, error: journeyError }] = await Promise.all([
        supabase.from('profiles').select('id,full_name,avatar_url,gender,phone').in('id', ids),
        waIds.length ? supabase.from('broker_outreach_journeys').select('broker_id,stage,voice_status,call_status,opted_out_at,first_otp_login_at,last_error,updated_at').in('broker_id', waIds) : Promise.resolve({ data: [], error: null }),
      ]);
      if (profileError || journeyError) throw profileError ?? journeyError;
      return { profiles: new Map(((profiles ?? []) as Profile[]).map(p => [p.id, p])), journeys: new Map(((journeys ?? []) as Journey[]).map(j => [j.broker_id, j])) };
    },
  });
  // The session cards render immediately; names and invitation states arrive independently.
  const groups = new Map<string, Session[]>();
  for (const s of sessions) { // One card per person: every line and Rita's in-app chat of a registered user share it.
    const k = s.user_id ? `u:${s.user_id}` : s.channel === 'whatsapp' ? `w:${s.id}` : s.visitor_token_hash ? `v:${s.visitor_token_hash}` : `s:${s.id}`; groups.set(k, [...(groups.get(k) ?? []), s]); }
  return { ...sessionsQuery, data: sessionsQuery.data ? {
    sessions: [...groups.values()].map(g => ({ ...g[0]!, sessionIds: g.map(x => x.id) })),
    profiles: metadata.data?.profiles ?? new Map<string, Profile>(), journeys: metadata.data?.journeys ?? new Map<string, Journey>(),
  } : undefined };
}

function Identity({ profile, guest, size = 'h-11 w-11' }: { profile?: Profile; guest: boolean; size?: string }) {
  const photo = useHealedAvatar(guest ? null : profile?.id, guest ? null : profile?.avatar_url);
  if (photo.src) return <img src={photo.src} alt="" onError={photo.onError} className={cn(size, 'shrink-0 rounded-full object-cover')} />;
  return <span className={cn(size, 'flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground')}><UserRound className="h-5 w-5" /></span>;
}

function Transcript({ session, profile, journey, status, onClose }: { session: Card; profile?: Profile; journey?: Journey; status?: string | null; onClose: () => void }) {
  const wa = session.channel === 'whatsapp';
  const qc = useQueryClient();
  const gate = useSuperAdminGate();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const listBoxRef = useRef<HTMLDivElement>(null);
  // The chat reaches the bottom edge of the screen, so the typing field sits on it.
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameH, setFrameH] = useState(0);
  useEffect(() => {
    const fit = () => { const el = frameRef.current; if (el) setFrameH(Math.max(420, Math.round(window.innerHeight - el.getBoundingClientRect().top - 2))); };
    fit(); const t = window.setTimeout(fit, 300);
    window.addEventListener('resize', fit);
    return () => { window.clearTimeout(t); window.removeEventListener('resize', fit); };
  }, []);
  const guest = !session.user_id;
  const name = guest ? 'מבקר אנונימי' : profile?.full_name?.trim() || 'משתמש רשום';
  const messageKey = ['rita-live-messages', gate.uid, session.id, [...session.sessionIds].sort()] as const;
  const msgs = useQuery({
    queryKey: messageKey,
    enabled: gate.enabled,
    refetchInterval: 4000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const cached = qc.getQueryData<Msg[]>(messageKey) ?? [];
      const latestMessageAt = cached.filter(message => message.role !== 'event').at(-1)?.created_at;
      const latestEventAt = cached.filter(message => message.role === 'event').at(-1)?.created_at;
      // New messages, plus the latest ones again so their ticks move from sent to delivered and read.
      const fetchMessages = async (columns: string) => {
        let q = supabase.from('rita_live_messages').select(columns).in('session_id', session.sessionIds).order('created_at', { ascending: !!latestMessageAt }).limit(1000);
        if (latestMessageAt) q = q.gt('created_at', latestMessageAt);
        const recent = latestMessageAt ? supabase.from('rita_live_messages').select(columns).in('session_id', session.sessionIds).order('created_at', { ascending: false }).limit(40) : Promise.resolve({ data: [], error: null });
        const [fresh, again] = await Promise.all([q, recent]);
        return { data: [...((again.data ?? []) as unknown as Msg[]), ...((fresh.data ?? []) as unknown as Msg[])], error: fresh.error ?? again.error };
      };
      const messagesQuery = fetchMessages('id,role,content,created_at,channel,delivery_status,media').then(result => result.error ? fetchMessages('id,role,content,created_at,channel') : result);
      let eventsQuery = wa && session.user_id ? supabase.from('broker_outreach_events').select('id,kind,detail,created_at').eq('broker_id', session.user_id).order('created_at', { ascending: !!latestEventAt }).limit(200) : null;
      if (eventsQuery && latestEventAt) eventsQuery = eventsQuery.gt('created_at', latestEventAt);
      const [{ data, error }, ev] = await Promise.all([messagesQuery, eventsQuery ?? Promise.resolve({ data: [], error: null })]);
      if (error || ev.error) throw error ?? ev.error;
      const events = ((ev.data ?? []) as { id: string; kind: string; detail: { reason?: unknown } | null; created_at: string }[]).filter(e => EVENT_LABEL[e.kind]).map(e => {
        const reason = typeof e.detail?.reason === 'string' ? readableEventReason(e.detail.reason) : '';
        return { id: e.id, role: 'event' as const, content: `${outreachEventLabel(e.kind, profile?.gender) ?? EVENT_LABEL[e.kind]!}${reason ? `: ${reason}` : ''}`, created_at: e.created_at, error: ERROR_EVENTS.has(e.kind), eventKind: e.kind };
      });
      return mergeRitaTranscript(cached, [...((data ?? []) as Msg[]), ...events]);
    },
  });
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.data?.length]);
  const call = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('rita-live', { body: { session_id: session.id, ...body } });
    if (error || data?.error) throw new Error(typeof data?.message === 'string' ? data.message : 'הפעולה נכשלה');
  };
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['rita-live-messages', gate.uid, session.id] }); void qc.invalidateQueries({ queryKey: ['rita-live-sessions', gate.uid] }); void qc.invalidateQueries({ queryKey: ['rita-live-session-meta', gate.uid] }); };
  const [attachment, setAttachment] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const reply = useMutation({
    mutationFn: async () => call({ action: 'admin_reply', content: text.trim(), ...(attachment ? { file: { base64: await fileToBase64(attachment), name: attachment.name, mime: attachment.type || 'application/octet-stream' } } : {}) }),
    onSuccess: () => { setText(''); setAttachment(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const canSend = !!text.trim() || !!attachment;
  const mode = useMutation({ mutationFn: (m: 'ai' | 'human') => call({ action: 'set_mode', mode: m }), onSuccess: (_, m) => { toast.success(m === 'human' ? 'השתלטת על השיחה. ריטה לא תענה עד שתחזיר לה.' : 'השיחה הוחזרה לריטה'); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const human = session.mode === 'human';
  const resume = useMutation({
    mutationFn: () => {
      if(!session.user_id)throw new Error('לא נמצא חשבון לשיחה');
      return resumeBrokerOutreach({ data: { brokerId: session.user_id } });
    },
    onSuccess: (result) => {
      if ('error' in result && result.error) toast.error(String(result.error));
      else toast.success(result.status === 'followup_sent' ? 'ריטה שלחה את ההודעה הבאה בשיחה' : result.status === 'consent_required' ? 'ממתינים לאישור הנמען לשליחת הקישור וההקלטה' : result.status === 'completed' ? 'רצף ההזמנה כבר הושלם' : 'רצף ההזמנה ממשיך מהנקודה שנעצרה');
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const hasLoginLink = (msgs.data ?? []).some(message => message.eventKind === 'login_link_accepted');
  const generatingStalled = journey?.voice_status === 'generating' && Date.parse(journey.updated_at ?? '') < Date.now() - 120_000;
  const voiceComplete = ['accepted', 'sent', 'delivered', 'read'].includes(journey?.voice_status ?? '');
  const canResume = wa && !!session.user_id && !!journey && !journey.first_otp_login_at && !journey.opted_out_at && (!hasLoginLink || !voiceComplete)
    && !['sending', 'needs_review'].includes(journey.voice_status ?? '') && !/outreach_send_uncertain/.test(journey.last_error ?? '')
    && (['prepared', 'interested', 'positive_reply'].includes(journey.stage ?? '') || ['pending', 'accepted', 'sent', 'delivered', 'read'].includes(journey.voice_status ?? '') || generatingStalled);
  const navigate = useNavigate();
  const openCrm = async () => {
    if (!session.user_id) return;
    const { data: owner } = await supabase.from('profiles').select('phone').eq('id', session.user_id).maybeSingle();
    const digits = (owner?.phone ?? '').replace(/\D/g, '');
    const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
    const intl = local.startsWith('0') ? `972${local.slice(1)}` : digits;
    if (digits) {
      const { data: lead } = await supabase.from('leads').select('id').in('phone_number', [local, intl, `+${intl}`]).limit(1).maybeSingle();
      if (lead?.id) { navigate(`/lead-crm/${lead.id}`, { state: { crmReturnTo: window.location.pathname + window.location.search } }); return; }
    }
    navigate(`/broker/${session.user_id}`, { state: { crmReturnTo: window.location.pathname + window.location.search } });
  };
  const avatarUrl = guest ? null : profile?.avatar_url ?? null;
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const crmRef = useRef(openCrm); crmRef.current = openCrm;
  useEffect(() => {
    setRitaChatHero({ name, avatarUrl, onAvatar: guest ? undefined : () => { void crmRef.current(); }, onBack: () => closeRef.current() });
    return () => setRitaChatHero(null);
  }, [name, avatarUrl, guest]);
  // What this conversation is, in plain words; the invitation stage opens the person's card with its full history.
  const kind = human ? 'אתה עונה ידנית, ריטה מושהית' : 'שיחה עם ריטה במערכת';
  return <div ref={frameRef} dir="rtl" style={frameH ? { height: frameH } : undefined} className="flex h-[calc(100dvh-10.5rem)] min-h-[420px] min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card">
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/50 px-3 py-2 text-sm text-muted-foreground">
      {/* One line: Rita's robot with the line (official WhatsApp), the invitation stage, and "continue" beside them. */}
      <span className="flex min-w-0 items-center gap-2">
        {wa ? <>
          <span className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lead-whatsapp/10" title="ריטה בוואטסאפ של ריטה"><Bot className="h-4 w-4 text-lead-whatsapp" aria-hidden /><WhatsAppIcon className="absolute -bottom-0.5 -left-0.5 h-3 w-3 text-lead-whatsapp" /></span>
          <span className="shrink-0 text-xs font-semibold text-lead-whatsapp">רשמי</span>
          {status && <button type="button" disabled={guest} onClick={() => { void openCrm(); }} title="היסטוריית ההזמנה בכרטיס האישי" className="inline-flex min-w-0 items-center gap-0.5 truncate rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary hover:bg-primary/15">{status}<ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden /></button>}
        </> : <span className="break-words">{kind}</span>}
      </span>
      <div className="flex items-center gap-2">
        {canResume && <Button type="button" variant="outline" size="sm" className="h-7 px-2.5" disabled={resume.isPending} onClick={() => resume.mutate()}>
          {resume.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          המשך
        </Button>}
        {!wa && (human
          ? <Button variant="outline" size="sm" disabled={mode.isPending} onClick={() => mode.mutate('ai')}><Bot className="h-4 w-4" />החזרה לריטה</Button>
          : <Button variant="outline" size="sm" disabled={mode.isPending} onClick={() => mode.mutate('human')}><Hand className="h-4 w-4" />השתלטות על השיחה</Button>)}
      </div>
    </div>
    <div ref={listBoxRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-muted/30 p-3">
      <ChatFloatingDay scrollRef={listBoxRef} />
      {msgs.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (msgs.data ?? []).map((m, index, all) => {
        const mine = m.role === 'user';
        const divider = shouldShowChatDateDivider(m.created_at, index > 0 ? all[index - 1]?.created_at : null) ? <ChatDateDivider date={m.created_at} /> : null;
        if (m.role === 'event') return <div key={m.id}>{divider}<div className="flex justify-center"><span role={m.error ? 'alert' : undefined} className={cn('inline-flex max-w-full items-start gap-1 rounded-full px-3 py-1 text-xs', m.error ? 'bg-destructive/10 text-destructive' : 'bg-background text-muted-foreground')}><Flag className="mt-0.5 h-3 w-3 shrink-0" /><span className="min-w-0 break-words">{m.content} · {formatChatTime(m.created_at)}</span></span></div></div>;
        const avatar = mine
          ? (guest ? <Identity profile={profile} guest size="h-8 w-8" /> : <button type="button" className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring" aria-label={`כרטיס הלקוח של ${name}`} onClick={() => { void openCrm(); }}><Identity profile={profile} guest={false} size="h-8 w-8" /></button>)
          : m.role === 'assistant' ? <RitaAvatar className="h-8 w-8 shrink-0" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Hand className="h-4 w-4" /></span>;
        // RTL: the contact sits on the right with the avatar first, Rita and manual replies on the left.
        return <div key={m.id}>{divider}<div className={cn('flex items-start gap-2', mine ? 'justify-start' : 'justify-end')}>
          {mine && avatar}
          <article className={cn('relative min-w-0 max-w-[78%] rounded-lg px-3 py-1.5 text-base leading-snug', mine ? 'border border-slate-300 bg-whatsapp-bubble-in' : 'bg-whatsapp-bubble-out')}>
            <span aria-hidden className={cn('absolute top-2.5 h-2.5 w-2.5 rotate-45', mine ? '-right-[5px] border-r border-t border-slate-300 bg-whatsapp-bubble-in' : '-left-[5px] bg-whatsapp-bubble-out')} />
            <div className="relative whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              {m.media && <RitaChatAttachment messageId={m.id} media={m.media} />}
              {!isMediaPlaceholder(m.content, m.media) && <Linkified text={shownText(m.content)} />}
              {/* The channel mark hugs the time, with the same small gap as the ticks on its other side. */}
              <div dir="ltr" className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1"><span>{formatChatTime(m.created_at)}</span>{!mine && m.channel !== 'email' && <WhatsAppTicks status={tickStatus(m.delivery_status)} />}{m.role === 'admin' && <span dir="rtl">· מענה ידני</span>}</span>
                {m.channel === 'email' ? <Mail className="h-3.5 w-3.5" aria-label="מייל" /> : wa ? <WhatsAppIcon official className="h-3.5 w-3.5" aria-label="הוואטסאפ של ריטה" /> : null}
              </div>
            </div>
          </article>
          {!mine && avatar}
        </div></div>;
      })}
      <div ref={endRef} />
    </div>
    <ChatComposerForm onSubmit={() => { if (canSend && !reply.isPending) reply.mutate(); }}>
      <input ref={fileRef} type="file" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) setAttachment(f); e.target.value = ''; }} />
      <ChatComposerField>
        <ChatMessageInput aria-label="תוכן ההודעה" placeholder={attachment ? `מצורף: ${attachment.name}` : name ? `הקלד הודעה ל${name}` : 'הקלד הודעה'} value={text} onChange={e => setText(e.target.value)} onText={t => setText(current => current ? `${current} ${t}` : t)} />
        {attachment && <button type="button" aria-label="הסרת הקובץ המצורף" title="הסרת הקובץ המצורף" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => setAttachment(null)}><X className="h-5 w-5" /></button>}
        <button type="button" aria-label="צירוף קובץ" title="צירוף קובץ" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => fileRef.current?.click()}><Paperclip className="h-6 w-6 text-[#54656f]/55" /></button>
      </ChatComposerField>
      <ChatAudioButton hasContent={canSend} pending={reply.isPending} onRecorded={setAttachment} onSend={() => { if (canSend && !reply.isPending) reply.mutate(); }} className="h-11 w-11 bg-[#00a884] text-white hover:bg-[#008f6f] [&_svg]:!size-5" />
    </ChatComposerForm>
  </div>;
}

/** Super Admin view of every sidebar Rita chat, with live transcripts and manual takeover. */
export function RitaChatsManager() {
  const q = useSessions();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const openId = params.get('session');
  // Opening a chat is a step forward (back returns to this list); closing it replaces.
  // Opening a chat remembers this list and its scroll, so the hero's back arrow returns to the same card.
  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (!id) { next.delete('session'); setParams(next, { replace: true }); return; }
    next.set('session', id);
    navigate(`${window.location.pathname}?${next.toString()}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY } });
  };
  const allSessions = q.data?.sessions ?? [];
  const search = useChatSearch();
  const searched = search.filter(allSessions, q.data?.profiles);
  // Rita's phone calls per user: a red phone with the count on the user's card.
  const userIds = [...new Set(allSessions.map(x => x.user_id).filter(Boolean) as string[])];
  const calls = useQuery({ queryKey: ['rita-chats-call-counts', userIds.length], enabled: userIds.length > 0, staleTime: 60_000, queryFn: async () => {
    const counts = new Map<string, number>();
    const last = new Map<string, { at: string; seconds: number }>();
    for (let i = 0; i < userIds.length; i += 200) {
      const { data } = await supabase.from('call_records').select('user_id,started_at,duration_seconds').in('user_id', userIds.slice(i, i + 200)).neq('status', 'failed').gt('duration_seconds', 0);
      for (const row of data ?? []) {
        const id = row.user_id as string;
        counts.set(id, (counts.get(id) ?? 0) + 1);
        if (!last.has(id) || row.started_at > last.get(id)!.at) last.set(id, { at: row.started_at, seconds: row.duration_seconds ?? 0 });
      }
    }
    // The latest call rides on the counts, so a cached result keeps it too.
    return Object.assign(counts, { last });
  } });
  // The latest call per user, for its time and length beside the phone on the collapsed card.
  const lastCallOf = (id: string) => calls.data?.last.get(id);
  const sort = useChatSort();
  // Each card's frame shows the person's stage (new, active, dormant, stuck, waiting), as in the users window.
  const pulse = useUsersPulse(userIds);
  const statusOfCard = (c: Card): UserStatusKey | null => {
    if (!c.user_id || !pulse.ready) return null;
    const j = q.data?.journeys.get(c.user_id);
    const signedIn = pulse.signedInOf(c.user_id) ?? j?.first_otp_login_at ?? null;
    const since = signedIn ?? c.last_message_at;
    return userStatusKey({ invitedNotSignedIn: !!j && !signedIn, wroteBack: pulse.messagesOf(c.user_id) > 0, since, actions: pulse.actionsSince(c.user_id, since), lastActionAt: pulse.lastActionOf(c.user_id)?.at ?? null });
  };
  const qc = useQueryClient();
  const viewer = useSuperAdminGate().uid;
  // Message counts for "most messages": the same cached count each card shows.
  const counts = useQuery({ queryKey: ['rita-chats-sort-counts', sort.key === 'most', allSessions.map(x => x.id).join(',')], enabled: sort.key === 'most' && allSessions.length > 0, staleTime: 60_000, queryFn: async () => {
    const out = new Map<string, number>();
    for (let i = 0; i < allSessions.length; i += 20) await Promise.all(allSessions.slice(i, i + 20).map(async card => {
      const n = await qc.fetchQuery({ queryKey: ['rita-live-message-count', viewer, [...card.sessionIds].sort(), card.last_message_at], staleTime: 60000, queryFn: async () => {
        const { count: total } = await supabase.from('rita_live_messages').select('id', { count: 'exact', head: true }).in('session_id', card.sessionIds);
        return total ?? 0;
      } });
      out.set(card.id, n as number);
    }));
    return out;
  } });
  const facts = { journeys: q.data?.journeys ?? new Map(), calls: calls.data ?? new Map<string, number>() };
  const sessions = applyChatSort(searched, sort.key, facts, counts.data);
  const open = allSessions.find(s => s.id === openId || s.sessionIds.includes(openId ?? ''));
  // From the users page: one conversation with that person across every line and Rita's chats.
  const userParam = params.get('user');
  if (userParam) return <section dir="rtl" className="min-w-0 max-w-full pb-2 text-right"><UserConversationScreen key={userParam} userId={userParam} /></section>;
  // A registered user always opens the one unified conversation, each message marked with its line.
  if (open?.user_id) return <section dir="rtl" className="min-w-0 max-w-full pb-2 text-right"><UserConversationScreen key={open.user_id} userId={open.user_id} /></section>;
  if (open) return <section dir="rtl" className="min-w-0 max-w-full pb-2 text-right">
    <Transcript key={open.id} session={open} profile={open.user_id ? q.data!.profiles.get(open.user_id) : undefined} journey={open.channel === 'whatsapp' && open.user_id ? q.data!.journeys.get(open.user_id) : undefined} status={open.channel === 'whatsapp' && open.user_id ? invitationStatus(q.data!.journeys.get(open.user_id), q.data!.profiles.get(open.user_id)?.gender) : null} onClose={() => setOpen(null)} />
  </section>;
  return <section dir="rtl" className="min-w-0 max-w-full space-y-4 overflow-x-hidden py-5 text-right">
    {search.open && <div id="rita-chats-search" className="relative">
      <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input autoFocus type="search" dir="rtl" value={search.term} onChange={event => search.setTerm(event.target.value)} placeholder="חיפוש לפי שם, טלפון או מילה מתוך השיחה" aria-label="חיפוש צ'אטים" className="h-11 w-full rounded-xl border border-border bg-background pr-9 pl-3 text-base outline-none focus:ring-2 focus:ring-primary/40" />
      {search.searching && <Loader2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
    </div>}
    {sort.open && <div id="rita-chats-sort" className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-bold"><ArrowUpDown className="h-4 w-4" />מיון וסינון</p>
      <div className="flex flex-wrap gap-2">{CHAT_SORTS.map(option => {
        const n = option.sortOnly ? searched.length : applyChatSort(searched, option.key, facts).length;
        const on = sort.key === option.key;
        return <button key={option.key} type="button" onClick={() => sort.choose(option.key)} aria-pressed={on} className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'}`}>
          {option.label}<span className={`min-w-6 rounded-full px-1.5 text-xs tabular-nums ${on ? 'bg-primary-foreground/20' : 'bg-muted'}`}>{n}</span>
        </button>;
      })}</div>
    </div>}
    {sort.key !== 'recent' && !sort.open && <p className="text-sm text-muted-foreground">{CHAT_SORTS.find(o => o.key === sort.key)?.label}: {sessions.length} כרטיסים</p>}
    {search.open && search.term.trim() && !search.searching && sessions.length === 0 && <p className="text-base text-muted-foreground">לא נמצאו צ'אטים שמתאימים לחיפוש.</p>}
    {q.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : q.isError ? <p role="alert" className="text-destructive">קריאת השיחות נכשלה</p> : sessions.length === 0 ? <p className="text-muted-foreground">{sort.key === 'recent' && !search.term.trim() ? 'עדיין לא התקיימו שיחות עם ריטה.' : 'אין כרטיסים שמתאימים לבחירה.'}</p> :
      <ul className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">{sessions.map(s => {
        const profile = s.user_id ? q.data!.profiles.get(s.user_id) : undefined;
        const guest = !s.user_id;
        const st = statusOfCard(s);
        return <li key={s.id} className="min-w-0"><button type="button" onClick={() => setOpen(s.id)} title={st ? USER_STATUS_LABEL[st] : undefined} className={`flex w-full min-w-0 max-w-full items-start gap-3 overflow-hidden rounded-xl border p-3 ${st ? USER_STATUS_FRAME[st] : 'border-border/70'} text-right transition-colors hover:bg-muted/50`}>
          <Identity profile={profile} guest={guest} />
          <div className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5 break-words text-base font-bold">{guest ? 'מבקר אנונימי' : profile?.full_name?.trim() || 'משתמש רשום'}
              {!!s.user_id && !!calls.data?.get(s.user_id) && <span title="ריטה דיברה איתו בטלפון" aria-label={`${calls.data.get(s.user_id)} שיחות טלפון עם ריטה`} className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#ef4444]/10 px-1.5 py-0.5 text-xs font-semibold text-[#ef4444]"><Phone className="h-3 w-3" />{calls.data.get(s.user_id)}</span>}
              {!!s.user_id && !!calls.data?.get(s.user_id) && (() => { const lc = lastCallOf(s.user_id!); if (!lc) return null; const d = new Date(lc.at); const sameDay = d.toDateString() === new Date().toDateString(); return <span className="shrink-0 text-xs tabular-nums text-muted-foreground" title="השיחה האחרונה">{sameDay ? '' : `${d.getDate()}.${d.getMonth() + 1} `}{d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} <b className="font-semibold" style={{ color: '#ef4444' }}>{Math.floor(lc.seconds / 60)}:{String(lc.seconds % 60).padStart(2, '0')}</b></span>; })()}
            </span>
            <p className={`line-clamp-2 break-words [overflow-wrap:anywhere] text-sm ${s.last_role === 'user' ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground'}`}>{s.last_role === 'assistant' ? 'ריטה: ' : s.last_role === 'admin' ? 'אתה: ' : ''}{shownText(s.last_message ?? '')}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2 self-stretch">
            <span className="text-xs text-muted-foreground">{when(s.last_message_at)}</span>
            <MessageCount sessionIds={s.sessionIds} lastAt={s.last_message_at} />
          </div>
        </button></li>;
      })}</ul>}
  </section>;
}

/** Free search over the chats: name, phone, the last line and every message's text. The hero magnifier opens it. */
function useChatSearch() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(term.trim()), 300); return () => window.clearTimeout(timer); }, [term]);
  useEffect(() => {
    const report = (next: boolean) => window.dispatchEvent(new CustomEvent('rita-chats:search-state', { detail: { open: next } }));
    const onToggle = () => setOpen(current => { const next = !current; report(next); if (!next) setTerm(''); return next; });
    const onRequest = () => report(open);
    window.addEventListener('rita-chats:toggle-search', onToggle);
    window.addEventListener('rita-chats:request-search-state', onRequest);
    report(open);
    return () => { window.removeEventListener('rita-chats:toggle-search', onToggle); window.removeEventListener('rita-chats:request-search-state', onRequest); };
  }, [open]);
  useEffect(() => () => { window.dispatchEvent(new CustomEvent('rita-chats:search-state', { detail: { open: false } })); }, []);
  const hits = useQuery({
    queryKey: ['rita-chats-search', debounced],
    enabled: open && debounced.length >= 2,
    staleTime: 30000,
    queryFn: async () => {
      const safe = debounced.replace(/[%_,()]/g, ' ');
      const { data, error } = await supabase.from('rita_live_messages').select('session_id').ilike('content', `%${safe}%`).limit(1000);
      if (error) throw error;
      return new Set((data ?? []).map((row: { session_id: string }) => row.session_id));
    },
  });
  const filter = (list: Array<Session & { sessionIds: string[] }>, profiles?: Map<string, Profile>) => {
    const text = debounced.toLowerCase();
    if (!open || !text) return list;
    const digits = text.replace(/\D/g, '');
    return list.filter(s => {
      const profile = s.user_id ? profiles?.get(s.user_id) : undefined;
      if ((profile?.full_name ?? '').toLowerCase().includes(text)) return true;
      if (digits.length >= 3 && (profile?.phone ?? '').replace(/\D/g, '').replace(/^972/, '0').includes(digits.replace(/^972/, '0'))) return true;
      if ((s.last_message ?? '').toLowerCase().includes(text)) return true;
      return s.sessionIds.some(id => hits.data?.has(id));
    });
  };
  return { open, term, setTerm, filter, searching: open && debounced.length >= 2 && hits.isFetching };
}

/** Number of messages in the card's conversation, the only marker on a chat card. */
function MessageCount({ sessionIds, lastAt }: { sessionIds: string[]; lastAt: string }) {
  const gate = useSuperAdminGate();
  const count = useQuery({
    queryKey: ['rita-live-message-count', gate.uid, [...sessionIds].sort(), lastAt],
    enabled: gate.enabled,
    staleTime: 60000,
    queryFn: async () => {
      const { count: total, error } = await supabase.from('rita_live_messages').select('id', { count: 'exact', head: true }).in('session_id', sessionIds);
      if (error) throw error;
      return total ?? 0;
    },
  });
  if (!count.data) return null;
  return <Badge variant="outline" className="min-w-8 justify-center rounded-full tabular-nums" aria-label={`${count.data} הודעות`}>{count.data}</Badge>;
}

type SortKey = 'recent' | 'most' | 'waiting_us' | 'no_reply' | 'calls' | 'logged_in' | 'not_logged' | 'human' | 'visitors' | 'opted_out';
/** The sort and filter choices of Rita's chats and calls: each shows only its cards, with their number. */
const CHAT_SORTS: { key: SortKey; label: string; sortOnly?: boolean }[] = [
  { key: 'recent', label: 'הכי חדשות', sortOnly: true },
  { key: 'most', label: 'הכי הרבה הודעות', sortOnly: true },
  { key: 'waiting_us', label: 'ממתינים לתשובה שלנו' },
  { key: 'no_reply', label: 'לא ענו לנו יותר מיום' },
  { key: 'calls', label: 'היו שיחות טלפון' },
  { key: 'logged_in', label: 'התחברו למערכת' },
  { key: 'not_logged', label: 'הוזמנו ועוד לא התחברו' },
  { key: 'human', label: 'בשליטה ידנית' },
  { key: 'visitors', label: 'מבקרים באתר' },
  { key: 'opted_out', label: 'ביקשו הסרה' },
];

function applyChatSort(cards: Card[], key: SortKey, facts: { journeys: Map<string, Journey>; calls: Map<string, number> }, counts?: Map<string, number>): Card[] {
  const journey = (c: Card) => (c.user_id ? facts.journeys.get(c.user_id) : undefined);
  const dayAgo = Date.now() - 86_400_000;
  const keep: Record<SortKey, (c: Card) => boolean> = {
    recent: () => true,
    most: () => true,
    // A removal request is answered automatically: never "waiting for us".
    waiting_us: c => c.last_role === 'user' && !journey(c)?.opted_out_at && !/^\s*(הסר|הסרה|להסיר|stop)\s*$/i.test(c.last_message ?? ''),
    no_reply: c => c.last_role !== 'user' && Date.parse(c.last_message_at) < dayAgo,
    calls: c => !!c.user_id && !!facts.calls.get(c.user_id),
    logged_in: c => !!journey(c)?.first_otp_login_at || (!!c.user_id && c.channel !== 'whatsapp'),
    not_logged: c => c.channel === 'whatsapp' && !!journey(c) && !journey(c)?.first_otp_login_at && !journey(c)?.opted_out_at,
    human: c => c.mode === 'human',
    visitors: c => !c.user_id,
    opted_out: c => !!journey(c)?.opted_out_at,
  };
  // Whoever asked to be removed is out of every list (archive and blocked), except the removal filter itself.
  const out = cards.filter(c => key === 'opted_out' || !journey(c)?.opted_out_at).filter(keep[key]);
  if (key === 'most' && counts) return [...out].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  if (key === 'no_reply') return [...out].sort((a, b) => a.last_message_at.localeCompare(b.last_message_at));
  return out;
}

/** The sort panel's state; the hero button toggles it and lights up while a choice other than the newest is on. */
function useChatSort() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState<SortKey>(() => { try { return (window.sessionStorage.getItem('rita-chats-sort') as SortKey) || 'recent'; } catch { return 'recent'; } });
  useEffect(() => {
    const toggle = () => setOpen(v => !v);
    const report = () => window.dispatchEvent(new CustomEvent('rita-chats:sort-state', { detail: { active: key !== 'recent' } }));
    window.addEventListener('rita-chats:toggle-sort', toggle);
    window.addEventListener('rita-chats:request-sort-state', report);
    report();
    return () => { window.removeEventListener('rita-chats:toggle-sort', toggle); window.removeEventListener('rita-chats:request-sort-state', report); };
  }, [key]);
  const choose = (next: SortKey) => { setKey(next); setOpen(false); try { window.sessionStorage.setItem('rita-chats-sort', next); } catch { /* optional */ } };
  return { open, key, choose };
}
