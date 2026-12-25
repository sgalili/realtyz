import type { ComponentProps, ReactNode } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** One typing and send bar for every chat: rounded field, round send button. */
export const chatComposerInputClass = 'h-11 min-w-0 flex-1 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0';

export function ChatComposerForm({ onSubmit, children, className }: { onSubmit: () => void; children: ReactNode; className?: string }) {
  return (
    <form
      data-chat-composer
      className={cn('relative flex shrink-0 items-center gap-2 border-t border-border/50 bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3', className)}
      onSubmit={(event) => { event.preventDefault(); onSubmit(); }}
    >
      {children}
    </form>
  );
}

export function ChatComposerField({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex min-h-12 min-w-0 flex-1 items-center gap-0.5 rounded-[24px] bg-whatsapp-bubble-in px-1.5 shadow-xs', className)}>{children}</div>;
}

export function ChatSendButton({ pending = false, className, ...props }: Omit<ComponentProps<typeof Button>, 'children' | 'size'> & { pending?: boolean }) {
  return (
    <Button size="icon" title="שלח" aria-label="שלח" {...props} className={cn('h-11 w-11 shrink-0 rounded-full [&_svg]:!size-5', className)}>
      {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5 -translate-x-px" strokeWidth={2.2} />}
    </Button>
  );
}
