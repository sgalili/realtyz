import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Pause, Play, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ChatSendButton } from './ChatComposer';
import { cn } from '@/lib/utils';

type Phase = 'idle' | 'starting' | 'recording' | 'paused' | 'review';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * A voice message the way the official WhatsApp app records it. The green mic starts recording and the whole
 * composer row becomes the recorder: a red square stops, two bars pause, a running timer shows the length and the
 * send button sends at any moment, even mid recording. After a stop the recording can be played, deleted (back to a
 * fresh mic) or sent. Sending hands the File to the chat (onRecorded) and then runs its own send (onSend).
 */
export function ChatAudioButton({ hasContent, pending, disabled, onRecorded, onSend, className }: { hasContent: boolean; pending: boolean; disabled?: boolean; onRecorded: (file: File) => void; onSend: () => void; className?: string }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const [review, setReview] = useState<{ file: File; url: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const failed = useRef(false);
  const afterStop = useRef<'review' | 'send' | 'discard'>('review');
  const sendWhenReady = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const mounted = useRef(true);
  const callbacks = useRef({ onRecorded, onSend });
  callbacks.current = { onRecorded, onSend };

  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false;
    if (recorder.current && recorder.current.state !== 'inactive') { afterStop.current = 'discard'; recorder.current.stop(); }
    stream.current?.getTracks().forEach(track => track.stop());
  }; }, []);
  // The timer runs only while recording, so a pause holds it.
  useEffect(() => {
    if (phase !== 'recording') return;
    const tick = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(tick);
  }, [phase]);
  // The chat's own send runs once the recording has reached its state.
  useEffect(() => {
    if (!sendWhenReady.current || !hasContent) return;
    sendWhenReady.current = false;
    callbacks.current.onSend();
  }, [hasContent]);
  useEffect(() => () => { if (review) URL.revokeObjectURL(review.url); }, [review]);

  const reset = () => { audio.current?.pause(); setPlaying(false); setReview(null); setSeconds(0); setPhase('idle'); };
  const deliver = (file: File) => { reset(); sendWhenReady.current = true; callbacks.current.onRecorded(file); };

  async function start() {
    if (phase !== 'idle' || pending || disabled) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast.error('הקלטה אינה זמינה בדפדפן הזה'); return; }
    setPhase('starting'); setSeconds(0);
    try {
      const capture = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { capture.getTracks().forEach(track => track.stop()); return; }
      stream.current = capture;
      const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(capture, mime ? { mimeType: mime } : undefined);
      recorder.current = rec; chunks.current = []; failed.current = false; afterStop.current = 'review';
      let bytes = 0;
      rec.ondataavailable = event => {
        if (!event.data.size || failed.current) return;
        bytes += event.data.size;
        if (bytes > 10 * 1024 * 1024) { failed.current = true; if (rec.state !== 'inactive') rec.stop(); toast.error('ההקלטה גדולה מדי לצירוף'); return; }
        chunks.current.push(event.data);
      };
      rec.onerror = () => { failed.current = true; capture.getTracks().forEach(track => track.stop()); if (mounted.current) { reset(); toast.error('ההקלטה לא הושלמה'); } };
      rec.onstop = () => {
        capture.getTracks().forEach(track => track.stop());
        if (!mounted.current) return;
        if (failed.current || !chunks.current.length || afterStop.current === 'discard') { reset(); return; }
        const type = rec.mimeType.split(';')[0] || 'audio/webm';
        const extension = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
        const file = new File(chunks.current, `הודעה קולית.${extension}`, { type });
        if (afterStop.current === 'send') { deliver(file); return; }
        setReview({ file, url: URL.createObjectURL(file) }); setPhase('review');
      };
      rec.start(1000); setPhase('recording');
    } catch { stream.current?.getTracks().forEach(track => track.stop()); if (mounted.current) { setPhase('idle'); toast.error('יש לאפשר גישה למיקרופון כדי להקליט הודעה'); } }
  }
  const stop = (then: 'review' | 'send') => {
    const rec = recorder.current;
    if (!rec || rec.state === 'inactive') return;
    afterStop.current = then;
    rec.stop();
  };
  const togglePause = () => {
    const rec = recorder.current;
    if (!rec) return;
    if (rec.state === 'recording' && typeof rec.pause === 'function') { rec.pause(); setPhase('paused'); }
    else if (rec.state === 'paused') { rec.resume(); setPhase('recording'); }
  };
  const send = () => { if (phase === 'review' && review) deliver(review.file); else stop('send'); };
  const togglePlay = () => {
    const player = audio.current;
    if (!player) return;
    if (playing) player.pause(); else void player.play();
  };

  if (phase === 'idle' && hasContent) return <ChatSendButton type="button" variant="success" disabled={pending || disabled} pending={pending} onClick={onSend} className={className} />;
  if (phase === 'idle' || phase === 'starting') {
    return <Button type="button" variant="success" size="icon" className={cn('h-11 w-11 shrink-0 rounded-full [&_svg]:!size-[22px]', className)} title="הקלטת הודעה קולית" aria-label="הקלטת הודעה קולית" disabled={phase === 'starting' || pending || disabled} onClick={() => void start()}>
      {phase === 'starting' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className="h-5 w-5" />}
    </Button>;
  }

  // Recording, paused or stopped: the recorder covers the whole composer row, like WhatsApp.
  const roundButton = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition active:scale-95';
  return <>
    <span className={cn('h-11 w-11 shrink-0', className)} aria-hidden="true" />
    <div dir="rtl" data-chat-voice-recorder className="absolute inset-0 z-20 flex items-center gap-2 bg-card px-3" aria-live="polite">
      {phase === 'review' ? <>
        <button type="button" onClick={reset} aria-label="מחיקת ההקלטה" title="מחיקה" className={cn(roundButton, 'text-muted-foreground hover:bg-muted')}><Trash2 className="h-5 w-5" /></button>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-muted/60 px-2 py-1">
          <button type="button" onClick={togglePlay} aria-label={playing ? 'השהיית ההשמעה' : 'השמעת ההקלטה'} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-foreground">{playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}</button>
          <span className="h-1 min-w-0 flex-1 rounded-full bg-muted-foreground/30" />
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{clock(seconds)}</span>
          {review && <audio data-allow-sound="true" ref={audio} src={review.url} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />}
        </div>
      </> : <>
        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm tabular-nums text-foreground">
          <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', phase === 'recording' && 'animate-pulse')} style={{ backgroundColor: phase === 'paused' ? '#9ca3af' : '#ef4444' }} />
          {clock(seconds)}
          {phase === 'paused' && <span className="text-xs text-muted-foreground">מושהה</span>}
        </span>
        <button type="button" onClick={() => stop('review')} aria-label="עצירת ההקלטה" title="עצירה" className={cn(roundButton, 'hover:bg-muted')}><span className="block h-4 w-4 rounded-[3px]" style={{ backgroundColor: '#ef4444' }} /></button>
        <button type="button" onClick={togglePause} aria-label={phase === 'paused' ? 'המשך ההקלטה' : 'השהיית ההקלטה'} title={phase === 'paused' ? 'המשך' : 'השהיה'} className={cn(roundButton, 'hover:bg-muted')} style={{ color: '#ef4444' }}>{phase === 'paused' ? <Mic className="h-5 w-5" /> : <Pause className="h-5 w-5 fill-current" />}</button>
      </>}
      <ChatSendButton type="button" variant="success" disabled={pending || disabled} pending={pending} onClick={send} className="h-11 w-11 shrink-0" aria-label="שליחת ההודעה הקולית" />
    </div>
  </>;
}
