import { useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { toast } from 'sonner';

/** Records a short voice note in the browser and hands it to the composer as an attachment. */
export function InboxVoiceRecorder({ onRecorded }: { onRecorded: (file: File) => void }) {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const type = (recorder.mimeType || 'audio/webm').split(';')[0]!;
        onRecorded(new File(chunks, `הקלטה-${Date.now()}.${type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm'}`, { type }));
        setRecording(false);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch { toast.error('לא ניתן לגשת למיקרופון'); }
  };
  const label = recording ? 'עצירת הקלטה' : 'צירוף הקלטה';
  return <button type="button" onClick={() => recording ? recorderRef.current?.stop() : void start()} title={label} aria-label={label}
    className={`inline-flex h-[53px] w-[53px] shrink-0 items-center justify-center rounded-full shadow-xs transition-colors ${recording ? 'bg-destructive text-destructive-foreground' : 'bg-whatsapp-bubble-in text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
    {recording ? <Square className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
  </button>;
}
