import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { DragGrip } from '@/components/ui/drag-grip';
import { SendHorizontal, Maximize2, Trash2, Mic, Pause, Play, Check, Loader2, Eraser, Speech, Paperclip, CornerDownLeft, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { ChatEmojiPicker } from '@/components/chat/ChatEmojiPicker';
import { toast } from 'sonner';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { RitaCostConfirm, RitaVoiceLiveBar } from '@/components/rita/RitaCostConfirm';
import { useRitaAppVoice } from '@/hooks/useRitaAppVoice';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ChatSendButton } from '@/components/chat/ChatComposer';
import { RitaAvatar } from '@/components/RitaAvatar';
import { useRitaHintPlaceholder } from '@/hooks/useRitaHintPlaceholder';
import { ritaQuickReplies } from '@/lib/ritaQuickReplies';
import { RitaUserAvatar } from '@/components/rita/RitaUserAvatar';
import { useRitaWorkspaceIdentity } from '@/hooks/useRitaWorkspaceIdentity';
import { DictationStopButton } from '@/components/ui/dictation-stop';
import { cn } from '@/lib/utils';
import { ritaChatKeyAction } from '@/lib/ritaChatKeys';
import { RITA_CHAT_GREETING, extractRitaActionLinks, resizeRitaTextarea } from '@/lib/ritaChatPresentation';
import { useNavigate } from '@/lib/router-compat';

type MiniMsg = { role: string; content: string };

