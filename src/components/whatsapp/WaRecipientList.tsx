import { useEffect, useRef, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

/** Only visible recipient rows mount; the heading and search remain outside this scroll owner. */
export function WaRecipientList<T extends { id: string }>({ rows, renderRow, label, onVisibleIds }: {
  rows: T[]; renderRow: (row: T, index: number) => ReactNode; label: string; onVisibleIds?: (ids: string[]) => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroll.current,
    initialRect: { width: 320, height: 360 }, estimateSize: () => 64, getItemKey: index => rows[index]?.id ?? index, overscan: 6 });
  const items = virtual.getVirtualItems();
  const offset = virtual.scrollOffset ?? 0;
  const ids = items.filter(item => item.end > offset && item.start < offset + (scroll.current?.clientHeight ?? 360)).slice(0, 8).map(item => rows[item.index]?.id).filter((id): id is string => !!id).join(',');
  useEffect(() => { const timer = setTimeout(() => onVisibleIds?.(ids ? ids.split(',') : []), 350); return () => clearTimeout(timer); }, [ids, onVisibleIds]);
  const first = rows[0]?.id;
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [first]);
  return <div ref={scroll} role="region" aria-label={label} data-total-rows={rows.length} className="max-h-[45dvh] overflow-y-auto overscroll-contain"
    style={{ height: Math.min(rows.length * 64, 420) }}>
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