import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

/** Only visible recipient rows mount; the heading and search remain outside this scroll owner. */
export function WaRecipientList<T extends { id: string }>({ rows, renderRow, label, onVisibleIds, pageScroll = false, reserveBelow = 0 }: {
  rows: T[]; renderRow: (row: T, index: number) => ReactNode; label: string; onVisibleIds?: (ids: string[]) => void;
  /** The rows flow in the page and scroll with it, instead of trapping the scroll in a box of their own. */
  pageScroll?: boolean;
  /** Room kept under the boxed list for a control that follows it, such as the continue button. */
  reserveBelow?: number;
}) {
  if (pageScroll) return <PageScrollList rows={rows} renderRow={renderRow} label={label} onVisibleIds={onVisibleIds} />;
  return <BoxedRecipientList rows={rows} renderRow={renderRow} label={label} onVisibleIds={onVisibleIds} reserveBelow={reserveBelow} />;
}

function PageScrollList<T extends { id: string }>({ rows, renderRow, label, onVisibleIds }: { rows: T[]; renderRow: (row: T, index: number) => ReactNode; label: string; onVisibleIds?: (ids: string[]) => void }) {
  const ids = rows.slice(0, 8).map(row => row.id).join(',');
  useEffect(() => { const timer = setTimeout(() => onVisibleIds?.(ids ? ids.split(',') : []), 350); return () => clearTimeout(timer); }, [ids, onVisibleIds]);
  return <div role="region" aria-label={label} data-total-rows={rows.length}>{rows.map((row, index) => <div key={row.id} className="min-h-16">{renderRow(row, index)}</div>)}</div>;
}

function BoxedRecipientList<T extends { id: string }>({ rows, renderRow, label, onVisibleIds, reserveBelow }: {
  rows: T[]; renderRow: (row: T, index: number) => ReactNode; label: string; onVisibleIds?: (ids: string[]) => void; reserveBelow: number;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const [availableHeight, setAvailableHeight] = useState(360);
  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const top = element.getBoundingClientRect().top;
        const dock = document.querySelector('.wa-campaign-send-dock');
        const footer = document.querySelector('.auth-page-footer');
        const boundary = dock?.getBoundingClientRect().top ?? footer?.getBoundingClientRect().top ?? window.innerHeight;
        setAvailableHeight(Math.max(0, boundary - top - 10));
      });
    };
    const observer = new ResizeObserver(measure);
    for (let parent = element.parentElement; parent; parent = parent.parentElement) observer.observe(parent);
    // Loading notices and filters can move the list without changing its immediate parent's size.
    const mutations = new MutationObserver(measure);
    const main = element.closest('main');
    if (main) mutations.observe(main, { childList: true, subtree: true });
    const dock = document.querySelector('.wa-campaign-send-dock');
    if (dock) observer.observe(dock);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    window.visualViewport?.addEventListener('resize', measure);
    measure();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); mutations.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); window.visualViewport?.removeEventListener('resize', measure); };
  }, []);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroll.current,
    initialRect: { width: 320, height: 360 }, estimateSize: () => 64, getItemKey: index => rows[index]?.id ?? index, overscan: 6 });
  const items = virtual.getVirtualItems();
  const offset = virtual.scrollOffset ?? 0;
  const ids = items.filter(item => item.end > offset && item.start < offset + (scroll.current?.clientHeight ?? 360)).slice(0, 8).map(item => rows[item.index]?.id).filter((id): id is string => !!id).join(',');
  useEffect(() => { const timer = setTimeout(() => onVisibleIds?.(ids ? ids.split(',') : []), 350); return () => clearTimeout(timer); }, [ids, onVisibleIds]);
  const first = rows[0]?.id;
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [first]);
  return <div ref={scroll} role="region" aria-label={label} data-total-rows={rows.length} className="overflow-y-auto overscroll-contain"
    style={{ height: Math.max(0, availableHeight - reserveBelow) }}>
    <div className="relative w-full" style={{ height: virtual.getTotalSize() }}>
      {items.map(item => {
        const row = rows[item.index];
        if (!row) return null;
        return <div key={item.key} data-index={item.index} ref={virtual.measureElement} className="absolute inset-x-0 top-0 min-h-16"
          style={{ transform: `translateY(${item.start}px)` }}>{renderRow(row, item.index)}</div>;
      })}
    </div>
  </div>;
}