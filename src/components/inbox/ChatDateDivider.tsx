import { formatChatDayLabel } from '@/lib/chatDateDividers';

export function ChatDateDivider({ date }: { date: unknown }) {
  const label = formatChatDayLabel(date);
  if (!label) return null;
  return (
    <div className="my-4 flex w-full items-center gap-3" role="separator" aria-label={label}>
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
      <time className="shrink-0 rounded-full bg-muted px-3 py-1 text-center text-xs font-medium text-muted-foreground">
        {label}
      </time>
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </div>
  );
}
