import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A search area that opens and closes slowly and smoothly, and focuses its first field when it opens. It stays mounted, so what was typed is kept. */
export function SearchReveal({ open, id, className = '', children }: { open: boolean; id?: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Once fully open, overflow is visible again so drop downs inside are not clipped.
  const [settled, setSettled] = useState(open);
  useEffect(() => {
    if (!open) { setSettled(false); return; }
    const focus = window.setTimeout(() => ref.current?.querySelector<HTMLInputElement>('input, textarea')?.focus(), 60);
    const done = window.setTimeout(() => setSettled(true), 700);
    return () => { clearTimeout(focus); clearTimeout(done); };
  }, [open]);
  return <div id={id} ref={ref} aria-hidden={!open} inert={!open}
    className={`grid origin-top transition-[grid-template-rows,opacity,transform] duration-700 ease-in-out ${open ? 'grid-rows-[1fr] scale-100 opacity-100' : 'grid-rows-[0fr] scale-95 opacity-0'} ${className}`}>
    <div className={`min-h-0 min-w-0 ${settled ? 'overflow-visible' : 'overflow-hidden'}`}>{children}</div>
  </div>;
}
