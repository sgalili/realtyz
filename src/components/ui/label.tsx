import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { usePersonalLanguage, localizeControlNode } from '@/i18n/personalLanguage';

const labelVariants = cva("text-base font-medium leading-tight peer-disabled:cursor-not-allowed peer-disabled:opacity-70");

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> & VariantProps<typeof labelVariants>
>(({ className, ...props }, ref) => {
  const { gender } = usePersonalLanguage();
  return <LabelPrimitive.Root ref={ref} className={cn(labelVariants(), className)} {...props}>{localizeControlNode(props.children, gender)}</LabelPrimitive.Root>;
});
Label.displayName = LabelPrimitive.Root.displayName;

export { Label };
