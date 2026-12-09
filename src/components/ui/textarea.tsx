import * as React from "react";

import { cn } from "@/lib/utils";
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { DictationMic } from './dictation-mic';
import { toast } from 'sonner';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Turn off only for compact inputs with their own recording controls. */
  dictation?: boolean;
}

export function appendDictationText(existing: string, transcript: string): string {
  const spoken = transcript.trim();
  if (!spoken) return existing;
  return existing + (existing && !/\s$/.test(existing) ? ' ' : '') + spoken;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, dictation = true, ...props }, ref) => {
  const { command } = usePersonalLanguage();
  const fieldRef = React.useRef<HTMLTextAreaElement | null>(null);
  const showMic = dictation && !props.disabled && !props.readOnly;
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
        showMic && '!pl-11',
      )}
      ref={setRef}
      {...props}
      placeholder={command(props.placeholder)}
      aria-label={command(props['aria-label'])}
    />
  );
  if (!showMic) return field;
  return <div className="relative w-full min-w-0" data-dictation-field>
    {field}
    <DictationMic className="absolute left-1 top-1" onText={insertTranscript} />
  </div>;
});
Textarea.displayName = "Textarea";

export { Textarea };
