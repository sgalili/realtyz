import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from '@/lib/router-compat';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Loader2, Send, UserRound, Hand, MessageCircle, Mail, Flag, RefreshCw } from 'lucide-react';
import { resumeBrokerOutreach } from '@/lib/brokerOutreach.functions';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { RitaAvatar } from '@/components/RitaAvatar';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { ChatDateDivider } from '@/components/inbox/ChatDateDivider';
import { formatChatTime, shouldShowChatDateDivider } from '@/lib/chatDateDividers';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';

type Session = { id: string; user_id: string | null; visitor_token_hash?: string | null; mode: 'ai' | 'human'; last_message: string | null; last_role: string | null; last_message_at: string; channel?: string | null };
type Journey = { broker_id: string; stage: string | null; voice_status: string | null; call_status: string | null; opted_out_at: string | null; first_otp_login_at: string | null; last_error?: string | null; updated_at?: string };
type Profile = { id: string; full_name: string | null; avatar_url: string | null };
type Msg = { id: string; role: 'user' | 'assistant' | 'admin' | 'event'; content: string; created_at: string; channel?: string | null; error?: boolean; eventKind?: string };

export function mergeRitaTranscript(current: Msg[], incoming: Msg[]) {
  return [...new Map([...current, ...incoming].map(message => [message.id, message])).values()]
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

const EVENT_LABEL: Record<string, string> = {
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
};
const ERROR_EVENTS = new Set(['permission_question_failed', 'login_link_preparation_failed', 'voice_retryable', 'voice_needs_review', 'login_link_failed', 'reply_handoff_failed']);
const readableEventReason = (reason: string) => reason
  .split(/<!doctype\s+html|<html[\s>]/i)[0]!
  .replace(/^Error:\s*/i, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 300);
const channelLabel = (c?: string | null) => c === 'email' ? 'מייל' : c === 'call' ? 'שיחה' : 'וואטסאפ';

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
export function invitationStatus(j?: Journey): string | null {
  if (!j) return null;
  if (j.opted_out_at) return 'הסיר את עצמו';
  if (j.first_otp_login_at) return 'נכנס לחשבון';
  if (['completed', 'done', 'ended'].includes(j.call_status ?? '')) return 'שיחה הסתיימה';
  if (['dialing', 'in_progress', 'queued', 'ready_to_schedule', 'scheduled'].includes(j.call_status ?? '')) return 'שיחת הדגמה';
  if (['sent', 'delivered', 'read', 'accepted'].includes(j.voice_status ?? '')) return 'הודעה קולית נשלחה';
  if (j.stage === 'interested' || j.stage === 'positive_reply') return 'הגיב בחיוב';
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
        supabase.from('profiles').select('id,full_name,avatar_url').in('id', ids),
        waIds.length ? supabase.from('broker_outreach_journeys').select('broker_id,stage,voice_status,call_status,opted_out_at,first_otp_login_at,last_error,updated_at').in('broker_id', waIds) : Promise.resolve({ data: [], error: null }),
      ]);
      if (profileError || journeyError) throw profileError ?? journeyError;
      return { profiles: new Map(((profiles ?? []) as Profile[]).map(p => [p.id, p])), journeys: new Map(((journeys ?? []) as Journey[]).map(j => [j.broker_id, j])) };
    },
  });
  // The session cards render immediately; names and invitation states arrive independently.
  const groups = new Map<string, Session[]>();
  for (const s of sessions) { const k = s.channel === 'whatsapp' ? `w:${s.id}` : s.user_id ? `u:${s.user_id}` : s.visitor_token_hash ? `v:${s.visitor_token_hash}` : `s:${s.id}`; groups.set(k, [...(groups.get(k) ?? []), s]); }
  return { ...sessionsQuery, data: sessionsQuery.data ? {
    sessions: [...groups.values()].map(g => ({ ...g[0]!, sessionIds: g.map(x => x.id) })),
    profiles: metadata.data?.profiles ?? new Map<string, Profile>(), journeys: metadata.data?.journeys ?? new Map<string, Journey>(),
  } : undefined };
}

function Identity({ profile, guest, size = 'h-11 w-11' }: { profile?: Profile; guest: boolean; size?: string }) {
  if (!guest && profile?.avatar_url) return <img src={profile.avatar_url} alt="" className={cn(size, 'shrink-0 rounded-full object-cover')} />;
  return <span className={cn(size, 'flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground')}><UserRound className="h-5 w-5" /></span>;
}

