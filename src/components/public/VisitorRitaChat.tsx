import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { DragGrip } from '@/components/ui/drag-grip';
import { useChat } from '@ai-sdk/react';
import { ChatDateDivider } from '@/components/inbox/ChatDateDivider';
import { formatChatTime, shouldShowChatDateDivider } from '@/lib/chatDateDividers';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useStickToBottomContext } from 'use-stick-to-bottom';
import { ArrowUp, Maximize2, Trash2, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InputGroupAddon } from '@/components/ui/input-group';
import { RitaAvatar } from '@/components/RitaAvatar';
import { Conversation, ConversationContent, ConversationScrollButton } from '@/components/ai-elements/conversation';
import { MessageContent, MessageResponse } from '@/components/ai-elements/message';
import { PromptInput, PromptInputTextarea, PromptInputSubmit } from '@/components/ai-elements/prompt-input';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { ritaChatKeyAction } from '@/lib/ritaChatKeys';
import { RITA_CHAT_GREETING, resizeRitaTextarea } from '@/lib/ritaChatPresentation';
import { RitaUserAvatar } from '@/components/rita/RitaUserAvatar';
import { ADMIN_REPLY_PREFIX, ritaLiveLog, ritaLivePoll, type LiveMode } from '@/lib/ritaLive';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { BROKER_VISITOR_GREETING, brokerVisitorEntryLinks, visitorChatScope } from '@/lib/visitorChatScope';

// Keeps the newest bubble visible: scrolls the transcript to its bottom whenever a message is added or grows.
function AutoStickBottom({ trigger }: { trigger: unknown }) {
  const { scrollToBottom } = useStickToBottomContext();
  useEffect(() => { scrollToBottom(); }, [trigger, scrollToBottom]);
  return null;
}
function visitorMessageDate(message: UIMessage): string | null {
  const direct = (message as UIMessage & { createdAt?: string | Date }).createdAt;
  const metadata = message.metadata && typeof message.metadata === 'object' ? message.metadata as Record<string, unknown> : {};
  const value = direct ?? metadata.createdAt;
  return typeof value === 'string' ? value : value instanceof Date ? value.toISOString() : null;
}

function readHistory(key: string): UIMessage[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(data) ? data.filter(m => typeof m.id === 'string' && ['user', 'assistant'].includes(m.role) && Array.isArray(m.parts)).slice(-24) : [];
  } catch { return []; }
}

/** `dialogOnly` opens Rita's full chat window directly (no sidebar), closing via `onClose`. */
export function VisitorRitaChat({ dialogOnly = false, onClose }: { dialogOnly?: boolean; onClose?: () => void } = {}) {
  const brokersOnly = useBrokersOnly();
  const scope = visitorChatScope(brokersOnly ? 'brokers_only' : 'full_marketplace');
  return <VisitorRitaConversation key={scope} brokersOnly={brokersOnly} scope={scope} dialogOnly={dialogOnly} onClose={onClose} />;
}

