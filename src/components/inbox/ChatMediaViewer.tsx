import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export type ViewerItem = { src: string; kind: 'image' | 'video' | 'sticker' };

/** Collects the photos and videos sent together with the clicked one: neighbours in the chat from the same side, each within two minutes of the next. */
export function chatMediaGroup(clicked: HTMLElement): { items: ViewerItem[]; index: number } {
  const all = [...document.querySelectorAll<HTMLElement>('[data-chat-media-src]')];
  const at = all.indexOf(clicked);
  const read = (el: HTMLElement): ViewerItem => ({ src: el.dataset.chatMediaSrc ?? '', kind: (el.dataset.chatMediaKind as ViewerItem['kind']) ?? 'image' });
  if (at < 0) return { items: [read(clicked)], index: 0 };
  const near = (a: HTMLElement, b: HTMLElement) => a.dataset.chatMediaOut === b.dataset.chatMediaOut
    && Math.abs(Number(a.dataset.chatMediaTs ?? 0) - Number(b.dataset.chatMediaTs ?? 0)) <= 120_000;
  let start = at, end = at;
  while (start > 0 && near(all[start - 1], all[start])) start--;
  while (end < all.length - 1 && near(all[end], all[end + 1])) end++;
  return { items: all.slice(start, end + 1).map(read).filter(i => i.src), index: at - start };
}

/** Full screen photo/video viewer: white background, X at the top left, swipe or arrows between the files of one send; the browser back button closes it. */
export function ChatMediaViewer({ items, start, onClose }: { items: ViewerItem[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const touch = useRef<number | null>(null);
  const go = useCallback((step: number) => setIndex(i => Math.min(items.length - 1, Math.max(0, i + step))), [items.length]);
  useEffect(() => {
    window.history.pushState({ chatMediaViewer: true }, '');
    const onPop = () => onClose();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') window.history.back(); if (e.key === 'ArrowLeft') go(1); if (e.key === 'ArrowRight') go(-1); };
    window.addEventListener('popstate', onPop); window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); };
  }, [onClose, go]);
  const item = items[index];
  if (!item) return null;
  // Right to left: swiping left shows the next file, as in WhatsApp in Hebrew.
  return createPortal(
    <div dir="rtl" role="dialog" aria-modal="true" aria-label="תצוגת מדיה" className="fixed inset-0 z-[200] flex flex-col bg-white"
      onTouchStart={e => { touch.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={e => { const x0 = touch.current; touch.current = null; const x1 = e.changedTouches[0]?.clientX; if (x0 == null || x1 == null || Math.abs(x1 - x0) < 40) return; go(x1 < x0 ? 1 : -1); }}>
      <div className="flex h-14 shrink-0 items-center justify-between px-3">
        <span className="text-sm text-muted-foreground" dir="ltr">{items.length > 1 ? `${index + 1} / ${items.length}` : ''}</span>
        <button type="button" aria-label="סגירה" title="סגירה" onClick={() => window.history.back()} className="flex h-10 w-10 items-center justify-center rounded-full text-foreground hover:bg-muted"><X className="h-6 w-6" /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4">
        {item.kind === 'video'
          ? <video key={item.src} src={item.src} controls autoPlay playsInline className="max-h-full max-w-full" />
          : <img key={item.src} src={item.src} alt="תמונה מהשיחה" className="max-h-full max-w-full select-none object-contain" draggable={false} />}
        {items.length > 1 && index > 0 && <button type="button" aria-label="הקודמת" title="הקודמת" onClick={() => go(-1)} className="absolute right-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white sm:flex"><ChevronRight className="h-6 w-6" /></button>}
        {items.length > 1 && index < items.length - 1 && <button type="button" aria-label="הבאה" title="הבאה" onClick={() => go(1)} className="absolute left-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white sm:flex"><ChevronLeft className="h-6 w-6" /></button>}
      </div>
    </div>,
    document.body,
  );
}
