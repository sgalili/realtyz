import * as React from 'react';

type LayerProps = { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void };
export const DismissLayer = React.createContext<() => void>(() => {});
/** Dismissal changes presentation only; it never cancels the operation started by the caller. */
export function useDismissibleLayer(props: LayerProps) {
  const [localOpen, setLocalOpen] = React.useState(props.defaultOpen ?? false);
  const [dismissed, setDismissed] = React.useState(false);
  React.useEffect(() => { if (!props.open) setDismissed(false); }, [props.open]);
  const onOpenChange = (open: boolean) => {
    setLocalOpen(open);
    setDismissed(!open);
    props.onOpenChange?.(open);
  };
  return { open: !dismissed && (props.open ?? localOpen), onOpenChange, dismiss: () => onOpenChange(false) };
}
