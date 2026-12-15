import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ChevronUp, FileSignature, House, Plus, User, type LucideProps } from 'lucide-react';
import { cn } from '@/lib/utils';
import './cardTools.css';

/** One color per client card tool, so the WhatsApp logo and the scan never look alike. */
export const CARD_TOOL_TONES = {
  rita: { idle: 'text-primary hover:bg-primary/10', active: 'bg-primary text-primary-foreground [&_.tool-plus]:bg-primary', arrow: 'text-primary' },
  // Hex colors on purpose: a global rule repaints any class that names sky or orange backgrounds.
  // WhatsApp scan: exactly the WhatsApp logo green.
  scan: { idle: 'text-[#25D366] hover:bg-[#25D366]/10', active: 'bg-[#25D366] text-white [&_.tool-plus]:bg-[#25D366]', arrow: 'text-[#25D366]' },
  signature: { idle: 'text-[#f97316] hover:bg-[#f97316]/10', active: 'bg-[#f97316] text-white [&_.tool-plus]:bg-[#f97316]', arrow: 'text-[#f97316]' },
  matching: { idle: 'text-success hover:bg-success/10', active: 'bg-success text-white [&_.tool-plus]:bg-success', arrow: 'text-success' },
  // Chats: the same chat bubble and color as the side menu.
  chats: { idle: 'text-[hsl(var(--nav-chats))] hover:bg-[hsl(var(--nav-chats))]/10', active: 'bg-[hsl(var(--nav-chats))] text-white', arrow: 'text-[hsl(var(--nav-chats))]' },
  task: { idle: 'text-lead-task hover:bg-lead-task/10', active: 'bg-lead-task text-white [&_.tool-plus]:bg-lead-task', arrow: 'text-lead-task' },
} as const;
export type CardToolTone = keyof typeof CARD_TOOL_TONES;

/** Line only half triangle, 5px under the chosen tool. */
export function CardToolArrow({ tone }: { tone: CardToolTone }) {
  return <svg aria-hidden="true" viewBox="0 0 12 7" className={cn('crm-tool-arrow pointer-events-none absolute left-1/2 top-[calc(100%+5px)] h-[7px] w-3 -translate-x-1/2', CARD_TOOL_TONES[tone].arrow)}><path d="M1 1 6 6 11 1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function cardToolButtonClass(tone: CardToolTone, active: boolean, extra?: string) {
  return cn('relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md transition-colors duration-300 disabled:opacity-50', active ? CARD_TOOL_TONES[tone].active : cn('bg-transparent', CARD_TOOL_TONES[tone].idle), extra);
}

export function CardToolButton({ tone, active, label, title, onClick, disabled, children }: { tone: CardToolTone; active: boolean; label: string; title?: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return <button type="button" aria-label={label} title={title ?? label} aria-expanded={active} aria-pressed={active} disabled={disabled} onClick={onClick} className={cardToolButtonClass(tone, active)}>
    {children}
    {active && <CardToolArrow tone={tone} />}
  </button>;
}

/** Find buyers for the seller's property: a house with a plus in the top right corner, like the task bell. */
export function HousePlusIcon({ className, ...props }: LucideProps) {
  return <span className="relative inline-flex shrink-0">
    <House className={className} {...props} />
    <Plus aria-hidden="true" className="tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full bg-background text-current" strokeWidth={3} />
  </span>;
}

/** Digital signature: the document with a plus in the top right corner, like the other tools. */
export function SignaturePlusIcon({ className, ...props }: LucideProps) {
  return <span className="relative inline-flex shrink-0">
    <FileSignature className={className} {...props} />
    <Plus aria-hidden="true" className="tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full bg-background text-current" strokeWidth={3} />
  </span>;
}

/** WhatsApp scan: the WhatsApp speech bubble outline, with a magnifying glass where the handset would be. */
export function WhatsAppScanIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d="M12 2.8a9.2 9.2 0 0 0-7.95 13.83L2.8 21.2l4.69-1.21A9.2 9.2 0 1 0 12 2.8Z" />
    <circle cx="11.2" cy="11.2" r="3.3" />
    <path d="m13.6 13.6 2.6 2.6" />
  </svg>;
}

/** Find buyers: one person with a plus in the top right corner, like the task bell. */
export function PersonPlusIcon({ className, ...props }: LucideProps) {
  return <span className="relative inline-flex shrink-0">
    <User className={className} {...props} />
    <Plus aria-hidden="true" className="tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full bg-background text-current" strokeWidth={3} />
  </span>;
}

/**
 * The panel a tool opens: drops in slowly with an elastic ease, shows the same logo as the toolbar,
 * and closes with an up arrow (or by tapping the tool again). Inner close buttons are hidden.
 */
export function CardToolPanel({ tone, icon, title, onClose, children }: { tone: CardToolTone; icon: ReactNode; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  // Opening a tool while scrolled down inserts the panel above the viewport (and scroll anchoring pushes it further up):
  // bring its top right under the sticky toolbar.
  useLayoutEffect(() => {
    const el = ref.current;
    const scroller = el?.closest('main');
    if (!el || !scroller) return;
    const align = () => {
      let bar: Element | null = el.previousElementSibling;
      while (bar && getComputedStyle(bar).position !== 'sticky') bar = bar.previousElementSibling;
      const limit = bar ? bar.getBoundingClientRect().bottom : scroller.getBoundingClientRect().top;
      const top = el.getBoundingClientRect().top;
      if (top < limit - 1 || top > scroller.getBoundingClientRect().bottom - 80) scroller.scrollTop += top - limit;
    };
    align();
    const frame = requestAnimationFrame(align);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <section ref={ref} dir="rtl" aria-label={title} className="crm-tool-panel relative z-20 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
    <header className="flex items-center gap-2 border-b border-border px-3 py-2">
      <span className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center', CARD_TOOL_TONES[tone].arrow)}>{icon}</span>
      <h2 className="min-w-0 flex-1 truncate text-base font-bold">{title}</h2>
      <button type="button" aria-label={`סגירת ${title}`} title="סגירה" onClick={onClose} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><ChevronUp className="h-6 w-6" /></button>
    </header>
    <div className="crm-tool-panel-body">{children}</div>
  </section>;
}

/**
 * Stretches a tool panel's body from where it sits (right under the sticky toolbar, once the panel aligned itself)
 * down to the bottom edge of the scrolling area, so a chat's message box rests on the bottom of the screen.
 */
export function FitToScreenBottom({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let scroller: HTMLElement | null = el.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const fit = () => {
      const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
      el.style.height = `${Math.max(320, Math.round(bottom - el.getBoundingClientRect().top - 2))}px`;
    };
    fit();
    // The panel scrolls itself under the toolbar on the next frames: measure again once it settled.
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(fit); });
    const late = window.setTimeout(fit, 950);
    window.addEventListener('resize', fit);
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); window.clearTimeout(late); window.removeEventListener('resize', fit); };
  }, []);
  return <div ref={ref} className="min-h-80">{children}</div>;
}
