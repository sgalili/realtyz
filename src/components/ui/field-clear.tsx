import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Empties a controlled field the way typing would, so its own onChange runs. */
export function clearNativeField(field: HTMLInputElement | HTMLTextAreaElement | null) {
  if (!field) return;
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, '');
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
}

/** The small X at the start of a field that has content: one tap empties it. */
export function FieldClearButton({ onClear, className }: { onClear: () => void; className?: string }) {
  return <button type="button" aria-label="ניקוי השדה" title="ניקוי השדה" tabIndex={-1}
    onMouseDown={event => event.preventDefault()}
    onClick={event => { event.stopPropagation(); onClear(); }}
    style={{ background: 'transparent', border: 0, boxShadow: 'none', outline: 'none' }}
    className={cn('absolute z-10 grid h-6 w-6 place-items-center p-0 text-muted-foreground hover:text-foreground', className)}>
    <X className="h-3.5 w-3.5" aria-hidden />
  </button>;
}

// Layout classes belong on the wrapper, so wrapping a field for its clear button never changes the page layout.
const LAYOUT = /^(?:w-|min-w-|max-w-|flex-|basis-|grow|shrink|order-|col-|row-|self-|m-|mx-|my-|ms-|me-|mt-|mb-|ml-|mr-|-m|absolute$|relative$|fixed$|sticky$|inset-|top-|bottom-|left-|right-|start-|end-|z-|hidden$|block$|inline|translate-|origin-)/;
export function splitLayoutClasses(className?: string): { wrapper: string; field: string } {
  const wrapper: string[] = []; const field: string[] = [];
  for (const cls of (className ?? '').split(/\s+/).filter(Boolean)) {
    const base = cls.replace(/^!/, '').split(':').pop() ?? '';
    (LAYOUT.test(base) ? wrapper : field).push(cls);
  }
  return { wrapper: wrapper.join(' '), field: field.join(' ') };
}
