import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { encodeWav } from '@/lib/wavEncoder';

export type VoiceRecorderState = 'idle' | 'starting' | 'recording' | 'paused' | 'transcribing';

interface Options {
  /** Called with the clean transcript once transcription succeeds. */
  onTranscript?: (text: string) => void;
  onError?: (message: string) => void;
  /** Best-effort live text while speaking (browser speech preview, desktop only). */
  onInterim?: (text: string) => void;
  /** ISO-639-1 code, or 'auto' to let the model detect Hebrew/English. */
  language?: 'he' | 'en' | 'auto';
  /** Hard cap on recording length (seconds). */
  maxSeconds?: number;
  /** Enable the live speech preview through onInterim. */
  livePreview?: boolean;
}

/** Recordings shorter than this (in captured audio time) are rejected as too short. */
export const MIN_RECORDING_SECONDS = 0.5;

/** Maps server and client error codes to clear Hebrew messages. */
export function transcriptionErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'empty_recording': return 'לא נקלט שמע בהקלטה. בדקו שהמיקרופון פעיל ונסו שוב';
    case 'too_short': return 'ההקלטה קצרה מדי. דברו לפחות חצי שנייה ונסו שוב';
    case 'no_speech': return 'לא זוהה דיבור בהקלטה. דברו קרוב יותר למיקרופון ונסו שוב';
    case 'recording_too_large': return 'ההקלטה ארוכה מדי לשליחה. נסו הקלטה קצרה יותר';
    case 'invalid_recording': return 'לא הצלחנו לקרוא את ההקלטה. נסו להקליט שוב';
    case 'transcription_busy': return 'שירות התמלול עמוס כרגע. נסו שוב בעוד כמה שניות';
    case 'ai_credits_required': return 'התמלול אינו זמין כרגע בגלל מגבלת שימוש. נסו מאוחר יותר';
    case 'transcription_unavailable': return 'התמלול אינו זמין כרגע. נסו מאוחר יותר';
    case 'transcription_temporarily_unavailable': return 'יש תקלה זמנית בתמלול. נסו שוב בעוד רגע';
    case 'network': return 'אין חיבור יציב לרשת. בדקו את החיבור ונסו שוב';
    default: return 'התמלול לא הצליח הפעם. נסו שוב';
  }
}

type SpeechRec = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void; abort: () => void };

function createSpeechPreview(lang: string): SpeechRec | null {
  if (typeof window === 'undefined') return null;
  // Mobile browsers share one microphone; a parallel recognizer can starve the recording.
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return null;
  const Ctor = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
  if (!Ctor) return null;
  try {
    const rec = new Ctor();
    rec.lang = lang === 'en' ? 'en-US' : 'he-IL';
    rec.continuous = true;
    rec.interimResults = true;
    return rec;
  } catch { return null; }
}

function micErrorMessage(e: unknown): string {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'הגישה למיקרופון נחסמה. אשרו הרשאת מיקרופון בדפדפן ונסו שוב';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'לא נמצא מיקרופון פעיל במחשב';
  }
  if (name === 'NotReadableError') {
    return 'המיקרופון תפוס על ידי אפליקציה אחרת. סגרו אותה ונסו שוב';
  }
  if (!window.isSecureContext) {
    return 'הקלטה אפשרית רק בחיבור מאובטח (https)';
  }
  return 'לא ניתן לגשת למיקרופון. אשרו הרשאות בדפדפן';
}

/**
 * Global voice-to-text recorder.
 *
 * The recorder captures raw browser PCM and always encodes a complete 16 kHz
 * mono WAV. This avoids fragmented WebM/MP4 containers on Safari and Chromium.
 * The audio is transcribed through the `transcribe-audio` edge function and the
 * transcript is handed to `onTranscript` — never submitted anywhere.
 */
