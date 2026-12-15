import { useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Pencil, X } from 'lucide-react';

/** The client's description under the name: expands on tap, and the pencil edits it by hand. */
export function LeadDescription({ text, onSave }: { text: string; onSave?: (value: string) => Promise<void> | void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const [fullHeight, setFullHeight] = useState(56);
  const [shownHeight, setShownHeight] = useState(28);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      setFullHeight(node.scrollHeight);
      setShownHeight(node.clientHeight);
      if (!expanded) setOverflow(node.scrollHeight > node.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, expanded]);

  if (editing) return (
    <form className="mx-auto mt-1 max-w-xl space-y-2 text-start" onSubmit={async event => { event.preventDefault(); if (!onSave) return; setSaving(true); try { await onSave(draft.trim()); setEditing(false); } finally { setSaving(false); } }}>
      <textarea autoFocus aria-label="תיאור הלקוח" rows={4} value={draft} onChange={event => setDraft(event.target.value)} className="w-full rounded-lg border border-border bg-background p-3 text-base leading-7 text-foreground" />
      <div className="flex justify-center gap-2">
        <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-base font-semibold text-primary-foreground disabled:opacity-60"><Check className="h-4 w-4" />שמירה</button>
        <button type="button" onClick={() => { setDraft(text); setEditing(false); }} className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border px-4 text-base"><X className="h-4 w-4" />ביטול</button>
      </div>
    </form>
  );
  if (!text.trim()) return onSave ? (
    <button type="button" onClick={() => { setDraft(''); setEditing(true); }} className="mx-auto mt-1 inline-flex items-center gap-1.5 text-base text-muted-foreground underline-offset-4 hover:underline"><Pencil className="h-4 w-4" />הוספת תיאור ללקוח</button>
  ) : null;
  // Two lines by default, ending in "..." when there is more; the edit pencil sits just after the last shown line.
  return (
    <div className="relative mx-auto mt-1 max-w-full text-center">
      {onSave && <button type="button" aria-label="עריכת תיאור הלקוח" title="עריכת תיאור הלקוח" onClick={() => { setDraft(text); setEditing(true); }} style={{ top: Math.max(0, shownHeight - 30) }} className="absolute end-1 z-10 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Pencil className="h-4 w-4" /></button>}
      <button
        type="button"
        className="w-full rounded-sm px-10 text-center outline-offset-4 transition-colors duration-200 motion-reduce:transition-none"
        aria-label={expanded ? 'כיווץ תיאור הלקוח' : 'הרחבת תיאור הלקוח'}
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <span
          ref={ref}
          className={`overflow-hidden whitespace-pre-wrap break-words text-base font-normal leading-7 text-muted-foreground transition-[max-height] duration-300 ease-in-out motion-reduce:transition-none ${expanded ? 'block' : 'line-clamp-2'}`}
          style={{ maxHeight: expanded ? `${fullHeight}px` : '3.5rem' }}
        >
          {text}
        </span>
        {(overflow || expanded) && (
          <ChevronDown
            aria-hidden="true"
            className={`mx-auto mt-1 h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
          />
        )}
      </button>
    </div>
  );
}
