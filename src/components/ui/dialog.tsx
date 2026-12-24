import { DismissLayer, dismissOuterLayerOnly, useDismissibleLayer } from './dismissible-layer';
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import { usePersonalLanguage, localizeControlNode } from '@/i18n/personalLanguage';

/** `inline`: the dialog opens inside the page content area (under the header, beside the menu) instead of as a popup. */
const InlineDialog = React.createContext(false);

const Dialog = ({ inline = false, ...props }: React.ComponentProps<typeof DialogPrimitive.Root> & { inline?: boolean }) => {
  const layer = useDismissibleLayer(props);
  // An inline dialog belongs to its page: moving to another page closes it.
  const close = React.useRef(layer.onOpenChange); close.current = layer.onOpenChange;
  React.useEffect(() => {
    if (!inline || !layer.open || typeof window === 'undefined') return;
    const start = window.location.pathname;
    const t = window.setInterval(() => { if (window.location.pathname !== start) close.current?.(false); }, 400);
    return () => window.clearInterval(t);
  }, [inline, layer.open]);
  return <InlineDialog.Provider value={inline}><DismissLayer.Provider value={layer.dismiss}><DialogPrimitive.Root {...props} modal={inline ? false : props.modal} open={layer.open} onOpenChange={layer.onOpenChange} /></DismissLayer.Provider></InlineDialog.Provider>;
};

/** Follows the page's content area (<main>), so an inline dialog covers exactly it and nothing else. */
function useMainRect(active: boolean) {
  const [rect, setRect] = React.useState<{ top: number; left: number; width: number; height: number } | null>(null);
  React.useEffect(() => {
    if (!active) return;
    const main = document.querySelector('main.realtyz-main-surface') as HTMLElement | null;
    const update = () => { const r = (main ?? document.body).getBoundingClientRect(); const top = Math.max(0, r.top); setRect({ top, left: r.left, width: r.width, height: (main ? r.bottom : window.innerHeight) - top }); };
    update();
    const ro = new ResizeObserver(update); if (main) ro.observe(main);
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    return () => { ro.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [active]);
  return rect;
}

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:pointer-events-none",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { overlayClassName?: string }
>(({ className, children, overlayClassName, ...props }, ref) => {
  const dismiss = React.useContext(DismissLayer);
  const inline = React.useContext(InlineDialog);
  const rect = useMainRect(inline);
  if (inline) return (
  <DialogPortal>
    <DialogPrimitive.Content
      ref={ref}
      {...props}
      className={cn("fixed z-20 grid grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto bg-background px-[15px] pb-8 pt-3", className, "!max-h-none !max-w-none !translate-x-0 !translate-y-0 !rounded-none !border-0 !shadow-none")}
      style={{ ...props.style, top: rect?.top ?? 0, left: rect?.left ?? 0, width: rect?.width ?? '100%', height: rect?.height ?? '100%' }}
      onPointerDownOutside={event => { props.onPointerDownOutside?.(event); event.preventDefault(); }}
      onInteractOutside={event => { props.onInteractOutside?.(event); event.preventDefault(); }}
      onEscapeKeyDown={event => { props.onEscapeKeyDown?.(event); dismissOuterLayerOnly(event, dismiss); }}
      data-site-dialog
      data-inline-dialog
    >
      <div className="sticky top-0 z-50 -mb-11 justify-self-end"><DialogPrimitive.Close onClick={dismiss} className="flex h-11 w-11 items-center justify-center bg-transparent text-muted-foreground opacity-90 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
        <X className="h-5 w-5" />
        <span className="sr-only">סגירה</span>
      </DialogPrimitive.Close></div>
      {children}
    </DialogPrimitive.Content>
  </DialogPortal>
  );
  return (
  <DialogPortal>
    <DialogOverlay className={overlayClassName} />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed left-[50%] top-[50%] z-50 grid grid-cols-[minmax(0,1fr)] w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] data-[state=closed]:pointer-events-none sm:rounded-lg",
        className,
      )}
      {...props}
      onPointerDownOutside={event => { props.onPointerDownOutside?.(event); dismissOuterLayerOnly(event, dismiss); }}
      onInteractOutside={event => { props.onInteractOutside?.(event); dismissOuterLayerOnly(event, dismiss); }}
      onEscapeKeyDown={event => { props.onEscapeKeyDown?.(event); dismissOuterLayerOnly(event, dismiss); }}
      data-site-dialog
    >
      <div className="sticky top-0 z-50 -mb-11 justify-self-end"><DialogPrimitive.Close onClick={dismiss} className="sticky top-0 z-50 -mb-11 flex h-11 w-11 items-center justify-center justify-self-end bg-transparent border-none shadow-none text-muted-foreground opacity-90 transition-opacity hover:opacity-100 hover:bg-transparent focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none">
        <X className="h-[18px] w-[18px]" />
        <span className="sr-only">סגירה</span>
      </DialogPrimitive.Close></div>
      {children}
    </DialogPrimitive.Content>
  </DialogPortal>
);
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col items-center space-y-1.5 text-center", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-row items-center justify-between gap-3", className)} {...props} data-dialog-actions />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => {
  const { gender } = usePersonalLanguage();
  return <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold leading-none tracking-tight", className)}
    {...props}
  >{localizeControlNode(props.children, gender)}</DialogPrimitive.Title>;
});
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