export function useVoiceRecorder({ onTranscript, onError, onInterim, language = 'auto', maxSeconds = 120, livePreview = false }: Options = {}) {
  const [state, setState] = useState<VoiceRecorderState>('idle');
  const [seconds, setSeconds] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const nodeRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const pcmRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef(44100);
  const pausedRef = useRef(false);
  const speechRef = useRef<SpeechRec | null>(null);

  const tickRef = useRef<number | null>(null);
  const startTimeoutRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const stateRef = useRef<VoiceRecorderState>('idle');
  const stopRef = useRef<() => Promise<string | null> | void>(() => {});

  const setBoth = useCallback((next: VoiceRecorderState) => { stateRef.current = next; setState(next); }, []);

  const stopSpeech = useCallback(() => {
    const rec = speechRef.current;
    speechRef.current = null;
    if (rec) { rec.onresult = null; rec.onend = null; rec.onerror = null; try { rec.abort(); } catch { /* noop */ } }
  }, []);

  const teardown = useCallback(() => {
    if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; }
    if (startTimeoutRef.current) { window.clearTimeout(startTimeoutRef.current); startTimeoutRef.current = null; }
    stopSpeech();
    try { nodeRef.current?.disconnect(); } catch { /* noop */ }
    try { sourceRef.current?.disconnect(); } catch { /* noop */ }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    const ctx = ctxRef.current;
    ctxRef.current = null;
    nodeRef.current = null;
    sourceRef.current = null;
    streamRef.current = null;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
  }, [stopSpeech]);

  useEffect(() => () => teardown(), [teardown]);

  const startTicker = useCallback(() => {
    if (tickRef.current) window.clearInterval(tickRef.current);
    tickRef.current = window.setInterval(() => {
      setSeconds((s) => {
        const next = s + 1;
        if (next >= maxSeconds) window.setTimeout(() => { void stopRef.current(); }, 0);
        return next;
      });
    }, 1000);
  }, [maxSeconds]);

  const startSpeech = useCallback(() => {
    if (!livePreview || !onInterim) return;
    const rec = createSpeechPreview(language);
    if (!rec) return;
    let committed = '';
    rec.onresult = (e) => {
      let interim = '';
      let finals = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals += `${r[0].transcript} `; else interim += r[0].transcript;
      }
      committed = finals;
      onInterim(`${committed}${interim}`.replace(/\s+/g, ' ').trim());
    };
    rec.onerror = () => { /* preview only; the real transcript still arrives */ };
    rec.onend = () => { if (speechRef.current === rec && stateRef.current === 'recording') { try { rec.start(); } catch { /* noop */ } } };
    speechRef.current = rec;
    try { rec.start(); } catch { speechRef.current = null; }
  }, [language, livePreview, onInterim]);

  const transcribe = useCallback(async (blob: Blob) => {
    setBoth('transcribing');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const out = typeof reader.result === 'string' ? reader.result : '';
          if (!out) reject(new Error('invalid_recording')); else resolve(out);
        };
        reader.onerror = () => reject(new Error('invalid_recording'));
        reader.onabort = () => reject(new Error('invalid_recording'));
        try { reader.readAsDataURL(blob); } catch { reject(new Error('invalid_recording')); }
      });
      const comma = dataUrl.indexOf(',');
      const payload = comma >= 0 ? dataUrl.slice(comma + 1) : '';
      if (!/^data:audio\//i.test(dataUrl) || payload.length < 64) throw new Error('invalid_recording');

      const invoke = () => supabase.functions.invoke('transcribe-audio', {
        body: { audio_data_url: dataUrl, mime_type: 'audio/wav', ...(language !== 'auto' ? { language } : {}) },
      });
      let { data, error } = await invoke();
      let code: string | null = null;
      const readCode = async (err: unknown) => {
        if (err instanceof FunctionsHttpError) {
          const detail = await err.context.json().catch(() => null) as { error?: string } | null;
          return detail?.error ?? 'unknown';
        }
        return 'network';
      };
      if (error) {
        code = await readCode(error);
        // One quiet retry for temporary load or network hiccups.
        if (code === 'transcription_busy' || code === 'transcription_temporarily_unavailable' || code === 'network') {
          await new Promise((r) => window.setTimeout(r, 1200));
          ({ data, error } = await invoke());
          code = error ? await readCode(error) : null;
        }
      }
      if (code) throw new Error(code);
      const text = String((data as { text?: string } | null)?.text ?? '').trim();
      if (!text) throw new Error('no_speech');
      onTranscript?.(text);
      return text;
    } catch (e) {
      onError?.(transcriptionErrorMessage(e instanceof Error ? e.message : null));
      return null;
    } finally {
      setBoth('idle');
      setSeconds(0);
    }
  }, [language, onError, onTranscript, setBoth]);

  const start = useCallback(async () => {
    if (stateRef.current !== 'idle') return;
    cancelledRef.current = false;
    pausedRef.current = false;
    pcmRef.current = [];

    if (!navigator.mediaDevices?.getUserMedia) {
      onError?.('הדפדפן הזה לא תומך בהקלטה קולית');
      return;
    }
    setBoth('starting');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      teardown();
      setBoth('idle');
      onError?.(micErrorMessage(e));
      return;
    }
    if (cancelledRef.current) { stream.getTracks().forEach((t) => t.stop()); setBoth('idle'); return; }
    streamRef.current = stream;

    try {
      const Ctx: typeof AudioContext = window.AudioContext
        ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) throw new Error('AudioContext unavailable');
      const ctx = new Ctx();
      ctxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      sampleRateRef.current = ctx.sampleRate;
      const source = ctx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const node = ctx.createScriptProcessor(4096, 1, 1);
      nodeRef.current = node;
      node.onaudioprocess = (e) => {
        if (cancelledRef.current) return;
        const data = e.inputBuffer.getChannelData(0);
        if (stateRef.current === 'starting') {
          // Show "recording" only once the microphone delivers real (non-zero) audio.
          let live = false;
          for (let i = 0; i < data.length; i += 16) { if (data[i] !== 0) { live = true; break; } }
          if (!live) return;
          if (startTimeoutRef.current) { window.clearTimeout(startTimeoutRef.current); startTimeoutRef.current = null; }
          setSeconds(0);
          setBoth('recording');
          startTicker();
          startSpeech();
        }
        if (pausedRef.current || stateRef.current !== 'recording') return;
        pcmRef.current.push(new Float32Array(data));
      };
      source.connect(node);
      node.connect(ctx.destination);
      startTimeoutRef.current = window.setTimeout(() => {
        if (stateRef.current !== 'starting') return;
        teardown();
        setBoth('idle');
        onError?.('המיקרופון לא התחיל לקלוט שמע. בדקו הרשאות ונסו שוב');
      }, 5000);
    } catch (e) {
      teardown();
      setBoth('idle');
      onError?.(micErrorMessage(e));
    }
  }, [onError, teardown, setBoth, startTicker, startSpeech]);

  const pause = useCallback(() => {
    if (stateRef.current !== 'recording') return;
    pausedRef.current = true;
    if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; }
    stopSpeech();
    setBoth('paused');
  }, [setBoth, stopSpeech]);

  const resume = useCallback(() => {
    if (stateRef.current !== 'paused') return;
    pausedRef.current = false;
    setBoth('recording');
    startTicker();
  }, [setBoth, startTicker]);

  const stop = useCallback(async () => {
    if (stateRef.current !== 'recording' && stateRef.current !== 'paused') return null;
    const chunks = pcmRef.current;
    pcmRef.current = [];
    const captured = chunks.reduce((n, c) => n + c.length, 0) / (sampleRateRef.current || 44100);
    teardown();

    if (cancelledRef.current) { setBoth('idle'); setSeconds(0); return null; }
    if (captured < MIN_RECORDING_SECONDS) {
      setBoth('idle');
      setSeconds(0);
      onError?.(transcriptionErrorMessage('too_short'));
      return null;
    }
    return transcribe(encodeWav(trimSilence(chunks), sampleRateRef.current));
  }, [teardown, transcribe, onError, setBoth]);

  useEffect(() => { stopRef.current = stop; }, [stop]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    pcmRef.current = [];
    teardown();
    setBoth('idle');
    setSeconds(0);
  }, [teardown, setBoth]);

  const toggle = useCallback(() => {
    if (stateRef.current === 'recording' || stateRef.current === 'paused') return stop();
    if (stateRef.current === 'idle') return start();
    return undefined;
  }, [start, stop]);

  return {
    state,
    seconds,
    isRecording: state === 'recording' || state === 'paused',
    isPaused: state === 'paused',
    isStarting: state === 'starting',
    isTranscribing: state === 'transcribing',
    isBusy: state !== 'idle',
    start,
    stop,
    pause,
    resume,
    cancel,
    toggle,
  };
}

/** Drops quiet chunks at the very start and end (keeping a short margin) to shrink uploads. */
function trimSilence(chunks: Float32Array[]): Float32Array[] {
  const loud = (c: Float32Array) => { let peak = 0; for (let i = 0; i < c.length; i += 8) { const v = Math.abs(c[i]); if (v > peak) peak = v; } return peak > 0.015; };
  let first = chunks.findIndex(loud);
  if (first < 0) return chunks;
  let last = chunks.length - 1;
  while (last > first && !loud(chunks[last])) last--;
  first = Math.max(0, first - 2);
  last = Math.min(chunks.length - 1, last + 3);
  return chunks.slice(first, last + 1);
}
