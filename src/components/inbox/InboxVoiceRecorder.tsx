import { DictationMic } from '@/components/ui/dictation-mic';

/** Dictation only: text goes to the draft, never to an attachment or send action. */
export function InboxVoiceRecorder({ onText }: { onText: (text: string) => void }) {
  return <DictationMic onText={onText} className="h-10 w-10 shrink-0" />;
}
