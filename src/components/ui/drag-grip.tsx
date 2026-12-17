import { GripHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The one drag handle for every panel whose height can be dragged: a raised pill with two rows of dots. */
export function DragGrip({ className }: { className?: string }) {
  return <span aria-hidden className={cn('pointer-events-none flex h-5 w-12 items-center justify-center rounded-full border border-border bg-background shadow-sm', className)}>
    <GripHorizontal className="h-4 w-4 text-muted-foreground" strokeWidth={2.5} />
  </span>;
}
