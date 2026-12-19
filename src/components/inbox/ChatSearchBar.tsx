import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Search inside an open chat, like WhatsApp: every match in the message bubbles is
 * marked, the current one stronger, and the arrows jump to older and newer matches.
 * Matching runs on the rendered text of [data-message-id] rows inside the scope.
 */
export function ChatSearchBar({ scope, version, onClose }: { scope: () => HTMLElement | null; version?: unknown; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [ranges, setRanges] = useState<Range[]>([]);
  const [index, setIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  // Collect the matching ranges, oldest first.
  useEffect(() => {
    const term = query.trim().toLocaleLowerCase('he');
    const root = scope();
    if (!term || !root) { setRanges([]); setIndex(-1); return; }
    const found: Range[] = [];
    root.querySelectorAll('[data-message-id]').forEach(row => {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, {
        acceptNode: node => (node.parentElement?.closest('[data-chat-search-skip], button, time') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = (node.textContent ?? '').toLocaleLowerCase('he');
        let at = text.indexOf(term);
        while (at !== -1) {
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + term.length);
          found.push(range);
          at = text.indexOf(term, at + term.length);
        }
      }
    });
    setRanges(found);
    // Like WhatsApp: start from the newest match.
    setIndex(found.length ? found.length - 1 : -1);
  }, [query, version, scope]);

  // Mark all matches and the current one.
  useEffect(() => {
    const registry = (globalThis.CSS as unknown as { highlights?: Map<string, unknown> } | undefined)?.highlights;
    const HighlightCtor = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (registry && HighlightCtor) {
      registry.set('chat-search', new HighlightCtor(...ranges));
      if (index >= 0 && ranges[index]) registry.set('chat-search-current', new HighlightCtor(ranges[index]!));
      else registry.delete('chat-search-current');
    }
    const current = index >= 0 ? ranges[index] : null;
    const el = current?.startContainer.parentElement;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return () => { registry?.delete('chat-search'); registry?.delete('chat-search-current'); };
  }, [ranges, index]);

  const total = ranges.length;
  const older = () => total && setIndex(i => (i - 1 + total) % total);
  const newer = () => total && setIndex(i => (i + 1) % total);

  return (
    <div dir="rtl" role="search" className="flex shrink-0 items-center gap-1 border-b border-border bg-card px-2 py-1.5">
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="סגירת החיפוש" title="סגירת החיפוש" onClick={onClose}><X className="h-[18px] w-[18px]" /></Button>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); if (event.shiftKey) newer(); else older(); }
            if (event.key === 'Escape') onClose();
          }}
          placeholder="חיפוש בשיחה"
          aria-label="חיפוש בשיחה"
          className="h-9 w-full rounded-full bg-muted/60 pe-3 ps-3 pr-8 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-primary/30"
        />
      </div>
      <span className="min-w-14 shrink-0 text-center text-xs text-muted-foreground" aria-live="polite">{query.trim() ? (total ? `${index + 1} מתוך ${total}` : 'אין תוצאות') : ''}</span>
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" disabled={!total} aria-label="התוצאה הקודמת" title="הקודמת" onClick={older}><ChevronUp className="h-5 w-5" /></Button>
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" disabled={!total} aria-label="התוצאה הבאה" title="הבאה" onClick={newer}><ChevronDown className="h-5 w-5" /></Button>
    </div>
  );
}
