import { useRef, useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { DictationMic } from '@/components/ui/dictation-mic';
import { ChatEmojiPicker } from './ChatEmojiPicker';
import { chatComposerInputClass } from './ChatComposer';
import { updateMessageField } from './messageField';

/** Dictation stays available after the first focus; it never creates an attachment. */
export function ChatMessageInput({ onText, ...props }: ComponentProps<typeof Input> & { onText: (text: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [activated, setActivated] = useState(false);
  return <div className="flex min-w-0 flex-1 items-center" data-message-input>
    <ChatEmojiPicker onSelect={emoji => { if (ref.current) updateMessageField(ref.current, emoji); }} />
    <Input {...props} ref={ref} className={chatComposerInputClass} onFocus={event => { setActivated(true); props.onFocus?.(event); }} />
    {(activated || String(props.value ?? '').trim()) && !props.disabled && !props.readOnly && <DictationMic onText={onText} className="h-9 w-9 shrink-0" />}
  </div>;
}