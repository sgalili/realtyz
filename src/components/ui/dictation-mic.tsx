import { Loader2, Mic, Square } from 'lucide-react';
import { toast } from 'sonner';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { cn } from '@/lib/utils';

/** Bare speech-to-text microphone: one click records, a second click transcribes into the field. */
export function DictationMic({ onText, className }: { onText: (text: string) => void; className?: string }) {
  const recorder = useVoiceRecorder({ language: 'he', onTranscript: text => { if (text.trim()) onText(text.trim()); }, onError: message => toast.error(message) });
  const label = recorder.isTranscribing ? 'מתמלל' : recorder.isRecording ? 'סיום הקלטה ותמלול' : 'הקלטה ותמלול לטקסט';
  return <button type="button" aria-label={label} title={label} disabled={recorder.isTranscribing || recorder.isStarting} onClick={() => void recorder.toggle()}
    className={cn('inline-flex h-8 w-8 items-center justify-center bg-transparent p-0 text-muted-foreground hover:text-foreground disabled:opacity-60', recorder.isRecording && 'text-destructive hover:text-destructive', className)}>
    {recorder.isTranscribing || recorder.isStarting ? <Loader2 className="h-5 w-5 animate-spin" /> : recorder.isRecording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
  </button>;
}
