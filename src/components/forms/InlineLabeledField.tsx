import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type FieldControlProps = {
  className?: string;
  placeholder?: string;
  'aria-label'?: string;
};

/**
 * Keeps the field name inside its control and the relevant icon at the edge.
 * Existing values remain unchanged; only presentation and accessible labeling
 * are supplied to the wrapped input, picker, textarea or select.
 */
export function InlineLabeledField({
  icon,
  label,
  children,
  className,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  let control = children;
  if (isValidElement(children)) {
    const child = children as ReactElement<FieldControlProps>;
    control = cloneElement(child, {
      'aria-label': child.props['aria-label'] ?? label,
      placeholder: child.props.placeholder ?? label,
      className: cn(child.props.className, 'pr-9'),
    });
  }

  return (
    <div className={cn('relative [&_button]:pr-9', className)}>
      <span className="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" aria-hidden="true">
        {icon}
      </span>
      {control}
    </div>
  );
}
