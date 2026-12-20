import { Bot } from 'lucide-react';
import { cn } from '@/lib/utils';

export type MessageMode = 'auto' | 'semi' | 'off';

/** Frame colors of the answer mode at the time a message was written. */
export const MESSAGE_MODE_COLOR: Record<MessageMode, string> = { auto: '#16a34a', semi: '#f97316', off: '#9ca3af' };
export const MESSAGE_MODE_LABEL: Record<MessageMode, string> = { auto: 'נשלחה אוטומטית', semi: 'טיוטה שאושרה ונשלחה', off: 'נשלחה ידנית' };

/**
 * A small square picture of who sent a message: a 2px white gap, then a 2px frame in the mode color
 * (green automatic, orange semi automatic, grey manual). Without a mode the frame is a quiet hairline.
 */
export function MessageModeAvatar({ src, mode, size = 20, title, fallback, className }: {
  src?: string | null;
  mode?: MessageMode | null;
  size?: number;
  title?: string;
  /** Shown when there is no picture: usually the first letter of the name. */
  fallback?: string;
  className?: string;
}) {
  const label = title ?? (mode ? MESSAGE_MODE_LABEL[mode] : undefined);
  return <span
    role={label ? 'img' : undefined}
    aria-label={label}
    title={label}
    data-message-mode={mode ?? 'none'}
    className={cn('relative inline-flex shrink-0', className)}
    style={{ width: size, height: size }}
  >
    {src
      ? <img src={src} alt="" loading="lazy" className="h-full w-full rounded-sm object-cover" />
      : <span aria-hidden className="flex h-full w-full items-center justify-center rounded-sm bg-muted text-[10px] font-bold text-muted-foreground">{(fallback ?? '?').trim().charAt(0) || '?'}</span>}
    {(mode === 'auto' || mode === 'semi') && <Bot aria-hidden className="absolute -right-1.5 -top-1.5 h-3 w-3" style={{ color: mode === 'auto' ? '#00e640' : '#f97316' }} strokeWidth={2.6} />}
  </span>;
}
