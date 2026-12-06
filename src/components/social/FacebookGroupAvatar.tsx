import { useState } from 'react';
import { Users } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Consistent crisp-square Facebook group image with a neutral fallback. */
export function FacebookGroupAvatar({
  src,
  className,
  iconClassName,
}: {
  src?: string | null;
  className?: string;
  iconClassName?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = !!src && failedSrc !== src;
  const classes = cn('aspect-square h-8 w-8 shrink-0 rounded-none', className);

  if (!showImage) {
    return (
      <span className={cn(classes, 'flex items-center justify-center bg-muted')} aria-hidden="true">
        <Users className={cn('h-4 w-4 text-muted-foreground', iconClassName)} />
      </span>
    );
  }

  return (
    <img
      src={src ?? undefined}
      alt=""
      className={cn(classes, 'object-cover')}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src ?? null)}
    />
  );
}
