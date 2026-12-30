import { ChatEmojiPicker } from '@/components/chat/ChatEmojiPicker';
import { shortShareUrl } from '@/lib/shortShareLink';
import { Table } from '@/components/ui/table';
import { ChatDateDivider } from '@/components/inbox/ChatDateDivider';
import { formatChatTime, shouldShowChatDateDivider } from '@/lib/chatDateDividers';
import { useState, useRef, useEffect, useCallback, type KeyboardEvent } from 'react';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import { useQueryClient } from '@tanstack/react-query';
import { useRitaWorkspaceIdentity } from '@/hooks/useRitaWorkspaceIdentity';
import { invalidateLiveData } from '@/lib/liveSync';
import { useLocation } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { useAppMode } from '@/hooks/useAppMode';
import { RITA_PROMPTS, ritaWorkflow } from '@/lib/ritaPrompts';
import { useHomelyConnection } from '@/hooks/useHomelyConnection';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Database, X, FileText, Paperclip, Globe, MessageCircle, Share2, Copy, Trash2, Send, ArrowUp, Mic, Plus, Pause, Play, Loader2, Eraser } from 'lucide-react';
import { useRitaThreads } from '@/hooks/useRitaThreads';
import { RitaThreadsPanel } from '@/components/rita/RitaThreadsPanel';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useNavigate } from '@/lib/router-compat';
import { extractRitaActionLinks } from '@/lib/ritaChatPresentation';
import { toast } from 'sonner';
import { RitaAvatar } from '@/components/RitaAvatar';
import { RitaUserAvatar } from '@/components/rita/RitaUserAvatar';
import { MessageContent, MessageResponse } from '@/components/ai-elements/message';
import { PromptInput, PromptInputTextarea, PromptInputButton, PromptInputSubmit } from '@/components/ai-elements/prompt-input';
import { InputGroupAddon } from '@/components/ui/input-group';
import { DictationStopButton } from '@/components/ui/dictation-stop';
import { cn } from '@/lib/utils';
import { ritaChatKeyAction } from '@/lib/ritaChatKeys';
import { RITA_CHAT_GREETING, resizeRitaTextarea } from '@/lib/ritaChatPresentation';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { ChatSendButton } from '@/components/chat/ChatComposer';
import { useVisualViewportBox } from '@/hooks/useVisualViewportBox';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { openOfficialWhatsApp, sendViaOfficialWaba } from '@/lib/officialWa';
import { publicUrl } from '@/lib/publicUrl';
import { ADMIN_REPLY_PREFIX, ritaLiveLog, ritaLivePoll } from '@/lib/ritaLive';
import { mediaAckText, mediaKindOf } from '../../supabase/functions/_shared/ritaMediaAck';
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip,
  PieChart, Pie, Cell, CartesianGrid,
} from 'recharts';

/** Professional Hebrew fallback shown instead of any raw internal error. */
const GRACEFUL_FALLBACK_HE = 'לא הצלחתי לשלוף את הנתונים כרגע. אפשר לנסות שוב.';


const CHART_COLORS = [
  'hsl(var(--primary))',
  'hsl(var(--chart-2, 160 60% 45%))',
  'hsl(var(--gold, 48 96% 53%))',
  'hsl(var(--destructive))',
  'hsl(var(--accent-foreground))',
];

interface SourceTag {
  id: string;
  title: string;
  similarity: number;
  source?: string;
  source_type?: string | null;
  file_path?: string | null;
  source_url?: string | null;
}

interface ResearchSource {
  url: string;
  title?: string;
}

interface WebtivResult {
  id: string;
  title: string;
  price: number;
  city: string;
  rooms: number;
  sqm: number;
  floor: number;
  photo: string | null;
  agent: string | null;
  transaction_type: 'sale' | 'rent';
  source_url: string | null;
}

interface Attachment {
  name: string;
  mime: string;
  data_url: string;
  size: number;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  channel?: 'voice';
  created_at?: string;
  data?: any[];
  query?: string;
  type?: 'text' | 'data' | 'error';
  sources?: SourceTag[];
  research_sources?: ResearchSource[];
  webtiv_results?: WebtivResult[];
  attachments?: Array<{ name: string; mime: string }>;
  // When ai-agent auto-creates a lead this turn, we stash the recipient phone
  // so per-property "Send WhatsApp Offer" buttons know where to route.
  recipient_phone?: string | null;
}

// Hebrew translations for common SQL/aggregate column names returned by ai-agent
const COLUMN_HE: Record<string, string> = {
  total_leads: 'סך לקוחות',
  new_leads_count: 'לקוחות חדשים',
  active_leads: 'לקוחות פעילים',
  active_listings: 'נכסים פעילים',
  total_listings: 'סך נכסים',
  published_listings: 'נכסים שפורסמו',
  pending_listings: 'נכסים ממתינים',
  dominant_sentiment: 'סנטימנט שולט',
  sentiment: 'סנטימנט',
  avg_engagement: 'מעורבות ממוצעת',
  engagement_score: 'ציון מעורבות',
  loyalty_tier: 'דרגת נאמנות',
  full_name: 'שם מלא',
  phone_number: 'טלפון',
  city: 'עיר',
  status: 'סטטוס',
  lead_stage: 'שלב במשפך',
  deal_type: 'סוג עסקה',
  interest_tag: 'תחום עניין',
  property_title: 'שם הנכס',
  asking_price: 'מחיר מבוקש',
  created_at: 'נוצר ב',
  last_interaction_at: 'אינטראקציה אחרונה',
  count: 'כמות',
  total: 'סך הכל',
};
function translateColumn(key: string): string {
  return COLUMN_HE[key] ?? key.replace(/_/g, ' ');
}

// Detect if data can be charted
function isChartable(data: any[]): { type: 'bar' | 'pie'; labelKey: string; valueKey: string } | null {
  if (!data || data.length === 0 || data.length > 20) return null;
  const keys = Object.keys(data[0]);
  if (keys.length < 2) return null;
  const labelKey = keys.find(k => typeof data[0][k] === 'string');
  const valueKey = keys.find(k => typeof data[0][k] === 'number');
  if (!labelKey || !valueKey) return null;
  return { type: data.length <= 6 ? 'pie' : 'bar', labelKey, valueKey };
}

