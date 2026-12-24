import * as React from "react";

import { cn } from "@/lib/utils";
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { DictationMic } from './dictation-mic';
import { toast } from 'sonner';
import { ChatEmojiPicker } from '@/components/chat/ChatEmojiPicker';
import { updateMessageField } from '@/components/chat/messageField';
import { FieldClearButton, clearNativeField } from './field-clear';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Turn off only for compact inputs with their own recording controls. */
  dictation?: boolean;
  emoji?: boolean;
  /** The X that empties the field once it has content; on by default. */
  clearable?: boolean;
  /** One line high, with the emoji button beside the microphone on the left. */
  singleLine?: boolean;
}

export function appendDictationText(existing: string, transcript: string): string {
  const spoken = transcript.trim();
  if (!spoken) return existing;
  return existing + (existing && !/\s$/.test(existing) ? ' ' : '') + spoken;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, dictation = true, emoji = true, clearable = true, singleLine = false, ...props }, ref) => {
  const { command } = usePersonalLanguage();
  const fieldRef = React.useRef<HTMLTextAreaElement | null>(null);
  const showMic = dictation && !props.disabled && !props.readOnly;
  const showEmoji = emoji && !props.disabled && !props.readOnly;
  const showClear = clearable && props.value !== undefined && String(props.value).length > 0 && !props.disabled && !props.readOnly;
  const setRef = React.useCallback((node: HTMLTextAreaElement | null) => {
    fieldRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
  const insertTranscript = (transcript: string) => {
    const field = fieldRef.current;
    if (!field || field.disabled || field.readOnly || !field.isConnected) return;
    const next = appendDictationText(field.value, transcript);
    if (props.maxLength !== undefined && props.maxLength >= 0 && next.length > props.maxLength) {
      toast.error('אין מספיק מקום בתיבה לתמלול. קצרו את הטקסט ונסו שוב');
      return;
    }
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (!setter) return;
    setter.call(field, next);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
    field.setSelectionRange(next.length, next.length);
  };
  const field = (
    <textarea
      className={cn(
        "flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-transparent outline-hidden focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50",
        className,
        singleLine && '!min-h-0 h-11 resize-none overflow-hidden whitespace-nowrap !py-2.5',
        showMic && (singleLine && showEmoji ? '!pl-20' : '!pl-11'),
        showEmoji && !singleLine && '!pb-12',
        showClear && '!pr-8',
      )}
      rows={singleLine ? 1 : props.rows}
      ref={setRef}
      {...props}
      placeholder={command(props.placeholder)}
      aria-label={command(props['aria-label'])}
    />
  );
  if (!showMic && !showEmoji && !(clearable && props.value !== undefined)) return field;
  return <div className="relative w-full min-w-0" data-dictation-field>
    {field}
    {showMic && <DictationMic className="absolute left-1 top-1" onText={insertTranscript} />}
    {showClear && <FieldClearButton className="right-1.5 top-2" onClear={() => clearNativeField(fieldRef.current)} />}
    {showEmoji && <div className={singleLine ? 'absolute left-10 top-1' : 'absolute right-2 bottom-2'}><ChatEmojiPicker onSelect={value => { if (fieldRef.current && !updateMessageField(fieldRef.current, value)) toast.error('אין מספיק מקום בתיבה לאימוג׳י'); }} /></div>}
  </div>;
});
Textarea.displayName = "Textarea";

export { Textarea };
