import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ChevronUp, House, MessageCircle, Plus, Search, User, type LucideProps } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { cn } from '@/lib/utils';
import { BrandIcon } from '@/components/BrandIcon';
import { ToolCountBadge } from '@/components/tasks/TaskBellIcon';
import './cardTools.css';

/** One color per client card tool, so the WhatsApp logo and the scan never look alike. */
export const CARD_TOOL_TONES = {
  rita: { idle: 'text-primary hover:bg-primary/10', active: 'bg-primary text-primary-foreground', arrow: 'text-primary' },
  // Automatic mode: the chosen button wears the color of the client's current mode.
  ritaSemi: { idle: 'text-[#f97316] hover:bg-[#f97316]/10', active: 'bg-[#f97316] text-white', arrow: 'text-[#f97316]' },
  ritaAuto: { idle: 'text-[#16a34a] hover:bg-[#16a34a]/10', active: 'bg-[#16a34a] text-white', arrow: 'text-[#16a34a]' },
  ritaOff: { idle: 'text-[#64748b] hover:bg-[#e2e8f0]/60', active: 'bg-[#e2e8f0] text-[#0f172a]', arrow: 'text-[#94a3b8]' },
  // Hex colors on purpose: a global rule repaints any class that names sky or orange backgrounds.
  // WhatsApp scan: exactly the WhatsApp logo green.
  scan: { idle: 'text-[#25D366] hover:bg-[#25D366]/10', active: 'bg-[#25D366] text-white', arrow: 'text-[#25D366]' },
  signature: { idle: 'text-[#f97316] hover:bg-[#f97316]/10', active: 'bg-[#f97316] text-white', arrow: 'text-[#f97316]' },
  matching: { idle: 'text-[#ff7100] hover:bg-[#ff7100]/10', active: 'bg-[#ff7100] text-white', arrow: 'text-[#ff7100]' },
  // Campaigns: the red of the megaphone; chosen it is a red square with a white megaphone.
  campaign: { idle: 'text-[hsl(var(--brand-red))] hover:bg-[hsl(var(--brand-red))]/10', active: 'crm-tool-solid bg-[hsl(var(--brand-red))] text-white', arrow: 'text-[hsl(var(--brand-red))]' },
  // Chats: the same chat bubble and color as the side menu.
  chats: { idle: 'text-[hsl(var(--nav-chats))] hover:bg-[hsl(var(--nav-chats))]/10', active: 'bg-[hsl(var(--nav-chats))] text-white', arrow: 'text-[hsl(var(--nav-chats))]' },
  task: { idle: 'text-lead-task hover:bg-lead-task/10', active: 'bg-lead-task text-white', arrow: 'text-lead-task' },
  // The client list's expanded card: the client's own card, the call and the recent activity.
  profile: { idle: 'text-primary hover:bg-primary/10', active: 'bg-primary text-primary-foreground', arrow: 'text-primary' },
  call: { idle: 'text-[#0b3982] hover:bg-[#0b3982]/10', active: 'bg-[#0b3982] text-white', arrow: 'text-[#0b3982]' },
  // Recent activity: turquoise, everywhere.
  activity: { idle: 'text-[#06b6c4] hover:bg-[#06b6c4]/10', active: 'bg-[#06b6c4] text-white', arrow: 'text-[#06b6c4]' },
  // Sharing: bubblegum pink, everywhere.
  share: { idle: 'text-[#ff5fa8] hover:bg-[#ff5fa8]/10', active: 'bg-[#ff5fa8] text-white', arrow: 'text-[#ff5fa8]' },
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

/** Finding properties is a search, so the corner holds a magnifying glass, not a plus. */
const CornerSearch = () => <Search aria-hidden="true" className="tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 text-current" strokeWidth={3} />;

/** Find properties for the client: a house with a magnifying glass in the top right corner. */
export function HousePlusIcon({ className, count = 0, ...props }: LucideProps & { count?: number }) {
  return <span className="relative inline-flex shrink-0">
    <House className={className} {...props} />
    {count > 0 ? <ToolCountBadge count={count} /> : <CornerSearch />}
  </span>;
}

/** Digital signature: the document with a plus in the top right corner, like the other tools. */
export function SignaturePlusIcon({ className, count = 0, ...props }: LucideProps & { count?: number }) {
  return <span className="relative inline-flex shrink-0">
    <HandSignature className={className} {...props} />
    {count > 0 ? <ToolCountBadge count={count} /> : <Plus aria-hidden="true" className="tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 text-current" strokeWidth={3} />}
  </span>;
}

/** Chats: the bubble, with the number of unread messages from the client when there are any. */
export function ChatsIcon({ className, count = 0, ...props }: LucideProps & { count?: number }) {
  return <span className="relative inline-flex shrink-0">
    <MessageCircle className={className} {...props} />
    {count > 0 && <ToolCountBadge count={count} />}
  </span>;
}

/** WhatsApp scan: the WhatsApp logo itself (bubble and handset), with a magnifying glass in the top right corner. */
/** WhatsApp scan: the WhatsApp logo inside a scan frame (four rounded corner marks), the size of the icons beside it. */
export function WhatsAppScanIcon({ className }: { className?: string }) {
  const corner = 'pointer-events-none absolute h-[30%] w-[30%] border-current';
  return <span aria-hidden="true" className={`relative inline-flex shrink-0 items-center justify-center ${className ?? 'h-6 w-6'}`}>
    <BrandIcon name="whatsapp" className="h-[62%] w-[62%]" />
    <span className={`${corner} right-0 top-0 rounded-tr-[5px] border-r-2 border-t-2`} />
    <span className={`${corner} left-0 top-0 rounded-tl-[5px] border-l-2 border-t-2`} />
    <span className={`${corner} bottom-0 right-0 rounded-br-[5px] border-b-2 border-r-2`} />
    <span className={`${corner} bottom-0 left-0 rounded-bl-[5px] border-b-2 border-l-2`} />
  </span>;
}

/** Find buyers: one person with a magnifying glass in the top right corner. */
export function PersonPlusIcon({ className, ...props }: LucideProps) {
  return <span className="relative inline-flex shrink-0">
    <User className={className} {...props} />
    <CornerSearch />
  </span>;
}

/**
 * The panel a tool opens: drops in slowly with an elastic ease, shows the same logo as the toolbar,
 * and closes with an up arrow (or by tapping the tool again). Inner close buttons are hidden.
 */
export function CardToolPanel({ tone, icon, title, heading, onClose, children, stickyTop }: { tone: CardToolTone; icon: ReactNode; title: string; /** Shown in place of the title text (it still names the panel for screen readers). */ heading?: ReactNode; onClose: () => void; children: ReactNode; /** Keeps the title and the close button frozen under the sticky toolbar (its height) while the panel scrolls. */ stickyTop?: number }) {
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
  return <section ref={ref} dir="rtl" aria-label={title} className={cn('crm-tool-panel relative z-20 rounded-xl border border-border bg-card shadow-lg', stickyTop === undefined && 'overflow-hidden')}>
    {/* The whole head folds the panel: its icon and title too, not only the arrow. Controls inside the heading keep their own action. */}
    <header onClick={event => { if ((event.target as HTMLElement).closest('button, a, input, select, textarea, [role="button"], [role="combobox"]')) return; onClose(); }} className={cn('flex cursor-pointer items-center gap-2 border-b border-border px-3 py-2', stickyTop !== undefined && 'sticky z-20 rounded-t-xl bg-card')} style={stickyTop !== undefined ? { top: stickyTop } : undefined}>
      <span className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center', CARD_TOOL_TONES[tone].arrow)}>{icon}</span>
      <h2 className="min-w-0 flex-1 truncate text-base font-bold">{heading ?? title}</h2>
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
      // The lowest visible line: the scrolling card, the screen, or the top of the keyboard, whichever is higher.
      const screen = window.visualViewport ? window.visualViewport.height + window.visualViewport.offsetTop : window.innerHeight;
      const bottom = Math.min(scroller ? scroller.getBoundingClientRect().bottom : screen, screen) - 8;
      el.style.height = `${Math.max(320, Math.round(bottom - el.getBoundingClientRect().top - 2))}px`;
      // The composer at its foot always stays on screen: bring the panel's bottom up to the visible bottom.
      const over = el.getBoundingClientRect().bottom - bottom;
      if (over > 1 && scroller) scroller.scrollTop += over;
    };
    fit();
    // The panel scrolls itself under the toolbar on the next frames: measure again once it settled.
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(fit); });
    const late = window.setTimeout(fit, 950);
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); window.clearTimeout(late); window.removeEventListener('resize', fit); window.visualViewport?.removeEventListener('resize', fit); };
  }, []);
  return <div ref={ref} className="min-h-80">{children}</div>;
}
