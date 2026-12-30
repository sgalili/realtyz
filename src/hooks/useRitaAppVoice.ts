import { allowedAudioContextConstructor, setCallAudioAllowed } from '@/lib/silentMode';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { agorotToCredits } from '@/lib/credits';
import { bindRitaAppVoice, startRitaAppVoice, startRitaDemoVoice } from '@/lib/ritaVoice.functions';

export type RitaVoiceState = 'idle' | 'confirm' | 'connecting' | 'live' | 'ending';
type Session = { endSession: () => Promise<void>; setMicMuted?: (muted: boolean) => void; setVolume?: (o: { volume: number }) => void };

/** Friendly Hebrew reason for a voice session that could not open. */
export function ritaVoiceErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/קרדיטים/.test(message)) return 'אין מספיק קרדיטים לשיחה קולית. אפשר לטעון את הארנק ולנסות שוב.';
  if (/Permission|NotAllowed|microphone|מיקרופון/i.test(message)) return 'צריך לאשר גישה למיקרופון בדפדפן כדי לדבר עם ריטה.';
  if (/ElevenLabs/.test(message)) return 'השיחה הקולית לא נפתחה: שירות הקול של ריטה אינו זמין כרגע.';
  if (/Unauthorized|התחברות/.test(message)) return 'יש להתחבר מחדש כדי לדבר עם ריטה.';
  return 'השיחה הקולית לא נפתחה בגלל תקלה זמנית. נסו שוב בעוד רגע.';
}

