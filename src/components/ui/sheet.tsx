import { DismissLayer, useDismissibleLayer } from './dismissible-layer';
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

const Sheet = (props: React.ComponentProps<typeof SheetPrimitive.Root>) => {
  const layer = useDismissibleLayer(props);
  return <DismissLayer.Provider value={layer.dismiss}><SheetPrimitive.Root {...props} open={layer.open} onOpenChange={layer.onOpenChange} /></DismissLayer.Provider>;
};

const SheetTrigger = SheetPrimitive.Trigger;

const SheetClose = SheetPrimitive.Close;

const SheetPortal = SheetPrimitive.Portal;

export function isPortalledOverlayTarget(target: unknown): boolean {
  return target instanceof Element && !!target.closest('[data-radix-popper-content-wrapper], [data-radix-select-content], [data-radix-select-viewport], [role="listbox"], [role="menu"]');
}

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    className={cn(
      "fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:pointer-events-none",
      className,
    )}
    {...props}
    ref={ref}
  />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const sheetVariants = cva(
  "fixed z-50 gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=closed]:pointer-events-none",
  {
    variants: {
      side: {
        top: "inset-x-0 top-0 border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
        bottom:
          "inset-x-0 bottom-0 border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
        left: "inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm",
        right:
          "inset-y-0 right-0 h-full w-3/4  border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm",
      },
    },
    defaultVariants: {
      side: "right",
    },
  },
);

interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetVariants> {
  /** Lets one caller keep part of the page (e.g. the site header) undimmed. */
  overlayClassName?: string;
  overlayStyle?: React.CSSProperties;
  closeClassName?: string;
  closeStyle?: React.CSSProperties;
  closeAriaLabel?: string;
  handleOnly?: boolean;
  showClose?: boolean;
}

const SheetContent = React.forwardRef<React.ElementRef<typeof SheetPrimitive.Content>, SheetContentProps>(
  ({ side = "right", className, children, overlayClassName, overlayStyle, closeClassName, closeStyle, closeAriaLabel = "סגירה", handleOnly = false, showClose = true, ...props }, ref) => {
    const dismiss = React.useContext(DismissLayer);
    return (
    <SheetPortal>
      <SheetOverlay className={overlayClassName} style={overlayStyle} onPointerDown={event => { if (!handleOnly && event.target === event.currentTarget) dismiss(); }} />
      <SheetPrimitive.Content ref={ref} className={cn(sheetVariants({ side }), className)} {...props} onPointerDownOutside={event => { if (handleOnly) { event.preventDefault(); return; } if (isPortalledOverlayTarget(event.target)) { event.preventDefault(); return; } dismiss(); }} onInteractOutside={event => { if (handleOnly) { event.preventDefault(); return; } if (isPortalledOverlayTarget(event.target)) event.preventDefault(); }} onEscapeKeyDown={event => { if (handleOnly) event.preventDefault(); else dismiss(); }} data-site-dialog>
        {children}
        {showClose && <SheetPrimitive.Close
          onClick={dismiss}
          aria-label={closeAriaLabel}
          style={closeStyle}
          className={cn("absolute right-[calc(1rem+5px)] top-[calc(1rem-5px)] bg-transparent border-none shadow-none opacity-70 transition-opacity hover:opacity-100 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none", closeClassName)}
        >
          <X className="h-4 w-4" />
          <span className="sr-only">{closeAriaLabel}</span>
        </SheetPrimitive.Close>}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
  },
);
SheetContent.displayName = SheetPrimitive.Content.displayName;

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-2 text-center sm:text-left", className)} {...props} />
);
SheetHeader.displayName = "SheetHeader";

const SheetFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-row items-center justify-between gap-3", className)} {...props} data-dialog-actions />
);
SheetFooter.displayName = "SheetFooter";

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title ref={ref} className={cn("text-lg font-semibold text-foreground", className)} {...props} />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetOverlay,
  SheetPortal,
  SheetTitle,
  SheetTrigger,
};
