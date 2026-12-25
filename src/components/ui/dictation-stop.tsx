import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The one stop button for speech to text in every chat bar: a red square inside a white circle with a light gray
 * border. Dictation is not a recording, so there is no timer, no pause and no delete: stopping puts the words in the field.
 */
export function DictationStopButton({ onStop, starting = false, className }: { onStop: () => void; starting?: boolean; className?: string }) {
  return <button type="button" onClick={onStop} disabled={starting} aria-label="עצירה והוספת התמלול לטקסט" title="עצירה"
    className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d1d5db] bg-white shadow-sm transition active:scale-95 disabled:opacity-70', className)}>
    {starting ? <Loader2 className="h-4 w-4 animate-spin text-[#9ca3af]" /> : <span className="block h-3.5 w-3.5 rounded-[3px]" style={{ backgroundColor: '#ef4444' }} />}
  </button>;
}