type Store = { state: RitaVoiceState; speaking: boolean; muted: boolean; seconds: number; pricePerMinute: number | null; inline: number };
// One voice call for the whole app: it lives outside any component, so closing the side menu or moving between pages
// never ends it. Only "סיום" (or the credit limit, or Rita) ends it.
const g = {
  store: { state: 'idle', speaking: false, muted: false, seconds: 0, pricePerMinute: null, inline: 0 } as Store,
  listeners: new Set<() => void>(),
  session: null as Session | null, timer: null as number | null, limit: 0, startedAt: 0, scope: null as string | null,
  onFinish: null as null | (() => void),
};
const set = (patch: Partial<Store>) => { g.store = { ...g.store, ...patch }; g.listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { g.listeners.add(l); return () => { g.listeners.delete(l); }; };
const snapshot = () => g.store;
const stopTimer = () => { if (g.timer) window.clearInterval(g.timer); g.timer = null; };

/**
 * Browsers only let a page play sound that starts inside a tap. The call opens after a server round trip, so the tap is
 * gone by then and the voice library falls back to a muted <audio>: the transcript arrives but nothing is heard.
 * Unlock audio inside the tap itself, and on the next tap unmute anything that was still started muted.
 */
let audioCtx: AudioContext | null = null;
function unlockAudio() {
  try {
    // The app's silent mode blocks every page AudioContext; the call the user started uses the real one.
    const Ctx = allowedAudioContextConstructor();
    if (Ctx) { audioCtx ??= new Ctx(); void audioCtx.resume().catch(() => undefined); const b = audioCtx.createBuffer(1, 1, 22050); const src = audioCtx.createBufferSource(); src.buffer = b; src.connect(audioCtx.destination); src.start(0); }
    const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=');
    void a.play().catch(() => undefined);
  } catch { /* nothing to unlock */ }
}
/**
 * The browser may still block the call's own <audio> element (it starts after the tap). Rita's voice is therefore also
 * routed through the AudioContext that was unlocked inside the tap, which stays allowed for the whole call. The element
 * is kept playing muted only to feed the stream (Chrome delivers WebRTC audio to WebAudio only while an element plays it).
 */
const routed = new WeakSet<HTMLAudioElement>();
const sources: MediaStreamAudioSourceNode[] = [];
function routeCallAudio(el: HTMLAudioElement) {
  if (routed.has(el) || !(el.srcObject instanceof MediaStream) || !el.srcObject.getAudioTracks().length) return;
  if (!audioCtx || audioCtx.state !== 'running') return;
  try {
    const node = audioCtx.createMediaStreamSource(el.srcObject);
    node.connect(audioCtx.destination);
    sources.push(node); routed.add(el);
    el.muted = true; void el.play().catch(() => undefined);
  } catch { /* the element keeps playing on its own */ }
}
/** AudioContexts the voice library opens itself (the websocket path) are resumed with ours. */
const libraryContexts = new Set<AudioContext>();
let audioWatch: MutationObserver | null = null;
function watchCallAudio() {
  if (audioWatch || typeof MutationObserver === 'undefined') return;
  audioWatch = new MutationObserver(() => document.querySelectorAll('audio').forEach(el => { if (el.srcObject) { routeCallAudio(el); if (!routed.has(el) && (el.paused || el.muted)) { el.muted = false; el.volume = 1; el.removeAttribute('muted'); void el.play().catch(() => undefined); } } }));
  audioWatch.observe(document.body, { childList: true, subtree: true });
}
function stopCallAudio() {
  setCallAudioAllowed(false);
  audioWatch?.disconnect(); audioWatch = null;
  for (const node of sources.splice(0)) { try { node.disconnect(); } catch { /* already gone */ } }
  libraryContexts.clear();
}
function unmuteMedia() {
  void audioCtx?.resume().catch(() => undefined);
  libraryContexts.forEach(ctx => { void ctx.resume().catch(() => undefined); });
  // Only live call streams (srcObject); recordings elsewhere on the page are left alone.
  document.querySelectorAll('audio').forEach(el => {
    if (!el.srcObject) return;
    routeCallAudio(el);
    if (!routed.has(el) && (el.muted || el.paused)) { el.muted = false; el.volume = 1; el.removeAttribute('muted'); void el.play().catch(() => undefined); }
  });
}
/** Notes every AudioContext opened while the call starts, so a blocked one can be resumed on the next tap. */
function trackLibraryContexts<T>(run: () => Promise<T>): Promise<T> {
  const Current = window.AudioContext;
  const Real = allowedAudioContextConstructor();
  if (!Current || !Real) return run();
  // The library opens its contexts from the real constructor while the call starts (silent mode would keep them suspended).
  const Tracked = class extends Real { constructor(options?: AudioContextOptions) { super(options); libraryContexts.add(this); } };
  window.AudioContext = Tracked as typeof AudioContext;
  return run().finally(() => { if (window.AudioContext === Tracked) window.AudioContext = Current; });
}
let tapUnmute: (() => void) | null = null;
const dropTapUnmute = () => { if (tapUnmute) document.removeEventListener('pointerdown', tapUnmute, true); tapUnmute = null; };

function finish() {
  // Links sent during the call join the open chat even when the live tool event did not arrive.
  if (g.scope) { const scope = g.scope; window.setTimeout(() => window.dispatchEvent(new CustomEvent('rita:voice-info', { detail: { scope } })), 800); }
  stopTimer();
  dropTapUnmute();
  stopCallAudio();
  g.session = null;
  const used = g.startedAt ? Math.round((Date.now() - g.startedAt) / 1000) : 0;
  g.startedAt = 0;
  const price = g.store.pricePerMinute;
  set({ state: 'idle', speaking: false, muted: false });
  if (used > 0) {
    const minutes = Math.max(1, Math.ceil(used / 60));
    const cost = price != null ? ` · כ ${(minutes * price).toLocaleString('he-IL', { maximumFractionDigits: 2 })} קרדיטים` : '';
    toast.success(`השיחה עם ריטה הסתיימה · ${minutes} ${minutes === 1 ? 'דקה' : 'דקות'}${cost}`);
    g.onFinish?.();
  }
}

/**
 * Live two way voice conversation with Rita inside the app (WebRTC, websocket as a fallback; not a phone call).
 * Every spoken turn is mirrored into the open Rita chat, so all channels share one history.
 * inline: this view shows the call itself (the side chat); while none does, a floating bar keeps it visible.
 */
export function useRitaAppVoice(scope: string | null, opts: { inline?: boolean; demo?: boolean } = {}) {
  const startPaid = useServerFn(startRitaAppVoice);
  const startDemo = useServerFn(startRitaDemoVoice);
  // In the demo there is no account and no price: the call opens straight away, short and free.
  const demoOwnerId = !!opts.demo;
  const start = useCallback((args: { data: Record<string, never> }) => demoOwnerId ? startDemo({ data: {}, headers: { 'x-demo-live': '1' } }) : startPaid(args), [demoOwnerId, startDemo, startPaid]);
  const bind = useServerFn(bindRitaAppVoice);
  const cache = useQueryClient();
  const store = useSyncExternalStore(subscribe, snapshot, snapshot);
  const inline = !!opts.inline;
  useEffect(() => {
    if (!inline) return;
    set({ inline: g.store.inline + 1 });
    return () => set({ inline: Math.max(0, g.store.inline - 1) });
  }, [inline]);
  useEffect(() => { if (scope) g.scope = scope; }, [scope]);
  g.onFinish = () => {
    // The provider reports the exact length a few seconds later; refresh the wallet then.
    window.setTimeout(() => { void cache.invalidateQueries({ queryKey: ['credit-wallet'] }); void cache.invalidateQueries({ queryKey: ['wallet-ledger'] }); }, 15000);
  };

  const beginRef = useRef<() => Promise<void>>(async () => undefined);
  const ask = useCallback(async () => {
    if (g.store.state !== 'idle') return;
    set({ state: 'confirm' });
    if (demoOwnerId) { void beginRef.current(); return; }
    const { data: rows } = await supabase.from('action_pricing').select('action_key,price_agorot').in('action_key', ['ai_voice_app_minute', 'ai_call_minute']);
    const data = rows?.find(r => r.action_key === 'ai_voice_app_minute') ?? rows?.find(r => r.action_key === 'ai_call_minute');
    set({ pricePerMinute: data ? agorotToCredits(Number(data.price_agorot)) : 0 });
  }, [demoOwnerId]);

  const cancel = useCallback(() => { if (g.store.state === 'confirm') set({ state: 'idle' }); }, []);

  const begin = useCallback(async () => {
    if (g.store.state !== 'confirm') return;
    if (scope) g.scope = scope;
    setCallAudioAllowed(true);
    unlockAudio();
    watchCallAudio();
    set({ state: 'connecting', muted: false });
    try {
      const opened = await start({ data: {} });
      g.limit = opened.max_seconds;
      const { VoiceConversation } = await import('@elevenlabs/client');
      const mirror = (role: 'user' | 'assistant', content: string) => {
        if (g.scope && content.trim()) window.dispatchEvent(new CustomEvent('rita:voice-turn', { detail: { scope: g.scope, role, content: content.trim() } }));
      };
      // Only the attempt that is in use may move the state: an abandoned WebRTC try must not end the websocket call.
      let attempt = 'webrtc';
      const options = (mine: string) => ({
        dynamicVariables: opened.dynamic_variables,
        overrides: {
          agent: { firstMessage: opened.first_message },
          ...(opened.pronunciation.length ? { tts: { pronunciationDictionaryLocators: opened.pronunciation as never } } : {}),
        },
        onConnect: ({ conversationId }: { conversationId: string }) => {
          if (attempt !== mine) return;
          g.startedAt = Date.now();
          set({ seconds: 0 });
          set({ state: 'live' });
          window.setTimeout(() => { g.session?.setVolume?.({ volume: 1 }); unmuteMedia(); }, 300);
          window.setTimeout(unmuteMedia, 1500);
          dropTapUnmute();
          tapUnmute = () => unmuteMedia();
          document.addEventListener('pointerdown', tapUnmute, true);
          if (!demoOwnerId && opened.context_id) void bind({ data: { context_id: opened.context_id, conversation_id: conversationId } }).catch(() => undefined);
          g.timer = window.setInterval(() => {
            const elapsed = Math.round((Date.now() - g.startedAt) / 1000);
            set({ seconds: elapsed });
            if (elapsed === g.limit - 30) toast.message(demoOwnerId ? 'נשארו 30 שניות לשיחת ההדגמה. אחרי הרשמה חינם אפשר להמשיך מתוך המערכת' : 'נשארו 30 שניות לפי יתרת הקרדיטים');
            if (elapsed >= g.limit) void g.session?.endSession();
          }, 1000);
        },
        onMessage: ({ message, source }: { message: string; source: string }) => mirror(source === 'user' ? 'user' : 'assistant', message),
        onModeChange: ({ mode }: { mode: string }) => set({ speaking: mode === 'speaking' }),
        // A link Rita sent during the call is already saved in the chat by the server; show it there right away.
        onAgentToolResponse: (event: { tool_name?: string; is_error?: boolean }) => {
          if (event?.tool_name !== 'send_whatsapp_info' || event?.is_error || !g.scope) return;
          window.setTimeout(() => { window.dispatchEvent(new CustomEvent('rita:voice-info', { detail: { scope: g.scope } })); }, 1200);
        },
        onDisconnect: () => { if (attempt === mine) finish(); },
        onError: (message: unknown) => { console.error('[rita-app-voice]', mine, message); },
      });
      // WebRTC first; if it does not connect within 12 seconds (some phones and networks block it), the same call over a websocket.
      const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('voice_timeout')), ms))]);
      const webrtc = trackLibraryContexts(() => VoiceConversation.startSession({ ...options('webrtc'), conversationToken: opened.token, connectionType: 'webrtc' } as never));
      try {
        g.session = await within(webrtc, 12000);
      } catch (first) {
        attempt = 'websocket';
        void webrtc.then(s => s.endSession()).catch(() => undefined);
        if (!opened.signed_url) throw first;
        console.warn('[rita-app-voice] webrtc did not connect, trying websocket', first);
        g.session = await within(trackLibraryContexts(() => VoiceConversation.startSession({ ...options('websocket'), signedUrl: opened.signed_url, connectionType: 'websocket' } as never)), 12000);
      }
    } catch (error) {
      g.session = null;
      stopCallAudio();
      set({ state: 'idle' });
      toast.error(ritaVoiceErrorMessage(error));
    }
  }, [bind, scope, start, demoOwnerId]);
  beginRef.current = begin;

  const toggleMute = useCallback(() => {
    const muted = !g.store.muted;
    g.session?.setMicMuted?.(muted);
    set({ muted });
  }, []);

  const end = useCallback(async () => {
    if (!g.session) { finish(); return; }
    set({ state: 'ending' });
    await g.session.endSession().catch(() => undefined);
  }, []);

  return { state: store.state, speaking: store.speaking, muted: store.muted, seconds: store.seconds, pricePerMinute: store.pricePerMinute, inlineShown: store.inline > 0, ask, cancel, begin, end, toggleMute };
}
