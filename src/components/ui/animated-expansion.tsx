import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { revealExpanded } from '@/lib/revealExpanded';

export function AnimatedExpansion({ open, children, className, id, autoReveal = true, duration = 0.28 }: { open: boolean; children: ReactNode; className?: string; id?: string; autoReveal?: boolean; duration?: number }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  return <AnimatePresence initial={false}>
    {open && <motion.div ref={ref} id={id} key="content" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      onAnimationComplete={(def) => { if (autoReveal && typeof def === 'object' && def && (def as { height?: unknown }).height === 'auto') revealExpanded(ref.current); }}
      transition={{ duration: reduced ? 0 : duration, ease: [0.22, 1, 0.36, 1] }} className={cn('min-w-0 overflow-hidden', className)}>
      {children}
    </motion.div>}
  </AnimatePresence>;
}
