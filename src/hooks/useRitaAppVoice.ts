import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { agorotToCredits } from '@/lib/credits';
import { bindRitaAppVoice, startRitaAppVoice } from '@/lib/ritaVoice.functions';

export type RitaVoiceState = 'idle' | 'confirm' | 'connecting' | 'live' | 'ending';
type Session = { endSession: () => Promise<void> };

/** Friendly Hebrew reason for a voice session that could not open. */
export function ritaVoiceErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/קרדיטים/.test(message)) return 'אין מספיק קרדיטים לשיחה קולית. אפשר לטעון את הארנק ולנסות שוב.';
  if (/Permission|NotAllowed|microphone|מיקרופון/i.test(message)) return 'צריך לאשר גישה למיקרופון בדפדפן כדי לדבר עם ריטה.';
  if (/ElevenLabs/.test(message)) return 'השיחה הקולית לא נפתחה: שירות הקול של ריטה אינו זמין כרגע.';
  if (/Unauthorized|התחברות/.test(message)) return 'יש להתחבר מחדש כדי לדבר עם ריטה.';
  return 'השיחה הקולית לא נפתחה בגלל תקלה זמנית. נסו שוב בעוד רגע.';
}

/**
 * Live two way voice conversation with Rita inside the app (WebRTC, not a phone call).
 * Every spoken turn is mirrored into the open Rita chat, so all channels share one history.
 */
export function useRitaAppVoice(scope: string | null) {
  const start = useServerFn(startRitaAppVoice);
  const bind = useServerFn(bindRitaAppVoice);
  const cache = useQueryClient();
  const [state, setState] = useState<RitaVoiceState>('idle');
  const [speaking, setSpeaking] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [pricePerMinute, setPricePerMinute] = useState<number | null>(null);
  const session = useRef<Session | null>(null);
  const timer = useRef<number | null>(null);
  const limit = useRef(0);
  const startedAt = useRef(0);

  const stopTimer = () => { if (timer.current) window.clearInterval(timer.current); timer.current = null; };
  useEffect(() => () => { stopTimer(); void session.current?.endSession(); }, []);

  const ask = useCallback(async () => {
    if (state !== 'idle') return;
    setState('confirm');
    const { data } = await supabase.from('action_pricing').select('price_agorot').eq('action_key', 'ai_call_minute').maybeSingle();
    setPricePerMinute(data ? agorotToCredits(Number(data.price_agorot)) : 0);
  }, [state]);

  const cancel = useCallback(() => setState(current => (current === 'confirm' ? 'idle' : current)), []);

  const finish = useCallback(() => {
    stopTimer();
    session.current = null;
    setSpeaking(false);
    const used = startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0;
    startedAt.current = 0;
    setState('idle');
    if (used > 0) {
      const minutes = Math.max(1, Math.ceil(used / 60));
      const cost = pricePerMinute != null ? ` · כ ${(minutes * pricePerMinute).toLocaleString('he-IL', { maximumFractionDigits: 2 })} קרדיטים` : '';
      toast.success(`השיחה עם ריטה הסתיימה · ${minutes} ${minutes === 1 ? 'דקה' : 'דקות'}${cost}`);
      // The provider reports the exact length a few seconds later; refresh the wallet then.
      window.setTimeout(() => { void cache.invalidateQueries({ queryKey: ['credit-wallet'] }); void cache.invalidateQueries({ queryKey: ['wallet-ledger'] }); }, 15000);
    }
  }, [cache, pricePerMinute]);

  const begin = useCallback(async () => {
    if (state !== 'confirm') return;
    setState('connecting');
    try {
      const opened = await start({ data: {} });
      limit.current = opened.max_seconds;
      const { VoiceConversation } = await import('@elevenlabs/client');
      const mirror = (role: 'user' | 'assistant', content: string) => {
        if (scope && content.trim()) window.dispatchEvent(new CustomEvent('rita:voice-turn', { detail: { scope, role, content: content.trim() } }));
      };
      session.current = await VoiceConversation.startSession({
        conversationToken: opened.token,
        connectionType: 'webrtc',
        dynamicVariables: opened.dynamic_variables,
        overrides: {
          agent: { firstMessage: opened.first_message },
          ...(opened.pronunciation.length ? { tts: { pronunciationDictionaryLocators: opened.pronunciation as never } } : {}),
        },
        onConnect: ({ conversationId }) => {
          startedAt.current = Date.now();
          setSeconds(0);
          setState('live');
          void bind({ data: { context_id: opened.context_id, conversation_id: conversationId } }).catch(() => undefined);
          timer.current = window.setInterval(() => {
            const elapsed = Math.round((Date.now() - startedAt.current) / 1000);
            setSeconds(elapsed);
            if (elapsed === limit.current - 30) toast.message('נשארו 30 שניות לפי יתרת הקרדיטים');
            if (elapsed >= limit.current) void session.current?.endSession();
          }, 1000);
        },
        onMessage: ({ message, source }) => mirror(source === 'user' ? 'user' : 'assistant', message),
        onModeChange: ({ mode }) => setSpeaking(mode === 'speaking'),
        onDisconnect: () => finish(),
        onError: (message) => { console.error('[rita-app-voice]', message); },
      });
    } catch (error) {
      session.current = null;
      setState('idle');
      toast.error(ritaVoiceErrorMessage(error));
    }
  }, [bind, finish, scope, start, state]);

  const end = useCallback(async () => {
    if (!session.current) { finish(); return; }
    setState('ending');
    await session.current.endSession().catch(() => undefined);
  }, [finish]);

  return { state, speaking, seconds, pricePerMinute, ask, cancel, begin, end };
}
