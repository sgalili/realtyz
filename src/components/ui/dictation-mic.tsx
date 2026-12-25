import { Loader2, Mic, Square } from 'lucide-react';
import { toast } from 'sonner';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { DictationStopButton } from '@/components/ui/dictation-stop';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

/** Bare speech-to-text microphone: one click records, a second click transcribes into the field. */
export function DictationMic({ onText, className }: { onText: (text: string) => void; className?: string }) {
  const recorder = useVoiceRecorder({ language: 'he', maxSeconds: 600, onTranscript: text => { if (text.trim()) onText(text.trim()); }, onError: message => toast.error(message) });
  const label = recorder.isTranscribing ? 'מתמלל' : recorder.isRecording ? 'סיום הקלטה ותמלול' : 'הקלטה ותמלול לטקסט';
  if (recorder.isRecording) return <DictationStopButton className={cn('h-8 w-8', className)} onStop={() => void recorder.stop()} />;
  return <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} aria-pressed={recorder.isRecording} disabled={recorder.isTranscribing || recorder.isStarting} onClick={() => void recorder.toggle()}
    className={cn('wa-bare-icon h-8 w-8 rounded-none !border-0 !bg-transparent p-0 !shadow-none text-muted-foreground hover:text-foreground disabled:opacity-60 [&_svg]:size-5', recorder.isRecording && '!text-destructive hover:!text-destructive motion-safe:animate-pulse', className)}>
    {recorder.isTranscribing || recorder.isStarting ? <Loader2 className="h-5 w-5 animate-spin" /> : recorder.isRecording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
  </Button>;
}
