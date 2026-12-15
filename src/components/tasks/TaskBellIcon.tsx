import { Bell, Plus, type LucideProps } from 'lucide-react';

export function TaskBellIcon({ className, ...props }: LucideProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <Bell className={className} {...props} />
      <Plus aria-hidden="true" className="tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full bg-background text-current" strokeWidth={3} />
    </span>
  );
}