function InlineChart({ data, chartInfo }: { data: any[]; chartInfo: { type: 'bar' | 'pie'; labelKey: string; valueKey: string } }) {
  if (chartInfo.type === 'pie') {
    return (
      <div className="h-44 w-full mt-2">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey={chartInfo.valueKey} nameKey={chartInfo.labelKey}
              cx="50%" cy="50%" outerRadius={60} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
              labelLine={false} fontSize={10}>
              {data.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="h-40 w-full mt-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 60, right: 10, top: 5, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis type="number" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis type="category" dataKey={chartInfo.labelKey} tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} width={55} />
          <Tooltip />
          <Bar dataKey={chartInfo.valueKey} fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Voice-to-text hook using Web Speech API
function useVoiceInput(onResult: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const toggle = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error('הדפדפן לא תומך בזיהוי קולי');
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'he-IL';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) onResult(transcript);
      setIsListening(false);
    };
    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      if (event.error !== 'aborted') toast.error('שגיאה בזיהוי קולי: ' + event.error);
      setIsListening(false);
    };
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [isListening, onResult]);

  return { isListening, toggle };
}

const toMessages = (rows: { role: string; content: string; payload: unknown; created_at: string }[]) =>
  rows.map(r => ({ role: r.role, content: r.content, created_at: r.created_at, ...((r.payload as object) ?? {}) })) as any[];

export default function AiAgentDrawer() {
  const identity = useRitaWorkspaceIdentity();
  return <ScopedAiAgentDrawer key={identity.scope} identity={identity} />;
}