/** The demo's chat: no account, so Rita answers through the public visitor brain (with its own per-visitor limit), streamed in. */
async function askDemoRita(history: MiniMsg[], onText: (text: string) => void): Promise<string> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/visitor-rita`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify({ presentation: 'brokers_only', messages: history.slice(-24).map((m, i) => ({ id: `d${i}`, role: m.role === 'user' ? 'user' : 'assistant', parts: [{ type: 'text', text: m.content }] })) }),
  });
  if (!res.ok || !res.body) { const e = await res.json().catch(() => null) as { error?: string } | null; throw new Error(e?.error || 'ריטה לא זמינה כרגע. נסו שוב בעוד רגע'); }
  const reader = res.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let text = '';
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n'); buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      try { const ev = JSON.parse(line.slice(5).trim()) as { type?: string; delta?: string }; if (ev.type === 'text-delta' && ev.delta) { text += ev.delta; onText(text); } } catch { /* keep-alive or [DONE] */ }
    }
  }
  return text;
}

/** Smallest open conversation: always room for at least Rita's latest answer above the text field. */
const MIN_VISIBLE = 96;
/** Dragging below this closes the panel down to the divider line. */
const CLOSE_BELOW = 44;
/** A tap on the handle walks these sizes in order, then starts again. */
const STEPS = ['closed', 'peek', 'half', 'full', 'half'] as const;
type Step = (typeof STEPS)[number];
const DOCK_KEY = 'rita-sidebar-dock';
function readDock(): { closed: boolean; height: number | null } {
  try { const saved = JSON.parse(localStorage.getItem(DOCK_KEY) ?? 'null'); if (saved && typeof saved.closed === 'boolean') return { closed: saved.closed, height: typeof saved.height === 'number' ? Math.max(MIN_VISIBLE, saved.height) : null }; } catch { /* default */ }
  return { closed: false, height: null };
}

export function SidebarRitaChat({ composerOnly = false }: { composerOnly?: boolean } = {}) {
  const identity = useRitaWorkspaceIdentity();
  const demo = !!usePublicWorkspace();
  return <ScopedSidebarRitaChat key={demo ? 'demo' : identity.scope} identity={demo ? { ...identity, scope: 'demo', ready: true } : identity} demo={demo} composerOnly={composerOnly} />;
}

function ScopedSidebarRitaChat({ identity, demo = false, composerOnly = false }: { identity: ReturnType<typeof useRitaWorkspaceIdentity>; demo?: boolean; composerOnly?: boolean }) {
  const { scope, firstName, ready } = identity;
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<MiniMsg[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [chatHeight, setChatHeight] = useState<number | null>(() => readDock().height);
  const [closed, setClosed] = useState(() => readDock().closed);
  const stepRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => { try { localStorage.setItem(DOCK_KEY, JSON.stringify({ closed, height: chatHeight })); } catch { /* private mode */ } }, [closed, chatHeight]);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const conversationRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const baseTextRef = useRef('');
  const join = (base: string, add: string) => [base.trim(), add.trim()].filter(Boolean).join(' ');
  const rec = useVoiceRecorder({
    language: 'he',
    livePreview: true,
    onInterim: (live) => setText(join(baseTextRef.current, live)),
    onTranscript: (spoken) => { setText(join(baseTextRef.current, spoken)); window.setTimeout(() => textareaRef.current?.focus(), 0); },
    onError: (message) => { setText(baseTextRef.current); toast.error(message); },
  });
  const startRecording = () => { baseTextRef.current = text; void rec.start(); };
  const [confirmClear, setConfirmClear] = useState(false);
  const [forgetToo, setForgetToo] = useState(false);
  const voice = useRitaAppVoice(scope, { inline: true, demo });
  const askVoice = () => { if (voice.state === 'idle') void voice.ask(); else if (voice.state === 'live') void voice.end(); };
  const voiceButton = (size: string, icon: string) => <button type="button" className={cn(size, 'inline-flex shrink-0 items-center justify-center rounded-full transition-transform active:scale-95')} style={voice.state === 'live' ? { backgroundColor: '#dc2626', color: '#fff' } : { backgroundColor: '#38bdf8', color: '#fff', boxShadow: 'none' }} aria-label={voice.state === 'live' ? 'סיום השיחה הקולית עם ריטה' : 'שיחה קולית עם ריטה'} title="שיחה קולית" onClick={askVoice}><Speech className={icon} strokeWidth={2.2} /></button>;
  // Inline approvals and the live voice strip, shown above the controls instead of a popup.
  const barsRef = useRef<HTMLDivElement>(null);
  const showingBars = voice.state !== 'idle';
  useEffect(() => { if (showingBars) window.setTimeout(() => barsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60); }, [showingBars, voice.state]);
  const inlineBars = <>
    {voice.state === 'confirm' && <RitaCostConfirm title="שיחה קולית עם ריטה" pricePerMinute={voice.pricePerMinute} actionLabel="אישור והתחלה" onConfirm={() => { void voice.begin(); }} onCancel={voice.cancel} />}
    {(voice.state === 'connecting' || voice.state === 'live' || voice.state === 'ending') && <RitaVoiceLiveBar state={voice.state} speaking={voice.speaking} muted={voice.muted} seconds={voice.seconds} pricePerMinute={voice.pricePerMinute} onMute={voice.toggleMute} onEnd={() => { void voice.end(); }} />}
  </>;
  const discardRecording = () => { rec.cancel(); setText(baseTextRef.current); };

  useEffect(() => {
    const refresh = () => { void cache.invalidateQueries({ queryKey: ['rita-workspace-identity'] }); };
    window.addEventListener('realtyz:profile-saved', refresh);
    return () => window.removeEventListener('realtyz:profile-saved', refresh);
  }, [cache]);

  useEffect(() => {
    const onState = (e: Event) => {
      const d = (e as CustomEvent<{ scope: string; messages: MiniMsg[]; loading: boolean }>).detail;
      if (!scope || d?.scope !== scope) return;
      setMessages(d?.messages ?? []);
      setLoading(!!d?.loading);
    };
    if (demo) {
      // The demo keeps its chat here; spoken turns from the voice talk join it too.
      const onTurn = (e: Event) => { const d = (e as CustomEvent<{ role: string; content: string }>).detail; if (d?.content) setMessages(current => [...current, { role: d.role, content: d.content }]); };
      window.addEventListener('rita:voice-turn', onTurn);
      return () => window.removeEventListener('rita:voice-turn', onTurn);
    }
    window.addEventListener('rita:state', onState);
    window.dispatchEvent(new Event('rita:state-request'));
    return () => window.removeEventListener('rita:state', onState);
  }, [scope, demo]);
  // Sending or waiting scrolls to the bottom; Rita's new answer scrolls to its own first line.
  const seenCount = useRef(0);
  useEffect(() => {
    const box = listRef.current;
    if (!box) return;
    const last = messages.length - 1;
    const fresh = messages.length > seenCount.current && seenCount.current > 0 && messages[last]?.role === 'assistant';
    seenCount.current = messages.length;
    const el = fresh ? box.querySelector<HTMLElement>(`[data-rita-msg="${last}"]`) : null;
    if (el) box.scrollTo({ top: Math.max(0, el.offsetTop - box.offsetTop - 6), behavior: 'smooth' });
    else box.scrollTo({ top: box.scrollHeight });
  }, [messages, loading, chatHeight]);
  useEffect(() => { if (textareaRef.current) resizeRitaTextarea(textareaRef.current); }, [text]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const measure = () => {
      const inset = viewport ? Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height) : 0;
      setKeyboardInset(inset > 80 ? inset : 0);
    };
    measure();
    window.addEventListener('resize', measure);
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    return () => {
      window.removeEventListener('resize', measure);
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
    };
  }, []);

  // A dashboard tip with the Enter label lands in whichever of Rita's fields is on screen, ready to send.
  useEffect(() => {
    const onPrefill = (e: Event) => {
      const detail = (e as CustomEvent<{ text?: string; handled?: boolean }>).detail;
      const value = detail?.text;
      const root = rootRef.current;
      if (!value || !root || root.getClientRects().length === 0) return;
      if (detail) detail.handled = true;
      if (closed) setClosed(false);
      setText(value);
      window.setTimeout(() => { const t = textareaRef.current; if (t) { t.focus(); t.setSelectionRange(value.length, value.length); resizeRitaTextarea(t); } }, 0);
    };
    window.addEventListener('rita:prefill', onPrefill);
    return () => window.removeEventListener('rita:prefill', onPrefill);
  }, [closed]);
  const openFull = () => window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: true } }));
  const clearChat = (forget: boolean) => {
    setMessages([]);
    setChatHeight(null);
    window.dispatchEvent(new CustomEvent('rita:clear', { detail: { scope, forget } }));
  };
  const send = (preset?: string) => {
    const value = (preset ?? text).trim();
    if (!value || loading || !ready || rec.isBusy) return;
    if (demo) {
      const history = [...messages, { role: 'user', content: value }];
      setMessages([...history, { role: 'assistant', content: '' }]); setLoading(true); setText('');
      if (textareaRef.current) textareaRef.current.style.height = '';
      void askDemoRita(history, partial => setMessages([...history, { role: 'assistant', content: partial }]))
        .then(final => setMessages([...history, { role: 'assistant', content: final || 'לא הצלחתי לענות הפעם. נסו שוב.' }]))
        .catch((e: unknown) => { setMessages(history); toast.error(e instanceof Error ? e.message : 'ריטה לא זמינה כרגע'); })
        .finally(() => setLoading(false));
      return;
    }
    window.dispatchEvent(new CustomEvent('rita:send', { detail: { text: value, scope } }));
    if (composerOnly) window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: false } }));
    setText('');
    if (textareaRef.current) textareaRef.current.style.height = '';
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const action = ritaChatKeyAction({ key: event.key, metaKey: event.metaKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing });
    if (action === 'ignore') return;
    event.preventDefault();
    if (action === 'send') {
      send();
      return;
    }
    const textarea = event.currentTarget;
    textarea.setRangeText('\n', textarea.selectionStart, textarea.selectionEnd, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  };

  /** The tallest the conversation may grow: up to just under the top of the side menu. */
  const maxConversationHeight = () => {
    const root = rootRef.current;
    const sidebar = root?.closest('[data-sidebar="sidebar"]')?.getBoundingClientRect();
    const conversation = conversationRef.current?.getBoundingClientRect();
    if (!root || !sidebar) return 480;
    const rootRect = root.getBoundingClientRect();
    const chrome = rootRect.height - (closed ? 0 : conversation?.height ?? 0) + (closed ? 120 : 0);
    return Math.max(MIN_VISIBLE, Math.round(rootRect.bottom - sidebar.top - 24 - chrome));
  };
  const sidebarHalf = () => {
    const sidebar = rootRef.current?.closest('[data-sidebar="sidebar"]')?.getBoundingClientRect();
    return Math.max(MIN_VISIBLE, Math.min(maxConversationHeight(), Math.round((sidebar?.height ?? 640) / 2) - 120));
  };
  const applyStep = (step: Step) => {
    if (step === 'closed') { setClosed(true); return; }
    setClosed(false);
    setChatHeight(step === 'peek' ? MIN_VISIBLE : step === 'half' ? sidebarHalf() : maxConversationHeight());
  };
  /** Chat icon on the closed line: back to the first default size. */
  const openDefault = () => { setClosed(false); setChatHeight(null); stepRef.current = 1; };
  /** One tap on the handle: open up to 15px below the accessibility item of the menu, or close when already open that far. */
  const tapStep = () => {
    const root = rootRef.current; const sidebar = root?.closest('[data-sidebar="sidebar"]');
    const anchor = sidebar?.querySelector('[aria-label="פתיחת תפריט נגישות"]')?.getBoundingClientRect();
    if (!root || !anchor) { stepRef.current = (stepRef.current + 1) % STEPS.length; applyStep(STEPS[stepRef.current]); return; }
    const conversation = conversationRef.current?.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const chrome = rootRect.height - (closed ? 0 : conversation?.height ?? 0) + (closed ? 120 : 0);
    const target = Math.max(MIN_VISIBLE, Math.round(rootRect.bottom - anchor.bottom - 15 - chrome));
    if (!closed && Math.abs((conversation?.height ?? 0) - target) < 12) { setClosed(true); return; }
    setClosed(false); setChatHeight(target);
  };
  const nextStep = tapStep;
  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = closed ? 0 : conversationRef.current?.getBoundingClientRect().height ?? MIN_VISIBLE;
    const maxHeight = maxConversationHeight();
    let moved = false;
    const move = (pointer: PointerEvent) => {
      const raw = startHeight + startY - pointer.clientY;
      if (Math.abs(startY - pointer.clientY) > 4) moved = true;
      if (!moved) return;
      if (raw < CLOSE_BELOW) { setClosed(true); return; }
      setClosed(false);
      // Never a size that shows only the text field: at least one answer stays visible.
      setChatHeight(Math.round(Math.min(maxHeight, Math.max(MIN_VISIBLE, raw))));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!moved) nextStep();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const resizeWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); nextStep(); return; }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const currentHeight = closed ? 0 : conversationRef.current?.getBoundingClientRect().height ?? MIN_VISIBLE;
    const next = currentHeight + (event.key === 'ArrowUp' ? 40 : -40);
    if (next < CLOSE_BELOW) { setClosed(true); return; }
    setClosed(false);
    setChatHeight(Math.round(Math.min(maxConversationHeight(), Math.max(MIN_VISIBLE, next))));
  };


  // Ideas typed into the empty field: what Rita can do now for this broker's account.
  // Only the dashboard's field keeps the typed ideas; the side menu shows ready replies to Rita's question instead.
  const { shown: typedHint, full: fullHint } = useRitaHintPlaceholder(composerOnly && !inputFocused && !text);
  const hint = composerOnly ? typedHint : 'הודעה לריטה';
  // The Enter arrow turns the idea on screen into real text in the field, ready to edit and send.
  const applyHint = () => { const value = fullHint; if (!value) return; setText(value); window.setTimeout(() => { const t = textareaRef.current; if (t) { t.focus(); t.setSelectionRange(value.length, value.length); resizeRitaTextarea(t); } }, 0); };
  const lastMessage = messages[messages.length - 1];
  // Under Rita's opening hello (shown before any message) the ready replies are the first things brokers ask her for.
  const quickReplies = composerOnly || loading || text ? []
    : messages.length === 0 ? ['לקוח חדש', 'פרסום נכס', 'מה את יודעת?']
    : lastMessage?.role === 'assistant' ? ritaQuickReplies(lastMessage.content) : [];
  const quickRow = quickReplies.length > 0 && (
    <div className="flex flex-nowrap justify-start gap-1 overflow-x-auto px-1 pb-1.5 pt-1 [scrollbar-width:none]" aria-label="תשובות מוכנות">
      {/* Tight pills so the answers fit one line; they wrap only when there is truly no room. */}
      {quickReplies.map(reply => <button key={reply} type="button" onClick={() => send(reply)} style={{ fontSize: 13 }} className="whitespace-nowrap rounded-full border border-[hsl(var(--primary)/0.35)] bg-background px-2 py-1 font-medium text-[hsl(var(--primary))] transition-colors hover:bg-[hsl(var(--primary)/0.08)] active:scale-95">{reply}</button>)}
    </div>
  );
  const composerForm = (
      <form className={cn('flex shrink-0 items-end gap-2', !composerOnly && !closed && 'mt-2')} onSubmit={(event) => { event.preventDefault(); if (closed && text.trim()) setClosed(false); send(); }}>
      {/* Rita's face outside the field; while typing it steps aside so the field takes the whole width. */}
      {/* Once he has written to Rita here, her face is no longer needed beside the field. */}
      {/* The user's photo sits inside the field, at its start. */}
      <div className="flex min-w-0 flex-1 items-end gap-1 rounded-3xl border border-border bg-background ps-1.5 pe-1 focus-within:border-primary/50" onBlur={(event) => { const next = event.relatedTarget as HTMLElement | null; if (next && (event.currentTarget.contains(next) || next.closest('[data-radix-popper-content-wrapper]'))) return; setInputFocused(false); }}>
      {/* No profile photo in the field: while it is empty the start holds the attach button, once there is text the emoji button. */}
      {text.trim()
        ? <span className="mb-1 shrink-0"><ChatEmojiPicker onSelect={(emoji) => { setText(current => current + emoji); window.setTimeout(() => textareaRef.current?.focus(), 0); }} /></span>
        : <button type="button" onClick={() => fileRef.current?.click()} aria-label="צירוף קובץ" title="צירוף קובץ" className="mb-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-muted"><Paperclip className="h-5 w-5 text-[#54656f]/55" /></button>}
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(event) => setText(event.target.value)}
        readOnly={rec.isBusy}
        onInput={(event) => resizeRitaTextarea(event.currentTarget)}
        onKeyDown={handleKeyDown}
        onFocus={(event) => { setInputFocused(true); const textarea = event.currentTarget; window.setTimeout(() => textarea.scrollIntoView({ block: 'nearest' }), 300); }}
        aria-label="הודעה לריטה"
        placeholder={hint}
        rows={1}
        dir="auto" className="!min-h-11 max-h-40 min-w-0 flex-1 resize-none text-start overflow-y-auto border-0 bg-transparent px-1.5 py-3 text-sm text-foreground shadow-none outline-hidden placeholder:text-[hsl(var(--muted-foreground)/0.55)] placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap [field-sizing:fixed] focus:ring-0"
      />
      {composerOnly && !text && !inputFocused && fullHint && <button type="button" onClick={applyHint} aria-label="העברת ההצעה לשדה לעריכה ושליחה" title="לעריכה ושליחה" className="mb-2.5 flex h-6 shrink-0 items-center justify-center rounded-md border border-border bg-muted/60 px-1.5 text-muted-foreground shadow-[0_1px_0_hsl(var(--border))] hover:bg-muted hover:text-foreground active:translate-y-px"><CornerDownLeft className="h-3.5 w-3.5" /></button>}
      {/* Any file goes to Rita through her full window, where it is sent with the next message. */}
      <input ref={fileRef} type="file" multiple className="hidden" onChange={(event) => { const files = event.target.files; if (files?.length) window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: true, files: Array.from(files) } })); event.target.value = ''; }} />
      </div>
      {rec.isRecording || rec.isStarting ? (
        <DictationStopButton className="mb-1 !border-0 !bg-transparent !shadow-none" starting={rec.isStarting} onStop={() => { void rec.stop(); }} />
      ) : rec.isTranscribing ? (
        <span className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted" aria-label="מתמלל"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></span>
      ) : text.trim() ? (
        <span className="mb-1 flex shrink-0 items-center"><ChatSendButton type="submit" disabled={loading || !ready} pending={loading} className="h-10 w-10 shrink-0" aria-label="שליחה" /></span>
      ) : (
        <span className="mb-1 flex shrink-0 items-center gap-1">
          {voiceButton('h-10 w-10', 'h-5 w-5')}
          <Button type="button" size="icon" onClick={startRecording} className="h-10 w-10 shrink-0 rounded-full !bg-[#25d366] text-white hover:!bg-[#1ebe5b]" aria-label="דיבור לטקסט" title="דיבור לטקסט"><Mic className="!h-[27px] !w-[27px]" strokeWidth={2.2} /></Button>
        </span>
      )}
    </form>
  );
  if (composerOnly) return (
    <div ref={rootRef} dir="rtl" className="px-2 py-2" style={{ paddingBottom: 8 + (inputFocused ? keyboardInset : 0) }}>
      {demo && messages.length > 0 && <div className="max-h-40 space-y-1.5 overflow-y-auto px-1 pb-2 text-xs">{messages.slice(-4).map((m, i) => <p key={i} className={cn('w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2', m.role === 'user' ? 'mr-auto bg-[#d9fdd3] text-[#111b21]' : 'ml-auto bg-muted')}>{m.content || 'ריטה חושבת…'}</p>)}</div>}
      {voice.state !== 'idle' && <div ref={barsRef} className="space-y-1.5 pb-2">{inlineBars}</div>}
      {composerForm}
    </div>
  );
  return (
    <div ref={rootRef} dir="rtl" className="relative px-2 pb-2 pt-2" style={{ paddingBottom: 8 + (inputFocused ? keyboardInset : 0), paddingTop: closed ? 6 : undefined }}>
      {closed ? (
        /* Closed: the handle on the footer's divider line, then the open text field with Rita's face, dictation and the voice call. */
        <>
        <div className="relative h-1">
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="גרירה להגדלת שיחת ריטה"
            tabIndex={0}
            className="absolute inset-x-0 -top-3.5 z-30 mx-auto flex h-5 w-16 cursor-row-resize touch-none items-center justify-center"
            onPointerDown={startDrag}
            onKeyDown={resizeWithKeyboard}
          >
            <DragGrip />
          </div>
        </div>
        {/* During a voice talk its panel sits under the handle, so the handle stays on the divider line above it. */}
        {(voice.state !== 'idle') && <div className="space-y-1.5 pb-1 pt-3">{inlineBars}</div>}
        {composerForm}
        </>
      ) : <>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="גרירה להגדלת שיחת ריטה"
        title="לחיצה: פתיחה מלאה או סגירה, גרירה: שינוי גובה"
        tabIndex={0}
        className="absolute inset-x-0 -top-3.5 z-30 mx-auto flex h-5 w-16 cursor-row-resize touch-none items-center justify-center"
        onPointerDown={startDrag}
        onKeyDown={resizeWithKeyboard}
      >
        <DragGrip />
      </div>
      {/* Pinned header bar: the expand action sits at the near edge and the call
          and clear actions share the far edge. The bar is part of the panel flow,
          so scrolling the transcript below it never carries these actions away. */}
      {/* The expand action sits on the divider line itself, at its right end, centred on the line. */}
      <Button variant="ghost" size="icon" className="absolute right-2 top-[-16px] z-30 h-8 w-8 rounded-full border border-border bg-background p-0 text-muted-foreground shadow-sm hover:bg-muted hover:text-foreground" aria-label="הגדלת שיחה עם ריטה" title="מסך מלא" onClick={openFull}>
        <Maximize2 className="h-4 w-4" />
      </Button>
      {/* The clear action sits on the same divider line, at the opposite end from expand. */}
      {messages.length > 0 && <Button variant="ghost" size="icon" className="absolute left-2 top-[-16px] z-30 h-8 w-8 rounded-full border border-border bg-background p-0 text-muted-foreground shadow-sm hover:bg-accent hover:text-foreground" aria-label="איפוס ההיסטוריה של השיחה" title="איפוס השיחה" onClick={() => setConfirmClear(v => !v)}>
        <Eraser className="h-4 w-4" />
      </Button>}
      <div className="h-3 shrink-0" />

      {/* Clearing the chat: one short question, an optional V to make Rita forget it too, and one clear button. */}
      {confirmClear && <div role="group" aria-label="ניקוי הצ׳אט" className="mx-1 mb-1.5 space-y-2 rounded-xl border border-border px-3 py-2 text-sm" style={{ background: '#ffffff', color: '#0f172a' }}>
        <div className="flex items-center gap-2"><span className="min-w-0 flex-1 font-semibold" style={{ color: '#0f172a' }}>לנקות את הצ׳אט מהמסך?</span><button type="button" aria-label="ביטול" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => setConfirmClear(false)}><X className="h-4 w-4" /></button></div>
        <label className="flex cursor-pointer items-center gap-2 text-[13px]" style={{ color: '#0f172a' }}><Checkbox checked={forgetToo} onCheckedChange={value => setForgetToo(value === true)} />למחוק גם מהזיכרון של ריטה</label>
        <Button type="button" size="sm" className="h-8 w-full rounded-full text-sm font-bold text-white" style={{ background: 'hsl(var(--destructive))' }} onClick={() => { setConfirmClear(false); clearChat(forgetToo); setForgetToo(false); }}><Eraser className="h-4 w-4" />ניקוי</Button>
      </div>}
      <div ref={conversationRef} data-testid="rita-mini-conversation" className="flex min-h-0 flex-col overflow-hidden" style={chatHeight == null ? undefined : { height: chatHeight }}>
        <div ref={listRef} className={cn('space-y-2 overflow-y-auto px-1 pb-2 text-xs', chatHeight == null ? 'max-h-40' : 'min-h-0 flex-1')}>
          <div className="is-assistant group flex w-full items-start gap-2">
            <RitaAvatar className="mt-0.5 h-7 w-7 shrink-0" />
            <p className="chat-tail-right max-w-[78%] whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-xs text-foreground">{firstName ? `היי ${firstName}, מה עושים היום?` : RITA_CHAT_GREETING}</p>
          </div>
          {messages.map((message, index) => {
            const mine = message.role === 'user';
            return <div key={index} data-rita-msg={index} className={cn('group flex w-full max-w-[92%] items-start gap-2', mine ? 'is-user mr-auto flex-row-reverse' : 'is-assistant ml-auto')}>
              {mine ? <RitaUserAvatar className="mt-0.5 h-7 w-7 shrink-0 border border-border" /> : <RitaAvatar className="mt-0.5 h-7 w-7 shrink-0" />}
              {(() => { const parsed = mine ? { text: message.content, links: [] } : extractRitaActionLinks(message.content); return <div className="min-w-0"><p className={cn('whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-xs', mine ? 'chat-tail-left bg-[#d9fdd3] text-[#111b21]' : 'chat-tail-right bg-muted text-foreground')}>{parsed.text}</p>{parsed.links.map(link => <Button key={link.href} type="button" size="sm" variant="outline" className="mt-1.5 h-8 text-xs" data-primary-action="false" onClick={() => navigate(link.href)}>{link.label}</Button>)}</div>; })()}
            </div>;
          })}
          {loading && <div className="flex items-center gap-2"><RitaAvatar className="h-7 w-7" /><p className="animate-pulse text-muted-foreground">ריטה חושבת…</p></div>}
        </div>
        {/* Inside the measured chat area: the transcript gives up room, so the card is never pushed below the screen. */}
        {(voice.state !== 'idle') && <div ref={barsRef} className="shrink-0 space-y-1.5 pt-1">{inlineBars}</div>}
      </div>
      {quickRow}
      {composerForm}
      </>}
    </div>
  );
}
