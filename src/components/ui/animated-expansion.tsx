import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { revealExpanded } from '@/lib/revealExpanded';

/**
 * Height expansion without overshoot. `natural` uses a slower, soft deceleration for opening and a gentle ease for closing,
 * and once fully open lets content overflow so sticky children (a card's toolbar) stay pinned while the page scrolls.
 */
export function AnimatedExpansion({ open, children, className, id, autoReveal = true, duration = 0.28, natural = false }: { open: boolean; children: ReactNode; className?: string; id?: string; autoReveal?: boolean; duration?: number; natural?: boolean }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(false);
  const openTime = reduced ? 0 : natural ? 0.62 : duration;
  const closeTime = reduced ? 0 : natural ? 0.5 : duration;
  const openEase = natural ? [0.16, 1, 0.3, 1] as const : [0.22, 1, 0.36, 1] as const;
  const closeEase = natural ? [0.45, 0, 0.25, 1] as const : [0.22, 1, 0.36, 1] as const;
  return <AnimatePresence initial={false}>
    {open && <motion.div ref={ref} id={id} key="content" initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1, transition: { height: { duration: openTime, ease: openEase }, opacity: { duration: openTime * 0.7, ease: 'easeOut' } } }}
      exit={{ height: 0, opacity: 0, transition: { height: { duration: closeTime, ease: closeEase }, opacity: { duration: closeTime * 0.8, ease: 'easeIn' } } }}
      onAnimationStart={() => setSettled(false)}
      onAnimationComplete={(def) => { const opened = typeof def === 'object' && def && (def as { height?: unknown }).height === 'auto'; if (opened) { setSettled(true); if (autoReveal) revealExpanded(ref.current); } }}
      className={cn('min-w-0', natural ? (settled ? 'overflow-visible' : 'overflow-clip') : 'overflow-hidden', className)}>
      {children}
    </motion.div>}
  </AnimatePresence>;
}
