import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ChatSendButton } from './ChatComposer';
import { cn } from '@/lib/utils';

/** Recording only prepares a File; the existing channel confirmation still owns sending. */
export function ChatAudioButton({ hasContent, pending, disabled, onRecorded, onSend, className }: { hasContent: boolean; pending: boolean; disabled?: boolean; onRecorded: (file: File) => void; onSend: () => void; className?: string }) {
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);
  const callback = useRef(onRecorded);
  callback.current = onRecorded;
  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stream.current?.getTracks().forEach(track => track.stop());
  }; }, []);
  async function toggle() {
    if (recorder.current?.state === 'recording') { recorder.current.stop(); return; }
    if (busy.current || pending || disabled) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast.error('הקלטה אינה זמינה בדפדפן הזה'); return; }
    busy.current = true; setStarting(true);
    try {
      const capture = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { capture.getTracks().forEach(track => track.stop()); return; }
      stream.current = capture;
      const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(capture, mime ? { mimeType: mime } : undefined);
      recorder.current = rec;
      const chunks: Blob[] = []; let bytes = 0; let failed = false;
      rec.ondataavailable = event => {
        if (!event.data.size || failed) return;
        bytes += event.data.size;
        if (bytes > 10 * 1024 * 1024) { failed = true; if (rec.state === 'recording') rec.stop(); toast.error('ההקלטה גדולה מדי לצירוף'); return; }
        chunks.push(event.data);
      };
      rec.onerror = () => { failed = true; capture.getTracks().forEach(track => track.stop()); if (mounted.current) { setRecording(false); toast.error('ההקלטה לא הושלמה'); } };
      rec.onstop = () => {
        capture.getTracks().forEach(track => track.stop());
        if (!mounted.current) return;
        setRecording(false);
        if (failed || !bytes) return;
        const type = rec.mimeType.split(';')[0] || 'audio/webm';
        const extension = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
        callback.current(new File(chunks, `הודעה קולית.${extension}`, { type }));
      };
      rec.start(1000); setRecording(true);
    } catch { stream.current?.getTracks().forEach(track => track.stop()); if (mounted.current) toast.error('יש לאפשר גישה למיקרופון כדי להקליט הודעה'); }
    finally { busy.current = false; if (mounted.current) setStarting(false); }
  }
  if (hasContent && !recording && !starting) return <ChatSendButton type="button" variant="success" disabled={pending || disabled} pending={pending} onClick={onSend} className={className} />;
  const label = recording ? 'סיום הקלטת הודעה קולית' : 'הקלטת הודעה קולית';
  return <Button type="button" variant={recording ? 'destructive' : 'success'} size="icon" className={cn('h-11 w-11 shrink-0 rounded-full [&_svg]:!size-[22px]', className, recording && 'bg-destructive hover:bg-destructive/90')} title={label} aria-label={label} aria-pressed={recording} disabled={starting || pending || disabled} onClick={() => void toggle()}>
    {starting ? <Loader2 className="h-5 w-5 animate-spin" /> : recording ? <Square className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
  </Button>;
}