function ScopedAiAgentDrawer({ identity }: { identity: ReturnType<typeof useRitaWorkspaceIdentity> }) {
  const access = usePropertyPageAccess();
  const { connected: homelyConnected } = useHomelyConnection();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { scope, ownerId, gender, roles, ready, error: rolesError } = identity;
  const mounted = useRef(true);
  const [liveStarted, setLiveStarted] = useState(false);
  const lastAdminAt = useRef<string | undefined>(new Date().toISOString());
  const persistRef = useRef<(m: Message) => void>(() => {});
  useEffect(() => {
    if (!liveStarted || !user?.id) return;
    let stopped = false;
    const tick = async () => {
      const r = await ritaLivePoll(lastAdminAt.current, false);
      if (stopped || !r?.messages.length || !mounted.current) return;
      lastAdminAt.current = r.messages[r.messages.length - 1].created_at;
      const added = r.messages.map(m => ({ role: 'assistant', content: `**${ADMIN_REPLY_PREFIX}:** ${m.content}`, type: 'text', created_at: m.created_at }) as Message);
      setMessages(prev => [...prev, ...added]);
      added.forEach(m => persistRef.current(m));
    };
    const t = window.setInterval(tick, 5000);
    return () => { stopped = true; window.clearInterval(t); };
  }, [liveStarted, user?.id]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const rolesLoading = !ready;
  const { isPartnerMode } = useAppMode();
  const workflow = ritaWorkflow(roles, isPartnerMode);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const threads = useRitaThreads(user?.id, ownerId);
  const [showThreads, setShowThreads] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [readingFiles, setReadingFiles] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputWrapRef = useRef<HTMLFormElement>(null);
  const filePickRef = useRef<(files: FileList | null) => void>(() => {});
  const [composerFocused, setComposerFocused] = useState(false);

  // Allow opening from header button
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ expanded?: boolean; files?: File[] }>).detail;
      setExpanded(detail?.expanded === true);
      setOpen(true);
      if (detail?.files?.length) { const dt = new DataTransfer(); detail.files.forEach(f => dt.items.add(f)); window.setTimeout(() => filePickRef.current(dt.files), 0); }
    };
    window.addEventListener('open-ai-drawer', handler);
    return () => window.removeEventListener('open-ai-drawer', handler);
  }, []);
  const [expanded, setExpanded] = useState(false);
  const viewportBox = useVisualViewportBox(open, expanded);

  const onFilePick = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return;
    const arr = Array.from(files).slice(0, 6);
    arr.forEach((f) => {
      if (f.size > 18 * 1024 * 1024) {
        toast.error(`${f.name}: גדול מ-18MB`);
        return;
      }
      const reader = new FileReader();
      setReadingFiles((prev) => [...prev, f.name]);
      const done = () => setReadingFiles((prev) => { const i = prev.indexOf(f.name); return i < 0 ? prev : prev.filter((_, k) => k !== i); });
      reader.onerror = done;
      reader.onload = async () => {
        if (!mounted.current) return;
        // Phone screenshots are several MB each: shrink them so a batch of images reaches Rita quickly.
        const dataUrl = f.type.startsWith('image/') ? await shrinkImageDataUrl(String(reader.result || '')) : String(reader.result || '');
        done();
        if (!dataUrl) return;
        setPendingAttachments((prev) => [
          ...prev,
          { name: f.name, mime: dataUrl.match(/^data:([^;]+);/)?.[1] || f.type || 'application/octet-stream', data_url: dataUrl, size: f.size },
        ]);
      };
      reader.readAsDataURL(f);
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);
  filePickRef.current = onFilePick;

  // Only known-provenance turns from this account AND authorized workspace.
  useEffect(() => {
    if (!user?.id || !ownerId || !ready || historyLoaded) return;
    let cancelled = false;
    (async () => {
      const data = await threads.load();
      if (cancelled || !mounted.current) return;
      setMessages(toMessages(data));
      setHistoryLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [user?.id, ownerId, ready, historyLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Conversation switching: the latest opens by default; another, a new one, or a deleted one switch in place.
  const openThread = useCallback(async (id: string) => {
    setShowThreads(false); setConfirmClear(false);
    const rows = await threads.open(id);
    if (!mounted.current) return;
    setMessages(toMessages(rows)); setInput(''); setPendingAttachments([]);
  }, [threads]);
  const newThread = useCallback(() => {
    threads.startNew(); setShowThreads(false); setConfirmClear(false);
    setMessages([]); setInput(''); setPendingAttachments([]);
  }, [threads]);
  // Clears the screen and keeps the conversation: Rita still remembers it (earlier conversations are part of her memory).
  const clearKeepMemory = useCallback(() => {
    if (threads.supported) threads.startNew();
    setConfirmClear(false); setShowThreads(false);
    setMessages([]); setInput(''); setPendingAttachments([]);
  }, [threads]);
  const deleteThread = useCallback(async (id: string) => {
    const wasActive = threads.activeId === id;
    const { ok, next } = await threads.remove(id);
    if (!ok) { toast.error('מחיקת השיחה נכשלה'); return; }
    if (wasActive) { if (next) await openThread(next); else newThread(); setShowThreads(true); }
  }, [threads, openThread, newThread]);


  const persistMessage = useCallback(async (m: Message) => {
    if (!user?.id || !ownerId || !mounted.current) return;
    const { role, content, ...rest } = m;
    const threadId = await threads.ensure();
    await supabase.from('ai_drawer_history').insert([{
      user_id: user.id,
      workspace_owner_id: ownerId,
      role,
      content,
      payload: rest as any,
      ...(threadId ? { thread_id: threadId } : {}),
    } as any]);
    if (threadId) threads.touch(threadId, role, String(content ?? ''));
  }, [user?.id, ownerId, threads]);
  persistRef.current = persistMessage;

  const handleVoiceResult = useCallback((text: string) => {
    setInput(prev => (prev ? prev + ' ' + text : text));
  }, []);

  const voiceBaseRef = useRef('');
  const joinVoice = (base: string, add: string) => [base.trim(), add.trim()].filter(Boolean).join(' ');
  const rec = useVoiceRecorder({
    language: 'he',
    livePreview: true,
    onInterim: (live) => setInput(joinVoice(voiceBaseRef.current, live)),
    onTranscript: (spoken) => { setInput(joinVoice(voiceBaseRef.current, spoken)); window.setTimeout(() => inputWrapRef.current?.querySelector('textarea')?.focus(), 0); },
    onError: (message) => { setInput(voiceBaseRef.current); toast.error(message); },
  });
  const startRecording = () => { voiceBaseRef.current = input; void rec.start(); };
  const discardRecording = () => { rec.cancel(); setInput(voiceBaseRef.current); };
  void handleVoiceResult;

  useEffect(() => {
    const textarea = inputWrapRef.current?.querySelector('textarea');
    if (textarea) resizeRitaTextarea(textarea);
  }, [input]);

  // The composer is never focused automatically when the chat opens; the user
  // taps it themselves. Focus is only restored after their own actions (reset,
  // sending a message).

  const resetChat = useCallback(async () => {
    if (!user?.id || !ownerId) return;
    const ok = await threads.clear();
    setConfirmClear(false);
    if (!mounted.current) return;
    if (!ok) {
      toast.error('איפוס הצ׳אט נכשל');
      return;
    }
    setMessages([]);
    setInput('');
    setPendingAttachments([]);
  }, [user?.id, ownerId, threads]);

  const focusComposer = useCallback(() => {
    window.requestAnimationFrame(() => document.getElementById('rita-chat-input')?.focus());
  }, []);

  const conversationWrapRef = useRef<HTMLDivElement>(null);
  // A sent message scrolls to the bottom; Rita's answer scrolls to its own first line, however long it is.
  const scrollRef = useRef<HTMLDivElement>(null);
  const seenCount = useRef(0);
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const last = messages.length - 1;
    const grew = messages.length > seenCount.current;
    const first = seenCount.current === 0;
    seenCount.current = messages.length;
    window.requestAnimationFrame(() => {
      if (first || !grew || messages[last]?.role === 'user') { box.scrollTop = box.scrollHeight; return; }
      const el = box.querySelector<HTMLElement>(`[data-rita-msg="${last}"]`);
      if (el) box.scrollTo({ top: Math.max(0, el.offsetTop - 8), behavior: 'smooth' });
    });
  }, [messages]);
  useEffect(() => { if (isLoading) window.requestAnimationFrame(() => { const box = scrollRef.current; if (box) box.scrollTop = box.scrollHeight; }); }, [isLoading]);



  // Mint a share token via edge fn for a property card. Works for both local
  // listings (r.id looks like a UUID) and external Webtiv/Homely results
  // (we send an external_snapshot instead). Returns the public landing URL.
  const mintShareUrl = useCallback(async (r: WebtivResult, leadPhone: string | null): Promise<string> => {
    const isUuid = /^[0-9a-f-]{36}$/i.test(r.id);
    const payload: any = { lead_phone: leadPhone };
    if (isUuid) {
      payload.listing_id = r.id;
    } else {
      payload.external_snapshot = {
        property_title: r.title,
        asking_price: r.price,
        city: r.city,
        rooms: r.rooms,
        sqm: r.sqm,
        floor: r.floor,
        deal_type: r.transaction_type,
        media_photos: r.photo ? [r.photo] : [],
        source_url: r.source_url,
      };
    }
    const { data, error } = await supabase.functions.invoke('create-property-share', { body: payload });
    if (error) throw error;
    const token = (data as any)?.token;
    if (!token) throw new Error('לא התקבל טוקן שיתוף');
    // Always the short, tracked link.
    return shortShareUrl(publicUrl(`/share/property/${token}`), r.city ? `נכס ${r.city}` : 'נכס');
  }, []);

  const buildOfferMessage = useCallback((r: WebtivResult, shareUrl: string) => {
    const priceStr = r.price
      ? `₪${r.price.toLocaleString('he-IL')}${r.transaction_type === 'rent' ? '/חודש' : ''}`
      : 'לפרטים';
    return `שלום 👋
מצאתי עבורך נכס שאני חושב שיעניין אותך:

🏠 ${r.title}
📍 ${r.city || ''}${r.rooms ? ` · ${r.rooms} חד׳` : ''}${r.sqm ? ` · ${r.sqm} מ״ר` : ''}
💰 ${priceStr}

לצפייה מלאה עם תמונות ופרטים:
${shareUrl}

מוזמנ/ת להגיב כאן ואחזור אליך.`;
  }, []);

  const sendPropertyOffer = useCallback(async (r: WebtivResult, recipientPhone: string | null) => {
    const phone = (recipientPhone || '').replace(/\D/g, '');
    if (!phone) {
      toast.error('חסר מספר טלפון של הלקוח');
      return;
    }
    const normalized = phone.startsWith('972') ? phone
      : phone.startsWith('0') ? '972' + phone.slice(1) : phone;
    try {
      const shareUrl = await mintShareUrl(r, normalized);
      // Official Meta WBA gateway only — never a personal WhatsApp number.
      const res = await sendViaOfficialWaba({
        phone_number: normalized,
        message: buildOfferMessage(r, shareUrl),
      });
      if (!res.ok) throw new Error(res.error || 'שליחה בוואטסאפ של ריטה נכשלה');
      toast.success('ההצעה נשלחה מהמספר הרשמי');
    } catch (e: any) {
      toast.error(e?.message ?? 'שליחת ההצעה נכשלה');
    }
  }, [mintShareUrl, buildOfferMessage]);

  // Generic share: WhatsApp, SMS, or copyable landing-page link.
  const shareProperty = useCallback(async (
    r: WebtivResult,
    mode: 'whatsapp' | 'sms' | 'copy',
    recipientPhone: string | null,
  ) => {
    try {
      const phone = (recipientPhone || '').replace(/\D/g, '');
      const normalized = !phone ? null
        : phone.startsWith('972') ? phone
        : phone.startsWith('0') ? '972' + phone.slice(1) : phone;

      const shareUrl = await mintShareUrl(r, normalized);
      const text = buildOfferMessage(r, shareUrl);
      if (mode === 'whatsapp') {
        if (normalized) {
          const res = await sendViaOfficialWaba({ phone_number: normalized, message: text });
          if (!res.ok) throw new Error(res.error || 'שליחה בוואטסאפ של ריטה נכשלה');
          toast.success('נשלח מהמספר הרשמי');
        } else {
          await openOfficialWhatsApp(text);
        }
      } else if (mode === 'sms') {
        window.location.href = `sms:${normalized ?? ''}?&body=${encodeURIComponent(text)}`;
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast.success('הקישור הועתק');
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'יצירת קישור השיתוף נכשלה');
    }
  }, [mintShareUrl, buildOfferMessage]);



  const sendMessage = async (text: string) => {
    const hasFiles = pendingAttachments.length > 0;
    if ((!text.trim() && !hasFiles) || isLoading || !ready || !historyLoaded) return;

    const sentAttachments = pendingAttachments;
    const userMsg: Message = {
      role: 'user',
      created_at: new Date().toISOString(),
      content: text || (hasFiles ? `(נשלחו ${sentAttachments.length} קבצים לניתוח)` : ''),
      attachments: sentAttachments.map((a) => ({ name: a.name, mime: a.mime })),
    };
    setMessages(prev => [...prev, userMsg]);
    persistMessage(userMsg);
    setInput('');
    setPendingAttachments([]);
    setLiveStarted(true);
    // While a Super Admin handles this chat, Rita stays silent and the admin replies arrive by polling.
    if (await ritaLiveLog('user', userMsg.content, false) === 'human') return;
    setIsLoading(true);
    // A file gets an instant "received, checking" line from Rita before her full answer.
    if (hasFiles) setMessages(prev => [...prev, { role: 'assistant', created_at: new Date().toISOString(), content: mediaAckText(mediaKindOf(sentAttachments[0].mime), sentAttachments.length), type: 'text' }]);

    try {
      // JSON attachments are imported straight into the CRM (UPSERT/MERGE) before
      // the model answers, so the assistant reports real numbers, never a refusal.
      const jsonFiles = sentAttachments.filter(
        (a) => /json/i.test(a.mime) || /\.json$/i.test(a.name),
      );
      let importNote = '';
      for (const f of jsonFiles) {
        if (!mounted.current) return;
        try {
          const { data: imp, error: impErr } = await supabase.functions.invoke('crm-json-import', {
            body: { data_url: f.data_url },
          });
          if (impErr) throw impErr;
          if (imp?.summary) {
            importNote += `\n\n[דוח ייבוא ${f.name}]\n${imp.summary}`;
            invalidateLiveData(queryClient);
          } else if (imp?.message) {
            importNote += `\n\n[ייבוא ${f.name} נכשל] ${imp.message}`;
          }
        } catch (e: any) {
          importNote += `\n\n[ייבוא ${f.name} נכשל] ${e?.message ?? 'שגיאה'}`;
        }
      }

      if (!mounted.current) return;
      const chatMessages = [...messages, userMsg].map(m => ({
        role: m.role,
        content: m.content,
      }));
      if (importNote) {
        chatMessages[chatMessages.length - 1] = {
          ...chatMessages[chatMessages.length - 1],
          content:
            (chatMessages[chatMessages.length - 1].content || '') +
            importNote +
            '\n\n(הייבוא בוצע בהצלחה בפועל במסד הנתונים. סכם לבעל העסק את הדוח בעברית ואל תטען שהייבוא אינו נתמך.)',
        };
      }

      const { data, error } = await withRitaTimeout(supabase.functions.invoke('ai-agent', {
        body: {
          messages: chatMessages,
          expected_workspace_owner_id: ownerId,
          thread_id: threads.activeId ?? undefined,
          ui_mode: isPartnerMode ? 'partner' : 'core',
          attachments: sentAttachments
            .filter((a) => !jsonFiles.includes(a))
            .map((a) => ({ name: a.name, mime: a.mime, data_url: a.mime.startsWith('video/') ? '' : a.data_url })),
          // Web research is always available: the agent searches by itself whenever the question needs it.
        },
      }));


      if (!mounted.current) return;
      if (error) {
        throw new Error(error.message || 'שגיאה בקריאה ל-AI');
      }

      // Quick actions the AI executed (notes / reminders / contacts) must show
      // up instantly on Today's Tasks and in the CRM.
      if (Array.isArray(data?.actions_executed) && data.actions_executed.some((r: any) => r?.ok)) {
        invalidateLiveData(queryClient);
        void queryClient.invalidateQueries({ queryKey: ['buyer-search'] });
      }

      let assistantMsg: Message;
      if (data?.error) {
        // Raw backend errors stay in the console for debugging only.
        console.error('[ai-agent] tool failure:', data.error);
        assistantMsg = { role: 'assistant', content: GRACEFUL_FALLBACK_HE, type: 'text' };
      } else if (data?.type === 'data') {
        assistantMsg = {
          role: 'assistant',
          content: data.explanation || 'הנה התוצאות:',
          data: data.data,
          query: data.query,
          type: 'data',
          sources: data.sources ?? [],
          research_sources: data.research_sources ?? [],
          webtiv_results: data.webtiv_results ?? [],
          recipient_phone: data.created_lead?.phone_number ?? data.recipient_phone ?? null,
        };
      } else {
        assistantMsg = {
          role: 'assistant',
          content: data?.content || data?.explanation || 'לא הצלחתי לעבד את הבקשה',
          type: 'text',
          sources: data?.sources ?? [],
          research_sources: data?.research_sources ?? [],
          webtiv_results: data?.webtiv_results ?? [],
          recipient_phone: data?.created_lead?.phone_number ?? data?.recipient_phone ?? null,
        };
      }
      assistantMsg.created_at = new Date().toISOString();
      setMessages(prev => [...prev, assistantMsg]);
      persistMessage(assistantMsg);
      void ritaLiveLog('assistant', assistantMsg.content, false);
    } catch (e) {
      if (!mounted.current) return;
      console.error('AI Agent error:', e);
      const slow = e instanceof Error && e.message === RITA_SLOW;
      // A long batch may still finish on the server: refresh the lists so created cards appear.
      if (slow) { invalidateLiveData(queryClient); void queryClient.invalidateQueries({ queryKey: ['buyer-search'] }); }
      const errMsg: Message = {
        role: 'assistant',
        created_at: new Date().toISOString(),
        content: slow ? 'זה לוקח לי יותר מהרגיל. מה שהתחלתי ממשיך ברקע: בדקו את רשימת הלקוחות בעוד דקה, ואם משהו חסר שלחו לי שוב רק אותו.' : GRACEFUL_FALLBACK_HE,
        type: 'text',
      };
      setMessages(prev => [...prev, errMsg]);
      persistMessage(errMsg);
    } finally {
      if (mounted.current) {
        setIsLoading(false);
        focusComposer();
      }
    }
  };


  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const action = ritaChatKeyAction({ key: event.key, metaKey: event.metaKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing });
    if (action === 'ignore') return;
    event.preventDefault();
    if (action === 'send') {
      event.currentTarget.form?.requestSubmit();
      return;
    }
    const textarea = event.currentTarget;
    textarea.setRangeText('\n', textarea.selectionStart, textarea.selectionEnd, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // Sidebar mini chat shares this exact conversation, persona and tools.
  const sendRef = useRef<(text: string) => void>(() => {});
  sendRef.current = (text: string) => { void sendMessage(text); };
  useEffect(() => {
    const onSend = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string; scope?: string }>).detail;
      if (!scope || detail?.scope !== scope) return;
      const text = String(detail?.text ?? '').trim();
      if (text) sendRef.current(text);
    };
    window.addEventListener('rita:send', onSend);
    return () => window.removeEventListener('rita:send', onSend);
  }, [scope]);
  // A link from Rita's WhatsApp (?rita=...) opens her chat here and asks that question once, so the answer arrives as cards.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const ask = url.searchParams.get('rita')?.trim();
    if (!ask) return;
    url.searchParams.delete('rita');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    setOpen(true);
    const t = window.setTimeout(() => sendRef.current(ask.slice(0, 1000)), 900);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    const publish = () => window.dispatchEvent(new CustomEvent('rita:state', { detail: {
      scope,
      loading: isLoading,
      messages: messages.slice(-6).map((m) => ({ role: m.role, content: String(m.content ?? '') })),
    } }));
    publish();
    window.addEventListener('rita:state-request', publish);
    return () => window.removeEventListener('rita:state-request', publish);
  }, [messages, isLoading, scope]);
  // In-app voice turns join this same conversation and its saved history, marked as spoken.
  useEffect(() => {
    const onVoice = (event: Event) => {
      const detail = (event as CustomEvent<{ scope?: string; role?: string; content?: string }>).detail;
      if (!scope || detail?.scope !== scope || !detail.content) return;
      const turn = { role: detail.role === 'user' ? 'user' : 'assistant', content: detail.content, created_at: new Date().toISOString(), channel: 'voice' } as Message;
      setMessages(prev => [...prev, turn]);
      void persistRef.current?.(turn);
    };
    window.addEventListener('rita:voice-turn', onVoice);
    return () => window.removeEventListener('rita:voice-turn', onVoice);
  }, [scope]);
  // Links Rita sent during an in-app voice call are saved by the server; they join the open chat once, without saving again.
  const shownVoiceInfo = useRef(new Set<string>());
  useEffect(() => {
    const onInfo = async (event: Event) => {
      const detail = (event as CustomEvent<{ scope?: string }>).detail;
      if (!scope || detail?.scope !== scope || !user?.id || !ownerId) return;
      const { data } = await (supabase.from('ai_drawer_history') as any).select('id, content, created_at')
        .eq('user_id', user.id).eq('workspace_owner_id', ownerId).eq('payload->>source', 'voice_info')
        .gte('created_at', new Date(Date.now() - 5 * 60_000).toISOString()).order('created_at', { ascending: true });
      const fresh = ((data ?? []) as { id: string; content: string; created_at: string }[]).filter(row => !shownVoiceInfo.current.has(row.id));
      if (!fresh.length) return;
      fresh.forEach(row => shownVoiceInfo.current.add(row.id));
      setMessages(prev => [...prev, ...fresh.map(row => ({ role: 'assistant', content: row.content, created_at: row.created_at, channel: 'voice' } as Message))]);
    };
    window.addEventListener('rita:voice-info', onInfo);
    return () => window.removeEventListener('rita:voice-info', onInfo);
  }, [scope, user?.id, ownerId]);
  // Sidebar mini chat "clear" button resets this same conversation.
  useEffect(() => {
    const onClear = (event: Event) => {
      const detail = (event as CustomEvent<{ scope?: string; forget?: boolean }>).detail;
      if (!scope || detail?.scope !== scope) return;
      if (detail.forget === false) clearKeepMemory(); else void resetChat();
    };
    window.addEventListener('rita:clear', onClear);
    return () => window.removeEventListener('rita:clear', onClear);
  }, [resetChat, clearKeepMemory, scope]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {/* Trigger is in AppLayout header */}
      <SheetContent
        side="left"
        style={viewportBox}
        closeAriaLabel="סגירת ריטה"
        closeClassName="left-3 right-auto top-3 z-20"
        className={expanded ? "flex left-2 right-2 w-auto max-w-none flex-col overflow-hidden rounded-2xl p-0 sm:left-8 sm:right-8 lg:left-[15vw] lg:right-[15vw]" : "flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden p-0 sm:max-w-md"}
        dir="rtl"
      >
        <div className="relative flex min-h-14 shrink-0 items-center gap-1 border-b bg-background py-2 pe-12 ps-3">
          <RitaAvatar className="h-9 w-9 shrink-0" />
          <SheetTitle className="line-clamp-2 min-w-0 flex-1 text-right text-[15px] font-semibold leading-tight text-foreground">ריטה</SheetTitle>
          <div className="flex shrink-0 items-center gap-0.5">
            {messages.length > 0 && <Button type="button" variant="ghost" size="icon" aria-label="מחיקת הצ׳אט" title="מחיקת הצ׳אט" aria-expanded={confirmClear} onClick={() => { setConfirmClear(v => !v); setShowThreads(false); }} className={cn('h-8 w-8 text-muted-foreground', confirmClear && 'bg-muted text-foreground')}><Eraser className="h-4 w-4" /></Button>}
          </div>
        </div>

        {showThreads && <RitaThreadsPanel threads={threads.list} activeId={threads.activeId} onOpen={id => void openThread(id)} onRename={(id, title) => void threads.rename(id, title)} onDelete={id => void deleteThread(id)} />}
        {/* Deleting the chat clears the screen; the broker chooses whether Rita keeps the conversation in her memory. */}
        {confirmClear && <div className="shrink-0 space-y-2 border-b bg-destructive/5 px-3 py-2.5" role="group" aria-label="מחיקת הצ׳אט">
          <div className="flex items-center gap-2">
            <Eraser className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
            <span className="flex-1 text-sm font-semibold">למחוק את הצ׳אט מהמסך?</span>
            <button type="button" aria-label="ביטול" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => setConfirmClear(false)}><X className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={clearKeepMemory} className="rounded-xl border border-border bg-background px-2 py-2 text-sm font-semibold hover:bg-accent">לשמור בזיכרון של ריטה</button>
            <button type="button" onClick={() => void resetChat()} className="rounded-xl px-2 py-2 text-sm font-semibold text-white" style={{ background: 'hsl(var(--destructive))' }}>למחוק גם מהזיכרון</button>
          </div>
        </div>}
        {/* Messages */}
        <div ref={conversationWrapRef} className="flex min-h-0 flex-1 flex-col">
        <div ref={scrollRef} role="log" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="flex flex-col gap-3 px-4 py-3">
            <div className="is-assistant group flex w-full items-start gap-2">
              <RitaAvatar className="mt-0.5 h-7 w-7 shrink-0" />
              <MessageContent className="max-w-[78%] rounded-lg bg-muted px-3 py-2 text-xs font-normal">{RITA_CHAT_GREETING}</MessageContent>
            </div>
            {messages.length === 0 && !rolesLoading && !rolesError && <div className="flex flex-wrap gap-2 py-2" aria-label="שאלות לריטה">
              {RITA_PROMPTS[workflow].map(({ label, prompt }) => <Button
                key={label} type="button" variant="outline" disabled={isLoading}
                className="h-auto min-h-10 max-w-full whitespace-normal rounded-md px-3 py-2 text-base"
                onClick={() => void sendMessage(prompt)}>{label}</Button>)}
            </div>}

          {messages.map((msg, i) => {
            const mine = msg.role === 'user';
            return <div key={i} data-rita-msg={i}>{shouldShowChatDateDivider(msg.created_at, i > 0 ? messages[i - 1]?.created_at : null) && <ChatDateDivider date={msg.created_at} />}<div className={cn('group flex w-full max-w-[92%] items-start gap-2', mine ? 'is-user mr-auto flex-row-reverse' : 'is-assistant ml-auto')}>
              {mine ? <RitaUserAvatar className="mt-0.5 h-7 w-7 shrink-0 border border-border" /> : <RitaAvatar className="mt-0.5 h-7 w-7 shrink-0" />}
              <MessageContent className={cn('rounded-lg px-3 py-2 text-xs', mine ? 'chat-tail-left !bg-[#d9fdd3] !text-[#111b21]' : msg.type === 'error' ? 'chat-tail-right bg-muted text-destructive' : 'chat-tail-right bg-muted text-foreground')}>
                  {(() => { const parsed = mine ? { text: String(msg.content ?? ''), links: [] } : extractRitaActionLinks(String(msg.content ?? '')); return <><MessageResponse className="leading-relaxed">{parsed.text}</MessageResponse>{parsed.links.map(link => <Button key={link.href} type="button" size="sm" variant="outline" className="mt-2 h-8 text-xs" data-primary-action="false" onClick={() => navigate(link.href)}>{link.label}</Button>)}</>; })()}

                {msg.data && Array.isArray(msg.data) && msg.data.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {(() => {
                      const chartInfo = isChartable(msg.data!);
                      if (chartInfo) return <InlineChart data={msg.data!} chartInfo={chartInfo} />;
                      return null;
                    })()}

                    <div className="overflow-x-auto max-h-48 rounded-lg border border-border/50 bg-background">
                      <Table className="w-full text-[15px]">
                        <thead>
                          <tr className="bg-muted/50">
                            {Object.keys(msg.data[0]).slice(0, 5).map(key => (
                              <th key={key} className="px-2 py-1.5 text-right font-medium text-muted-foreground whitespace-nowrap">{translateColumn(key)}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {msg.data.slice(0, 10).map((row: any, ri: number) => (
                            <tr key={ri} className="border-t border-border/30">
                              {Object.keys(row).slice(0, 5).map(key => (
                                <td key={key} className="px-2 py-1 whitespace-nowrap truncate max-w-[120px]">
                                  {row[key]?.toString() ?? '-'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                      {msg.data.length > 10 && (
                        <p className="text-[14px] text-muted-foreground text-center py-1">+ {msg.data.length - 10} שורות נוספות</p>
                      )}
                    </div>

                    {msg.query && (
                      <details className="text-[14px]">
                        <summary className="cursor-pointer text-muted-foreground hover:text-foreground flex items-center gap-1">
                          <Database className="h-2.5 w-2.5" /> הצג שאילתה
                        </summary>
                        <pre className="mt-1 p-2 rounded bg-background border border-border/50 overflow-x-auto font-mono" dir="ltr">
                          {msg.query}
                        </pre>
                      </details>
                    )}
                  </div>
                )}

                {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-border/30 space-y-2">
                    <p className="text-[14px] text-muted-foreground flex items-center gap-1">
                      <FileText className="h-2.5 w-2.5" />
                      מקורות מבסיס הידע:
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {msg.sources.map((src) => {
                        const isAudio = src.source_type === 'audio';
                        const isVideo = src.source_type === 'video';
                        // Resolve a playable/openable URL:
                        //  1. external URL captured in source_metadata.source_url (YouTube, Drive, etc)
                        //  2. storage path in the `knowledge-files` bucket via public URL
                        let resolvedUrl: string | null = src.source_url ?? null;
                        if (!resolvedUrl && src.file_path) {
                          resolvedUrl = supabase.storage
                            .from('knowledge-files')
                            .getPublicUrl(src.file_path).data.publicUrl ?? null;
                        }
                        const label = src.title || 'מקור';
                        const title = `${src.source ?? 'Reference'} · דמיון: ${(src.similarity * 100).toFixed(0)}%`;
                        if (isAudio && resolvedUrl) {
                          return (
                            <div
                              key={src.id}
                              className="w-full flex items-center gap-2 text-[14px] px-2 py-1 rounded-md bg-primary/10 border border-primary/20"
                              title={title}
                            >
                              <FileText className="h-2.5 w-2.5 text-primary shrink-0" />
                              <span className="truncate max-w-[140px] text-primary">{label}</span>
                              <audio src={resolvedUrl} controls preload="none" className="h-7 flex-1 min-w-0" />
                            </div>
                          );
                        }
                        const commonCls =
                          'inline-flex items-center gap-1 text-[14px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors max-w-[220px]';
                        if (resolvedUrl) {
                          return (
                            <a
                              key={src.id}
                              href={resolvedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={commonCls}
                              title={title}
                            >
                              <FileText className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">
                                {isVideo ? '▶ ' : ''}{label}
                              </span>
                            </a>
                          );
                        }
                        return (
                          <button
                            key={src.id}
                            type="button"
                            onClick={() => { setOpen(false); navigate('/knowledge'); }}
                            className={commonCls}
                            title={title}
                          >
                            <FileText className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {msg.role === 'assistant' && msg.research_sources && msg.research_sources.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-border/30">
                    <p className="text-[14px] text-muted-foreground mb-1.5 flex items-center gap-1">
                      <Globe className="h-2.5 w-2.5" /> מקורות מחקר חי:
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {msg.research_sources.slice(0, 8).map((rs, ri) => (
                        <a
                          key={ri}
                          href={rs.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[14px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors max-w-[200px]"
                          title={rs.url}
                        >
                          <Globe className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">{rs.title || rs.url}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {homelyConnected && msg.role === 'assistant' && msg.webtiv_results && msg.webtiv_results.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-border/30">
                    <p className="text-[14px] text-muted-foreground mb-2 flex items-center gap-1">
                      <Globe className="h-2.5 w-2.5" />
                      תוצאות חיות מהשוק (Homely / Webtiv2):
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {msg.webtiv_results.slice(0, 6).map((r) => {
                        const priceStr = r.price
                          ? `₪${r.price.toLocaleString('he-IL')}${r.transaction_type === 'rent' ? '/חודש' : ''}`
                          : '—';
                        const isLocal = /^[0-9a-f-]{36}$/i.test(r.id);
                        const openDetails = () => {
                          if (isLocal && access.properties) {
                            setOpen(false);
                            navigate(`/properties/${r.id}`);
                          } else if (r.source_url) {
                            window.open(r.source_url, '_blank', 'width=1200,height=800,noopener,noreferrer');
                          } else {
                            toast.info('אין עמוד נכס זמין למקור הזה');
                          }
                        };
                        return (
                          <div key={r.id} className="rounded-lg border border-border/60 bg-background overflow-hidden">
                            <button
                              type="button"
                              onClick={openDetails}
                              className="block w-full text-right hover:opacity-90 transition-opacity"
                              title="פתח דף נכס מלא"
                            >
                              {r.photo ? (
                                <img
                                  src={r.photo}
                                  alt={r.title}
                                  loading="lazy"
                                  className="w-full h-20 object-cover"
                                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                                />
                              ) : (
                                <div className="w-full h-20 bg-muted flex items-center justify-center text-[14px] text-muted-foreground">אין תמונה</div>
                              )}
                            </button>
                            <div className="p-1.5 space-y-1">
                              <button
                                type="button"
                                onClick={openDetails}
                                className="block w-full text-right text-[14px] font-semibold leading-tight line-clamp-2 hover:text-primary transition-colors"
                              >
                                {r.title}
                              </button>
                              <p className="text-[14px] text-primary font-bold tabular-nums">{priceStr}</p>
                              <p className="text-[13px] text-muted-foreground">
                                {[r.rooms ? `${r.rooms} חד׳` : '', r.sqm ? `${r.sqm} מ״ר` : '', r.city].filter(Boolean).join(' · ')}
                              </p>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="w-full h-7 mt-1 gap-1 text-[14px]"
                                    title="שתף נכס עם ליד"
                                  >
                                    <Share2 className="h-3.5 w-3.5" />
                                    שתף
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="text-[14px]">
                                  <DropdownMenuItem onClick={() => shareProperty(r, 'whatsapp', msg.recipient_phone ?? null)}>
                                    <MessageCircle className="h-4 w-4 me-2" /> שליחה ב-WhatsApp
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => shareProperty(r, 'sms', msg.recipient_phone ?? null)}>
                                    <Send className="h-4 w-4 me-2" /> שליחה ב-SMS
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => shareProperty(r, 'copy', msg.recipient_phone ?? null)}>
                                    <Copy className="h-4 w-4 me-2" /> העתק קישור
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              {msg.recipient_phone && (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="w-full h-7 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[14px]"
                                  onClick={() => sendPropertyOffer(r, msg.recipient_phone ?? null)}
                                  title="שלח הצעת נכס ב-WhatsApp"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  שלח ב-WhatsApp
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}

                    </div>
                  </div>
                )}



                {msg.created_at && <time className="mt-2 block text-left text-[10px] opacity-70">{formatChatTime(msg.created_at)}</time>}
                {msg.role === 'user' && msg.attachments && msg.attachments.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {msg.attachments.map((a, ai) => (
                      <span key={ai} className="inline-flex items-center gap-1 text-[14px] px-2 py-0.5 rounded-full bg-white/15 border border-white/20">
                        <Paperclip className="h-2.5 w-2.5" />
                        <span className="truncate max-w-[140px]">{a.name}</span>
                      </span>
                    ))}
                  </div>
                )}
              </MessageContent>
            </div></div>;
          })}

          {isLoading && (
            <div className="flex items-center gap-2">
              <RitaAvatar className="h-7 w-7" />
              <Shimmer className="text-[16px]">ריטה חושבת...</Shimmer>
            </div>
          )}
          </div>
        </div>
        </div>


        {/* Quick-Actions pill bar removed by design — suggestions live in the
            empty-state topic list at the top of the transcript only. */}

        {/* Attachments preview */}
        {(pendingAttachments.length > 0 || readingFiles.length > 0) && (
          <div className="px-4 pt-2 flex flex-wrap gap-1.5 border-t">
            {readingFiles.map((name, ri) => (
              <span key={`reading-${ri}`} role="status" aria-label={`מעלה ${name}`} className="inline-flex items-center gap-1 text-[14px] px-2 py-0.5 rounded-full bg-muted border border-border text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                <span className="truncate max-w-[140px]">{name}</span>
              </span>
            ))}
            {pendingAttachments.map((a, ai) => (
              <span key={ai} className="inline-flex items-center gap-1 text-[14px] px-2 py-0.5 rounded-full bg-muted border border-border">
                <Paperclip className="h-2.5 w-2.5" />
                <span className="truncate max-w-[140px]">{a.name}</span>
                <button type="button" aria-label={`הסרת ${a.name}`} onClick={() => setPendingAttachments((p) => p.filter((_, i) => i !== ai))} className="hover:text-destructive">
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="shrink-0 border-t px-3 py-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => onFilePick(e.target.files)}
          />
          {/* The same composer as the side menu chat: the user's photo inside a thin field, then the microphone or the send button. */}
          <form ref={inputWrapRef} className="flex shrink-0 items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (!input.trim() && !pendingAttachments.length) return; void sendMessage(input); const textarea = inputWrapRef.current?.querySelector('textarea'); if (textarea) textarea.style.height = ''; }}>
            <div className="flex min-w-0 flex-1 items-end gap-1 rounded-3xl border border-border bg-background ps-1.5 pe-1 focus-within:border-primary/50" onFocus={() => setComposerFocused(true)} onBlur={(event) => { const next = event.relatedTarget as HTMLElement | null; if (next && (event.currentTarget.contains(next) || next.closest('[data-radix-popper-content-wrapper]'))) return; setComposerFocused(false); }}>
              {/* No profile photo: an empty field starts with the attach button, a field with text with the emoji button. */}
              {input.trim()
                ? <span className="mb-1 shrink-0"><ChatEmojiPicker onSelect={(emoji) => { setInput(current => current + emoji); window.setTimeout(() => (document.getElementById('rita-chat-input') as HTMLTextAreaElement | null)?.focus(), 0); }} /></span>
                : <button type="button" onClick={() => fileInputRef.current?.click()} aria-label="צירוף קובץ" title="צירוף קובץ" className="mb-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-muted"><Paperclip className="h-5 w-5 text-[#54656f]/55" /></button>}
              <textarea
                id="rita-chat-input"
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                readOnly={rec.isBusy}
                onInput={(event) => resizeRitaTextarea(event.currentTarget)}
                onKeyDown={handleInputKeyDown}
                onFocus={(event) => {
                  const sheet = event.currentTarget.closest<HTMLElement>('[role="dialog"]');
                  const reset = () => { if (sheet && sheet.scrollTop) sheet.scrollTop = 0; };
                  reset(); window.setTimeout(reset, 150); window.setTimeout(reset, 400);
                }}
                aria-label="הודעה לריטה"
                className="!min-h-11 max-h-32 min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-1.5 py-3 text-sm text-foreground shadow-none outline-hidden [field-sizing:fixed] focus:ring-0"
                disabled={isLoading}
              />
            </div>
            {rec.isRecording || rec.isStarting ? (
              <DictationStopButton className="mb-1" starting={rec.isStarting} onStop={() => { void rec.stop(); }} />
            ) : rec.isTranscribing ? (
              <span className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted" aria-label="מתמלל"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></span>
            ) : input.trim() || pendingAttachments.length > 0 ? (
              <span className="mb-1 flex shrink-0 items-center gap-1"><Button type="button" variant="ghost" size="icon" onClick={startRecording} disabled={isLoading} className="h-9 w-9 rounded-full text-muted-foreground hover:bg-muted" aria-label="הוספה בדיבור לטקסט" title="דיבור"><Mic className="h-5 w-5" /></Button><ChatSendButton type="submit" disabled={isLoading} pending={isLoading} className="h-10 w-10 shrink-0" aria-label="שליחה" /></span>
            ) : (
              <Button type="button" size="icon" onClick={startRecording} disabled={isLoading} className="mb-1 h-9 w-9 shrink-0 rounded-full !bg-[#25d366] text-white hover:!bg-[#1ebe5b]" aria-label="הקלטה קולית" title="הקלטה קולית"><Mic className="h-4 w-4" /></Button>
            )}
          </form>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const RITA_SLOW = 'rita_slow';
/** Rita never spins forever: after 100 seconds the chat answers, while the server may still finish. */
function withRitaTimeout<T>(work: Promise<T>, ms = 100_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(RITA_SLOW)), ms);
    work.then(value => { window.clearTimeout(timer); resolve(value); }, error => { window.clearTimeout(timer); reject(error); });
  });
}

/** Longest side up to 1600px as JPEG; falls back to the original on any failure. */
async function shrinkImageDataUrl(dataUrl: string, max = 1600): Promise<string> {
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('image')); img.src = dataUrl; });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/jpeg', 0.82);
    return out.length < dataUrl.length ? out : dataUrl;
  } catch { return dataUrl; }
}
