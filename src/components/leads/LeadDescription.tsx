import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

/** Short lines ("מרכז הרצליה", "ממ"ד חובה") read as tags; a long line stays a sentence. Consecutive tags share one row. */
export function descriptionBlocks(text: string): Array<{ kind: 'tags'; items: string[] } | { kind: 'text'; value: string }> {
  const blocks: Array<{ kind: 'tags'; items: string[] } | { kind: 'text'; value: string }> = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.replace(/^[\s•·*]+/, '').trim();
    if (!line) continue;
    const last = blocks[blocks.length - 1];
    if (line.length <= 32) {
      if (last?.kind === 'tags') last.items.push(line);
      else blocks.push({ kind: 'tags', items: [line] });
    } else blocks.push({ kind: 'text', value: line });
  }
  return blocks;
}

/** The client's description under the name: expands on tap, and the pencil edits it by hand. */
export function LeadDescription({ text, onSave }: { text: string; onSave?: (value: string) => Promise<void> | void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  /** How many characters of the folded text fit in two lines with "…" and the pencil; null when all of it fits. */
  const [cut, setCut] = useState<number | null>(null);
  const foldedText = descriptionBlocks(text).map(block => block.kind === 'tags' ? block.items.join(' · ') : block.value).join(' · ');

  useLayoutEffect(() => {
    const box = measureRef.current;
    if (!box) return;
    const textNode = box.firstElementChild as HTMLSpanElement;
    const measure = () => {
      const limit = 2 * 28 + 2;
      textNode.textContent = foldedText;
      if (box.offsetHeight <= limit) { setCut(null); return; }
      let lo = 0, hi = foldedText.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        textNode.textContent = `${foldedText.slice(0, mid).trimEnd()}…`;
        if (box.offsetHeight <= limit) lo = mid; else hi = mid - 1;
      }
      setCut(lo);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box.parentElement as HTMLElement);
    return () => observer.disconnect();
  }, [foldedText, editing]);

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
  const blocks = descriptionBlocks(text);
  // Folded, the lines run on one after another so the two lines are full, not broken.
  const collapsedText = foldedText;
  // Two lines by default, ending in "..." when there is more; the edit pencil follows the last word, 6px after it.
  const pencil = onSave ? <button type="button" aria-label="עריכת תיאור הלקוח" title="עריכת תיאור הלקוח" onClick={event => { event.stopPropagation(); setDraft(text); setEditing(true); }} className="ms-1.5 inline-flex h-5 w-5 translate-y-[3px] items-center justify-center rounded text-muted-foreground/40 align-baseline hover:bg-muted hover:text-foreground"><Pencil className="h-3.5 w-3.5" strokeWidth={1.6} /></button> : null;
  const shown = expanded || cut == null ? collapsedText : `${collapsedText.slice(0, cut).trimEnd()}…`;
  return (
    <div className="relative mt-0 w-full text-center">
      {/* Hidden twin used to find how much text fits in two lines with the pencil after it. */}
      <span ref={measureRef} aria-hidden="true" className="pointer-events-none invisible absolute inset-x-0 top-0 block whitespace-pre-wrap break-words text-base leading-7"><span /><span className="ms-1.5 inline-block w-5" /></span>
      <div
        role="button"
        tabIndex={0}
        className="w-full cursor-pointer rounded-sm text-center outline-offset-4"
        aria-label={expanded ? 'כיווץ תיאור הלקוח' : 'הרחבת תיאור הלקוח'}
        aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setExpanded(value => !value); } }}
      >
        <span ref={ref} className="block whitespace-pre-wrap break-words text-base font-normal leading-7 text-muted-foreground">
          {expanded && blocks.some(block => block.kind === 'tags')
            ? <>{blocks.map((block, index) => block.kind === 'tags'
              ? <span key={index} className="my-1 flex flex-wrap justify-center gap-1.5">{block.items.map(item => <span key={item} className="rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-sm leading-6 text-foreground/80">{item}</span>)}</span>
              : <span key={index} className="block">{block.value}</span>)}{pencil}</>
            : <>{expanded ? text : shown}{pencil}</>}
        </span>
      </div>
    </div>
  );
}
