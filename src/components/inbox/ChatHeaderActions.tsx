import { useState, type CSSProperties, type ReactNode } from 'react';
import { MoreVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export function ChatHeaderActions({ children, label = 'פעולות שיחה', triggerClassName = '', compactText = false, trigger }: { children: ReactNode; label?: string; triggerClassName?: string; compactText?: boolean; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <span className="inline-flex shrink-0" onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button variant="ghost" size="icon" className={cn('h-11 w-11 shrink-0', triggerClassName)} aria-label={label} title={label}>{trigger ?? <MoreVertical className="h-5 w-5" />}</Button></PopoverTrigger><PopoverContent data-action-menu forceMount align="end" dir="rtl" style={compactText ? { '--action-menu-font-increase': '1px' } as CSSProperties : {}} onCloseAutoFocus={event => event.preventDefault()} onClickCapture={event => { const button = (event.target as HTMLElement).closest('button'); if (button && !button.disabled) queueMicrotask(() => setOpen(false)); }} className={`flex w-72 flex-col gap-1 p-2 data-[state=closed]:hidden [&>button]:h-11 [&>button]:w-full [&>button]:justify-start [&>button]:gap-2 ${compactText ? '[&>button]:text-sm' : '[&>button]:text-base'}`}>{children}</PopoverContent></Popover></span>;
}