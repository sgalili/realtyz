import { Bell, Plus, type LucideProps } from 'lucide-react';

/** A small solid circle with a number, sitting on the icon's top right corner (open tasks, unread chats). */
export function ToolCountBadge({ count }: { count: number }) {
  return <span aria-hidden="true" className="tool-count absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#ef4444] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-background">{count > 99 ? '99+' : count}</span>;
}

/** Bell with a plus; when the client already has open tasks the plus becomes their count. */
export function TaskBellIcon({ className, count = 0, plus = true, ...props }: LucideProps & { count?: number; plus?: boolean }) {
  return (
    <span className="relative inline-flex shrink-0">
      <Bell className={className} {...props} />
      {count > 0 ? <ToolCountBadge count={count} /> : plus ? <Plus aria-hidden="true" className="tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 text-current" strokeWidth={3} /> : null}
    </span>
  );
}
