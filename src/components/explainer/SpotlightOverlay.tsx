import { useEffect, useState } from 'react';

type Rect = { x: number; y: number; w: number; h: number };

/** Finds the first visible element for a selector, or null. */
export function findTarget(selector?: string): HTMLElement | null {
  if (!selector || typeof document === 'undefined') return null;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** Tracks the target's box while the page scrolls or resizes. */
export function useTargetRect(selector?: string): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);
  useEffect(() => {
    if (!selector) { setRect(null); return; }
    let frame = 0;
    const read = () => {
      const el = findTarget(selector);
      if (!el) { setRect(null); return; }
      const r = el.getBoundingClientRect();
      setRect((prev) => (prev && Math.abs(prev.x - r.x) < 0.5 && Math.abs(prev.y - r.y) < 0.5 && Math.abs(prev.w - r.width) < 0.5 && Math.abs(prev.h - r.height) < 0.5 ? prev : { x: r.x, y: r.y, w: r.width, h: r.height }));
    };
    const el = findTarget(selector);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const loop = () => { read(); frame = window.requestAnimationFrame(loop); };
    loop();
    return () => window.cancelAnimationFrame(frame);
  }, [selector]);
  return rect;
}

/** Dims the whole screen and cuts a soft hole with a pulsing gold ring around the target. */
export function SpotlightOverlay({ rect, padding = 8, radius = 14 }: { rect: Rect | null; padding?: number; radius?: number }) {
  const hole = rect ? { x: rect.x - padding, y: rect.y - padding, w: rect.w + padding * 2, h: rect.h + padding * 2 } : null;
  return (
    <div aria-hidden className="explainer-overlay pointer-events-none fixed inset-0 z-[90]">
      <svg className="h-full w-full" preserveAspectRatio="none">
        <defs>
          <mask id="explainer-hole">
            <rect width="100%" height="100%" fill="white" />
            {hole && <rect className="explainer-hole" x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={radius} fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" style={{ fill: "hsl(var(--brand-deep) / 0.74)" }} mask="url(#explainer-hole)" />
      </svg>
      {hole && (
        <span
          className="explainer-ring absolute rounded-[14px]"
          style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }}
        />
      )}
    </div>
  );
}
