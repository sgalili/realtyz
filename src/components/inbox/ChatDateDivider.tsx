import { useEffect, useState, type RefObject } from 'react';
import { formatChatDayLabel } from '@/lib/chatDateDividers';

export function ChatDateDivider({ date }: { date: unknown }) {
  const label = formatChatDayLabel(date);
  if (!label) return null;
  return (
    <div className="my-4 flex w-full items-center gap-3" role="separator" aria-label={label} data-chat-day={label}>
      <span className="h-px flex-1 bg-slate-300" aria-hidden="true" />
      <time className="shrink-0 rounded-full border border-slate-200 bg-background px-3 py-1 text-center text-xs font-medium text-muted-foreground shadow-sm">
        {label}
      </time>
      <span className="h-px flex-1 bg-slate-300" aria-hidden="true" />
    </div>
  );
}

/**
 * Like WhatsApp: while scrolling up or down through a chat, the day of the messages at the top peeks down from the
 * top edge and tucks away a moment after scrolling stops. Put it as the first child of the scrolling message list.
 */
export function ChatFloatingDay({ scrollRef }: { scrollRef: RefObject<HTMLElement | null> }) {
  const [state, setState] = useState<{ label: string; shown: boolean }>({ label: '', shown: false });
  useEffect(() => {
    const box = scrollRef.current; if (!box) return;
    let last = box.scrollTop;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const top = box.scrollTop; const delta = top - last; last = top;
      if (Math.abs(delta) < 2) return;
      const edge = box.getBoundingClientRect().top + 8;
      // The day whose divider already scrolled away above; while a divider is still visible it speaks for itself.
      let label = ''; let dividerInView = false;
      box.querySelectorAll<HTMLElement>('[data-chat-day]').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.bottom <= edge) label = el.dataset.chatDay ?? '';
        else if (r.top < edge + 40) dividerInView = true;
      });
      setState(s => ({ label: label || s.label, shown: !!label && !dividerInView }));
      clearTimeout(idle);
      idle = setTimeout(() => setState(s => ({ ...s, shown: false })), 1500);
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => { clearTimeout(idle); box.removeEventListener('scroll', onScroll); };
  }, [scrollRef]);
  return (
    <div className="pointer-events-none sticky top-0 z-10 !mt-0 h-0" aria-hidden={!state.shown}>
      <div className={`flex justify-center transition-transform duration-200 ${state.shown ? 'translate-y-1' : '-translate-y-12'}`}>
        <time className="rounded-full border border-slate-200 bg-background/95 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">{state.label}</time>
      </div>
    </div>
  );
}
