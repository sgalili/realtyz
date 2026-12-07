import * as React from 'react';

type LayerProps = { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void };
export const DismissLayer = React.createContext<() => void>(() => {});
/** Dismissal changes presentation only; it never cancels the operation started by the caller. */
export function useDismissibleLayer(props: LayerProps) {
  const [localOpen, setLocalOpen] = React.useState(props.defaultOpen ?? false);
  const [dismissed, setDismissed] = React.useState(false);
  const [prevOpen, setPrevOpen] = React.useState(props.open);
  // Reset during render whenever the controlled open value changes, so a late
  // dismissal (Escape/outside/overlay firing after close) can never block the next open.
  if (prevOpen !== props.open) {
    setPrevOpen(props.open);
    if (dismissed) setDismissed(false);
  }
  const onOpenChange = (open: boolean) => {
    setLocalOpen(open);
    // Only hide locally while the caller still reports open; once closed there is nothing to dismiss.
    setDismissed(!open && (props.open ?? true));
    props.onOpenChange?.(open);
  };
  return { open: !dismissed && (props.open ?? localOpen), onOpenChange, dismiss: () => onOpenChange(false) };
}
