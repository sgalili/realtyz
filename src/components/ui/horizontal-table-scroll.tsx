import { createContext, forwardRef, useContext, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { tableWheelPosition } from '@/lib/tableWheel';
import { tableOverflowState } from '@/lib/tableOverflow';

const TableScrollOwner = createContext(false);

/** A single native two-axis scroll owner, including when wrappers are nested. */
export const HorizontalTableScroll = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ children, className, ...props }, ref) => {
    const alreadyOwned = useContext(TableScrollOwner);
    const owner = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
      const element = owner.current;
      if (!element) return;
      const updatePanels = () => {
        element.style.setProperty('--table-viewport-width', `${element.clientWidth}px`);
        element.style.setProperty('--table-viewport-height', `${element.clientHeight}px`);
        const rtl = getComputedStyle(element).direction === 'rtl';
        const overflow = tableOverflowState({ scrollLeft: element.scrollLeft, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, rtl });
        element.dataset.tableDirection = rtl ? 'rtl' : 'ltr';
        element.dataset.overflowStart = String(overflow.start);
        element.dataset.overflowEnd = String(overflow.end);
        const head = element.querySelector('thead');
        element.style.setProperty('--table-head-h', `${head ? head.getBoundingClientRect().height : 0}px`);
      };
      updatePanels();
      const resize = new ResizeObserver(updatePanels);
      resize.observe(element);
      const table = element.querySelector('table');
      if (table) resize.observe(table);
      const wheel = (event: WheelEvent) => {
        if (event.ctrlKey || event.defaultPrevented) return;
        // Preserve native scrolling in independently scrollable expanded content.
        let target = event.target instanceof HTMLElement ? event.target : null;
        while (target && target !== element) {
          const css = getComputedStyle(target);
          const horizontal = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
          if ((horizontal && /(auto|scroll)/.test(css.overflowX) && target.scrollWidth > target.clientWidth) || (!horizontal && /(auto|scroll)/.test(css.overflowY) && target.scrollHeight > target.clientHeight)) return;
          target = target.parentElement;
        }
        if (event.target instanceof HTMLElement && event.target.closest('[data-table-fixed-panel]') && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
        const next = tableWheelPosition({ left: element.scrollLeft, top: element.scrollTop, maxX: element.scrollWidth - element.clientWidth, maxY: element.scrollHeight - element.clientHeight, rtl: getComputedStyle(element).direction === 'rtl' }, event.deltaX * scale, event.deltaY * scale, event.shiftKey);
        if (next.left === element.scrollLeft && next.top === element.scrollTop) return;
        // Consume only movements the table can make, instead of handing them to a preview host.
        event.preventDefault();
        event.stopPropagation();
        element.scrollLeft = next.left;
        element.scrollTop = next.top;
        updatePanels();
      };
      // Touch gestures lock to the first dominant axis; the other axis is held in place.
      let gesture: { x: number; y: number; left: number; top: number; axis: 'x' | 'y' | null; panel: boolean } | null = null;
      let releaseTimer: ReturnType<typeof setTimeout> | undefined;
      const start = (event: TouchEvent) => {
        // A new header gesture must not inherit a body's previous momentum lock.
        clearTimeout(releaseTimer);
        touching = true;
        element.style.overflowX = ''; element.style.overflowY = '';
        if (event.touches.length !== 1) { gesture = null; return; }
        const t = event.touches[0];
        gesture = { x: t.clientX, y: t.clientY, left: element.scrollLeft, top: element.scrollTop, axis: null, panel: event.target instanceof HTMLElement && !!event.target.closest('[data-table-fixed-panel]') };
      };
      const move = (event: TouchEvent) => {
        if (!gesture || gesture.axis || event.touches.length !== 1) return;
        const t = event.touches[0];
        const dx = Math.abs(t.clientX - gesture.x), dy = Math.abs(t.clientY - gesture.y);
        if (dx + dy < 6) return;
        gesture.axis = dx > dy ? 'x' : 'y';
        // While moving up or down the table cannot move sideways (and the other way round), not even diagonally.
        if (!gesture.panel) { if (gesture.axis === 'y') element.style.overflowX = 'hidden'; else element.style.overflowY = 'hidden'; }
      };
      const unlock = () => { element.style.overflowX = ''; element.style.overflowY = ''; gesture = null; };
      let touching = false;
      const scroll = () => {
        // The lock holds through the momentum and is released once the table comes to rest.
        if (gesture?.axis && !touching) { clearTimeout(releaseTimer); releaseTimer = setTimeout(unlock, 180); }
        if (gesture?.axis) {
          if ((gesture.panel || gesture.axis === 'y') && element.scrollLeft !== gesture.left) element.scrollLeft = gesture.left;
          if (!gesture.panel && gesture.axis === 'x' && element.scrollTop !== gesture.top) element.scrollTop = gesture.top;
        }
        updatePanels();
      };
      const end = () => {
        // Keep the lock through momentum, then release when scrolling stops.
        touching = false;
        clearTimeout(releaseTimer);
        releaseTimer = setTimeout(unlock, 250);
      };
      element.addEventListener('wheel', wheel, { passive: false });
      element.addEventListener('touchstart', start, { passive: true });
      element.addEventListener('touchmove', move, { passive: true });
      element.addEventListener('touchend', end, { passive: true });
      element.addEventListener('touchcancel', end, { passive: true });
      element.addEventListener('scroll', scroll, { passive: true });
      return () => {
        resize.disconnect();
        clearTimeout(releaseTimer);
        element.removeEventListener('wheel', wheel);
        element.removeEventListener('touchstart', start);
        element.removeEventListener('touchmove', move);
        element.removeEventListener('touchend', end);
        element.removeEventListener('touchcancel', end);
        element.removeEventListener('scroll', scroll);
      };
    }, [alreadyOwned]);
    if (alreadyOwned) return <>{children}</>;
    return <TableScrollOwner.Provider value={true}>
      <div ref={node => { owner.current = node; if (typeof ref === 'function') ref(node); else if (ref) ref.current = node; }} data-table-scroll tabIndex={0} className={cn('app-table-scroll relative min-h-0 min-w-0 w-full max-w-full', className)} {...props}>
        {/* No edge arrows or fades: the table scrolls without visual hints (user request). */}
        {children}
      </div>
    </TableScrollOwner.Provider>;
  },
);
HorizontalTableScroll.displayName = 'HorizontalTableScroll';

type PageFade = { left: number; right: number; top: number; height: number; start: boolean; end: boolean; rtl: boolean };

/** Tables whose page owns scrolling: no edge fade anymore (user request), kept as a pass-through. */
export function PageTableOverflowFade({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function FixedTablePanel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-table-fixed-panel className={cn('sticky start-0 w-[var(--table-viewport-width)] min-w-0 max-w-none', className)} {...props} />;
}