function Transcript({ session, profile, journey, status, onClose }: { session: Card; profile?: Profile; journey?: Journey; status?: string | null; onClose: () => void }) {
  const wa = session.channel === 'whatsapp';
  const qc = useQueryClient();
  const gate = useSuperAdminGate();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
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
      let messagesQuery = supabase.from('rita_live_messages').select('id,role,content,created_at,channel').in('session_id', session.sessionIds).order('created_at', { ascending: !!latestMessageAt }).limit(1000);
      if (latestMessageAt) messagesQuery = messagesQuery.gt('created_at', latestMessageAt);
      let eventsQuery = wa && session.user_id ? supabase.from('broker_outreach_events').select('id,kind,detail,created_at').eq('broker_id', session.user_id).order('created_at', { ascending: !!latestEventAt }).limit(200) : null;
      if (eventsQuery && latestEventAt) eventsQuery = eventsQuery.gt('created_at', latestEventAt);
      const [{ data, error }, ev] = await Promise.all([messagesQuery, eventsQuery ?? Promise.resolve({ data: [], error: null })]);
      if (error || ev.error) throw error ?? ev.error;
      const events = ((ev.data ?? []) as { id: string; kind: string; detail: { reason?: unknown } | null; created_at: string }[]).filter(e => EVENT_LABEL[e.kind]).map(e => {
        const reason = typeof e.detail?.reason === 'string' ? readableEventReason(e.detail.reason) : '';
        return { id: e.id, role: 'event' as const, content: `${EVENT_LABEL[e.kind]!}${reason ? `: ${reason}` : ''}`, created_at: e.created_at, error: ERROR_EVENTS.has(e.kind), eventKind: e.kind };
      });
      return mergeRitaTranscript(cached, [...((data ?? []) as Msg[]), ...events]);
    },
  });
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.data?.length]);
  const call = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('rita-live', { body: { session_id: session.id, ...body } });
    if (error || data?.error) throw new Error('הפעולה נכשלה');
  };
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['rita-live-messages', gate.uid, session.id] }); void qc.invalidateQueries({ queryKey: ['rita-live-sessions', gate.uid] }); void qc.invalidateQueries({ queryKey: ['rita-live-session-meta', gate.uid] }); };
  const reply = useMutation({ mutationFn: () => call({ action: 'admin_reply', content: text.trim() }), onSuccess: () => { setText(''); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const mode = useMutation({ mutationFn: (m: 'ai' | 'human') => call({ action: 'set_mode', mode: m }), onSuccess: (_, m) => { toast.success(m === 'human' ? 'השתלטת על השיחה. ריטה לא תענה עד שתחזיר לה.' : 'השיחה הוחזרה לריטה'); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const human = session.mode === 'human';
  const resume = useMutation({
    mutationFn: () => {
      if(!session.user_id)throw new Error('לא נמצא חשבון לשיחה');
      return resumeBrokerOutreach({ data: { brokerId: session.user_id } });
    },
    onSuccess: (result) => {
      if ('error' in result && result.error) toast.error(String(result.error));
      else toast.success(result.status === 'consent_required' ? 'ממתינים לאישור הנמען לשליחת הקישור וההקלטה' : result.status === 'completed' ? 'רצף ההזמנה כבר הושלם' : 'רצף ההזמנה ממשיך מהנקודה שנעצרה');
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
  return <Dialog open onOpenChange={o => !o && onClose()}>
    <DialogContent dir="rtl" className="flex h-[88dvh] max-w-2xl flex-col gap-3">
      <DialogHeader className="text-right">
        <DialogTitle className="flex min-w-0 items-center gap-3"><Identity profile={profile} guest={guest} /><span className="min-w-0 truncate">{name}</span>{wa && <MessageCircle aria-label="WhatsApp" className="h-5 w-5 shrink-0 text-[#25D366]" />}{status && <Badge variant="secondary" className="shrink-0">{status}</Badge>}</DialogTitle>
        <DialogDescription className={human || wa ? undefined : 'sr-only'}>{wa ? 'שיחת הזמנה והצטרפות · וואטסאפ, מייל ושיחות' : human ? 'אתה עונה ידנית · ריטה מושהית' : 'שיחה עם ריטה'}</DialogDescription>
      </DialogHeader>
      {canResume && <div className="flex justify-start">
        <Button type="button" variant="outline" size="sm" disabled={resume.isPending} onClick={() => resume.mutate()}>
          {resume.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          המשך ההזמנה מהנקודה שנעצרה
        </Button>
      </div>}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-lg bg-muted/40 p-3">
        {msgs.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (msgs.data ?? []).map((m, index, all) => {
          const mine = m.role === 'user';
          const divider = shouldShowChatDateDivider(m.created_at, index > 0 ? all[index - 1]?.created_at : null) ? <ChatDateDivider date={m.created_at} /> : null;
          if (m.role === 'event') return <div key={m.id}>{divider}<div className="flex justify-center"><span role={m.error ? 'alert' : undefined} className={cn('inline-flex max-w-full items-start gap-1 rounded-full px-3 py-1 text-xs', m.error ? 'bg-destructive/10 text-destructive' : 'bg-background text-muted-foreground')}><Flag className="mt-0.5 h-3 w-3 shrink-0" /><span className="min-w-0 break-words">{m.content} · {formatChatTime(m.created_at)}</span></span></div></div>;
          return <div key={m.id}>{divider}<div className={cn('flex items-start gap-2', mine ? 'flex-row' : 'flex-row-reverse')}>
            {mine ? <Identity profile={profile} guest={guest} size="h-7 w-7" /> : m.role === 'assistant' ? <RitaAvatar className="h-7 w-7 shrink-0" /> : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Hand className="h-4 w-4" /></span>}
            <div className={cn('min-w-0 max-w-[80%] whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-lg px-3 py-2 text-base', mine ? 'bg-background border border-border' : m.role === 'admin' ? 'bg-primary text-primary-foreground' : 'bg-card border border-border')}>
              <Linkified text={m.content} /><div className="mt-1 flex items-center gap-1 text-xs opacity-70">{wa && (m.channel === 'email' ? <Mail className="h-3 w-3" /> : <MessageCircle className="h-3 w-3 text-[#25D366]" />)}{wa ? `${channelLabel(m.channel)} · ` : ''}{m.role === 'admin' ? 'מענה ידני · ' : ''}{formatChatTime(m.created_at)}</div>
            </div>
          </div></div>;
        })}
        <div ref={endRef} />
      </div>
      {!wa && <div className="flex flex-wrap items-center justify-between gap-2">
        {human
          ? <Button variant="outline" disabled={mode.isPending} onClick={() => mode.mutate('ai')}><Bot className="h-4 w-4" />החזרה לריטה</Button>
          : <Button variant="outline" disabled={mode.isPending} onClick={() => mode.mutate('human')}><Hand className="h-4 w-4" />השתלטות על השיחה</Button>}
      </div>}
      {human && !wa && <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); if (text.trim()) reply.mutate(); }}>
        <Textarea aria-label="מענה ידני למשתמש" rows={2} className="min-h-12 text-base" value={text} onChange={e => setText(e.target.value)} placeholder="כתיבת מענה ידני (ישהה את ריטה)" />
        <Button type="submit" size="icon" className="h-12 w-12 shrink-0" aria-label="שליחת מענה" disabled={!text.trim() || reply.isPending}>{reply.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}

/** Super Admin view of every sidebar Rita chat, with live transcripts and manual takeover. */
export function RitaChatsManager() {
  const q = useSessions();
  const [params, setParams] = useSearchParams();
  const openId = params.get('session');
  const setOpen = (id: string | null) => { const next = new URLSearchParams(params); if (id) next.set('session', id); else next.delete('session'); setParams(next, { replace: true }); };
  const sessions = q.data?.sessions ?? [];
  const open = sessions.find(s => s.id === openId || s.sessionIds.includes(openId ?? ''));
  return <section dir="rtl" className="min-w-0 max-w-full space-y-4 overflow-x-hidden py-5 text-right">
    {q.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : q.isError ? <p role="alert" className="text-destructive">קריאת השיחות נכשלה</p> : sessions.length === 0 ? <p className="text-muted-foreground">עדיין לא התקיימו שיחות עם ריטה.</p> :
      <ul className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">{sessions.map(s => {
        const profile = s.user_id ? q.data!.profiles.get(s.user_id) : undefined;
        const guest = !s.user_id;
        const wa = s.channel === 'whatsapp';
        const status = wa && s.user_id ? invitationStatus(q.data!.journeys.get(s.user_id)) : null;
        return <li key={s.id} className="min-w-0"><button type="button" onClick={() => setOpen(s.id)} className="flex w-full min-w-0 max-w-full items-center gap-3 overflow-hidden rounded-xl border border-border/70 p-3 text-right transition-colors hover:bg-muted/50">
          <Identity profile={profile} guest={guest} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2"><span className="truncate text-base font-bold">{guest ? 'מבקר אנונימי' : profile?.full_name?.trim() || 'משתמש רשום'}</span><span className="shrink-0 text-xs text-muted-foreground">{when(s.last_message_at)}</span></div>
            <p className="line-clamp-2 break-words [overflow-wrap:anywhere] text-sm text-muted-foreground">{s.last_role === 'assistant' ? 'ריטה: ' : s.last_role === 'admin' ? 'אתה: ' : ''}{s.last_message}</p>
          </div>
          {wa && <MessageCircle aria-label="WhatsApp" className="h-4 w-4 shrink-0 text-[#25D366]" />}
          {status && <Badge variant="secondary" className="shrink-0">{status}</Badge>}
          {guest && <Badge variant="secondary" className="shrink-0">אורח</Badge>}
          {s.sessionIds.length > 1 && <Badge variant="outline" className="shrink-0">{s.sessionIds.length}</Badge>}
          {s.mode === 'human' && <Badge className="shrink-0">ידני</Badge>}
        </button></li>;
      })}</ul>}
    {open && <Transcript key={open.id} session={open} profile={open.user_id ? q.data!.profiles.get(open.user_id) : undefined} journey={open.channel === 'whatsapp' && open.user_id ? q.data!.journeys.get(open.user_id) : undefined} status={open.channel === 'whatsapp' && open.user_id ? invitationStatus(q.data!.journeys.get(open.user_id)) : null} onClose={() => setOpen(null)} />}
  </section>;
}