function VisitorRitaConversation({ brokersOnly, scope, dialogOnly, onClose }: { brokersOnly: boolean; scope: string; dialogOnly: boolean; onClose?: () => void }) {
  const [expanded, setExpandedState] = useState(dialogOnly);
  const setExpanded = (open: boolean) => { setExpandedState(open); if (!open && dialogOnly) onClose?.(); };
  // PromptInputTextarea does not forward refs, so reach the textarea through the wrapper instead.
  const inputWrapRef = useRef<HTMLDivElement>(null);
  const getTextarea = () => inputWrapRef.current?.querySelector('textarea') ?? null;
  const transport = useMemo(() => new DefaultChatTransport({
    api: `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/visitor-rita`,
    headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    prepareSendMessagesRequest: ({ messages }) => ({ body: { presentation: brokersOnly ? 'brokers_only' : 'full_marketplace', messages: messages.slice(-24).map(m => ({ id: m.id, role: m.role, parts: m.parts.filter(p => p.type === 'text').map(p => ({ type: 'text', text: p.text })) })) } }),
  }), [brokersOnly]);
  const [initial, setInitial] = useState<UIMessage[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const { messages, sendMessage, status, error, stop, setMessages } = useChat({ id: scope, messages: initial, transport,
    onFinish: ({ message }) => {
      const t = message.parts.map(p => p.type === 'text' ? p.text : '').join('');
      const createdAt = new Date().toISOString();
      setMessages(current => current.map(item => item.id === message.id ? { ...item, metadata: { ...(item.metadata && typeof item.metadata === 'object' ? item.metadata : {}), createdAt } } : item));
      if (t) void ritaLiveLog('assistant', t, true, scope);
    } });
  // A Super Admin may take over the chat: poll for their replies and stop calling Rita while they handle it.
  const modeRef = useRef<LiveMode>('ai');
  const lastAdminAt = useRef<string | undefined>(undefined);
  const [liveStarted, setLiveStarted] = useState(initial.length > 0);
  useEffect(() => {
    const history = readHistory(scope);
    setInitial(history);
    setMessages(history);
    setLiveStarted(history.length > 0);
    setHistoryReady(true);
  }, [scope, setMessages]);
  useEffect(() => {
    if (!liveStarted) return;
    let stopped = false;
    const tick = async () => {
      const r = await ritaLivePoll(lastAdminAt.current, true, scope);
      if (stopped || !r) return;
      modeRef.current = r.mode;
      if (r.messages.length) {
        lastAdminAt.current = r.messages[r.messages.length - 1].created_at;
        setMessages(prev => [...prev, ...r.messages.filter(m => !prev.some(p => p.id === `admin-${m.id}`)).map(m => ({ id: `admin-${m.id}`, role: 'assistant' as const, metadata: { createdAt: m.created_at }, parts: [{ type: 'text' as const, text: `**${ADMIN_REPLY_PREFIX}:** ${m.content}` }] }))]);
      }
    };
    void tick();
    const t = window.setInterval(tick, 5000);
    return () => { stopped = true; window.clearInterval(t); };
  }, [liveStarted, setMessages, scope]);
  const submitText = async (text: string) => {
    setLiveStarted(true);
    const mode = await ritaLiveLog('user', text, true, scope);
    modeRef.current = mode;
    if (mode === 'human') { setMessages(prev => [...prev, { id: `u-${Date.now()}`, role: 'user', metadata: { createdAt: new Date().toISOString() }, parts: [{ type: 'text', text }] }]); return; }
    void sendMessage({ text, metadata: { createdAt: new Date().toISOString() } });
  };
  const busy = status === 'submitted' || status === 'streaming';
  useEffect(() => {
    if (!historyReady) return;
    try { localStorage.setItem(scope, JSON.stringify(messages.slice(-24))); } catch { /* unavailable storage does not block chat */ }
    const el = getTextarea();
    if (el && !el.value) el.style.height = '';
  }, [messages, busy, historyReady, scope]);
  // Enter adds a new line; Command/Ctrl + Enter sends.
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const action = ritaChatKeyAction({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing });
    if (action === 'ignore') return;
    e.preventDefault();
    const el = e.currentTarget;
    if (action === 'send') {
      const form = el.form;
      const submit = form?.querySelector('button[type="submit"]') as HTMLButtonElement | null;
      if (submit?.disabled) return;
      form?.requestSubmit();
      return;
    }
    el.setRangeText('\n', el.selectionStart, el.selectionEnd, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  // Dragging the top divider grows the transcript upward until just below the sign-up/sign-in buttons.
  const convRef = useRef<HTMLDivElement>(null);
  const [chatHeight, setChatHeight] = useState<number | null>(null);
  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const conv = convRef.current;
    if (!conv) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = conv.getBoundingClientRect().height;
    const authBottom = document.querySelector('[data-visitor-auth-actions]')?.getBoundingClientRect().bottom ?? 0;
    const maxH = startH + Math.max(0, conv.getBoundingClientRect().top - authBottom - 24);
    const move = (ev: PointerEvent) => setChatHeight(Math.round(Math.min(maxH, Math.max(120, startH + startY - ev.clientY))));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const sized = !expanded && chatHeight != null;
  const content = <div className="flex min-h-0 flex-1 flex-col gap-2" dir="rtl">
    <div ref={convRef} className={expanded ? 'flex min-h-0 flex-1 flex-col' : 'flex min-h-0 flex-col'} style={sized ? { height: chatHeight } : undefined}>
    <Conversation className={expanded || sized ? 'min-h-0 flex-1' : 'max-h-48 min-h-0'}>
      <ConversationContent className="gap-3 px-2 py-2" scrollClassName={expanded || sized ? undefined : 'max-h-48'}>
        <div className="is-assistant group flex w-full items-start gap-2"><RitaAvatar className="mt-0.5 h-7 w-7 shrink-0" /><MessageContent className="max-w-[78%] rounded-lg bg-muted px-3 py-2 text-xs font-normal">{brokersOnly ? BROKER_VISITOR_GREETING : RITA_CHAT_GREETING}</MessageContent></div>
        {messages.map((message, index) => {
          const mine = message.role === 'user';
          const timestamp = visitorMessageDate(message);
          const previousTimestamp = index > 0 ? visitorMessageDate(messages[index - 1]!) : null;
          return <div key={message.id}>{shouldShowChatDateDivider(timestamp, previousTimestamp) && <ChatDateDivider date={timestamp} />}<div className={cn('group flex w-full max-w-[92%] items-start gap-2', mine ? 'is-user mr-auto flex-row-reverse' : 'is-assistant ml-auto')}>
            {mine
              ? <RitaUserAvatar className="mt-0.5 h-7 w-7 shrink-0 border border-border" />
              : <RitaAvatar className="mt-0.5 h-7 w-7 shrink-0" />}
            <MessageContent className="rounded-lg bg-muted px-3 py-2 text-xs group-[.is-user]:ml-0 group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground">{message.parts.map((part, i) => part.type === 'text' ? brokersOnly && !mine ? <div key={i}><MessageResponse className="[&_p]:whitespace-pre-line">{part.text}</MessageResponse><BrokerVisitorNextSteps text={part.text} /></div> : <MessageResponse key={i}>{part.text}</MessageResponse> : null)}{timestamp && <time className="mt-1 block text-left text-[10px] opacity-70">{formatChatTime(timestamp)}</time>}</MessageContent>
          </div></div>;
        })}
        {status === 'submitted' && <Shimmer>ריטה חושבת…</Shimmer>}
      </ConversationContent>
      <ConversationScrollButton />
      <AutoStickBottom trigger={messages} />
    </Conversation>
    </div>
    {error && <p role="alert" className="px-2 text-sm text-destructive">{error.message || 'ריטה אינה זמינה כרגע. נסו שוב מאוחר יותר.'}</p>}
    <div ref={inputWrapRef}><PromptInput onSubmit={({ text }) => { if (!text.trim() || busy) return; void submitText(text.trim().slice(0, 3000)); const el = getTextarea(); if (el) el.style.height = ''; }} className="rounded-lg">
      <PromptInputTextarea placeholder="איך אוכל לעזור?" aria-label="הודעה לריטה" rows={1} className="!min-h-10 max-h-32 resize-none overflow-y-auto py-2 text-xs [field-sizing:fixed]" onKeyDown={handleKeyDown} onInput={e => resizeRitaTextarea(e.currentTarget)} onFocus={e => { const t = e.currentTarget; window.setTimeout(() => t.scrollIntoView({ block: 'nearest' }), 300); }} />
      <InputGroupAddon align="inline-end" className="self-end px-2 pb-1.5">
        <PromptInputSubmit status={status} onStop={stop} aria-label={busy ? 'עצירת תשובה' : 'שליחה לריטה'}>{busy ? <Square className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}</PromptInputSubmit>
      </InputGroupAddon>
    </PromptInput></div>
  </div>;
  return <>
    {!dialogOnly && <div className="relative border-t border-border px-3 pb-2 pt-3">
      {!expanded && <div role="separator" aria-orientation="horizontal" aria-label="גרירה להגדלת שיחת ריטה" className="absolute inset-x-0 -top-2.5 z-10 flex h-5 cursor-row-resize touch-none items-center justify-center" onPointerDown={startDrag}><DragGrip /></div>}
      {/* Actions sit on the divider line itself: expand on the far right edge, reset on the far left edge. */}
      {!expanded && <div className="pointer-events-none absolute inset-x-0 -top-4 z-20 flex h-8 items-center justify-between">
        <Button variant="ghost" size="icon" className="pointer-events-auto h-8 w-8 rounded-none bg-background" aria-label="הגדלת שיחה עם ריטה" onClick={() => setExpanded(true)}><Maximize2 className="h-4 w-4" /></Button>
        {messages.length > 0 && <Button variant="ghost" size="icon" className="pointer-events-auto h-8 w-8 rounded-none bg-background" aria-label="איפוס שיחת ריטה" disabled={busy} onClick={() => { if (window.confirm('למחוק את שיחת ריטה שנשמרה בדפדפן?')) setMessages([]); }}><Trash2 className="h-4 w-4" /></Button>}
      </div>}
      {!expanded && content}
    </div>}
    <Dialog open={expanded} onOpenChange={setExpanded}><DialogContent className="flex h-[85dvh] max-w-2xl flex-col" dir="rtl">{messages.length > 0 && <Button variant="ghost" size="icon" className="absolute end-3 top-3 z-50 h-8 w-8" aria-label="איפוס שיחת ריטה" disabled={busy} onClick={() => { if (window.confirm('למחוק את שיחת ריטה שנשמרה בדפדפן?')) setMessages([]); }}><Trash2 className="h-4 w-4" /></Button>}<DialogHeader><DialogTitle className="flex items-center gap-3"><RitaAvatar className="h-10 w-10" />ריטה</DialogTitle><DialogDescription>נעים להכיר</DialogDescription></DialogHeader>{expanded && content}</DialogContent></Dialog>
  </>;
}

/** Keep approved next steps usable even when streaming Markdown omits relative anchors. */
function BrokerVisitorNextSteps({ text }: { text: string }) {
  const links = Array.from(brokerVisitorEntryLinks(text).matchAll(/\[([^\]\n]+)\]\((https:\/\/toraff\.co\.il\/(?:auth\?mode=(?:signup|login)|demo\/broker\/properties))\)/g));
  return <div className="flex flex-wrap gap-2">{links.map(match => {
    const label = match[1];
    const href = match[2];
    if (!label || !href) return null;
    return <Button key={href} asChild variant="link" className="h-auto min-h-9 px-0 text-sm"><a href={href}>{label}</a></Button>;
  })}</div>;
}
