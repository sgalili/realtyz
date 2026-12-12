import { useRef, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

/** Only visible recipient rows mount; the heading and search remain outside this scroll owner. */
export function WaRecipientList<T extends { id: string }>({ rows, renderRow, label }: {
  rows: T[]; renderRow: (row: T, index: number) => ReactNode; label: string;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroll.current,
    estimateSize: () => 64, getItemKey: index => rows[index]?.id ?? index, overscan: 6 });
  return <div ref={scroll} role="region" aria-label={label} className="max-h-[45dvh] overflow-y-auto overscroll-contain"
    style={{ height: Math.min(rows.length * 64, 420) }}>
    <div className="relative w-full" style={{ height: virtual.getTotalSize() }}>
      {virtual.getVirtualItems().map(item => {
        const row = rows[item.index];
        if (!row) return null;
        return <div key={item.key} data-index={item.index} ref={virtual.measureElement} className="absolute inset-x-0 top-0 min-h-16"
          style={{ transform: `translateY(${item.start}px)` }}>{renderRow(row, item.index)}</div>;
      })}
    </div>
  </div>;
}