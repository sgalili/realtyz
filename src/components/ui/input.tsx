import * as React from "react";

import { cn } from "@/lib/utils";
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { formatPhoneAsTyped } from '@/lib/formatPhone';

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    const { command } = usePersonalLanguage();
    // Every phone field takes any Israeli form (+972, 972, spaces, a paste from WhatsApp) and shows 05X-XXXXXXX.
    // data-phone-raw opts a field out.
    const phoneField = (type === 'tel' || props.inputMode === 'tel') && !(props as Record<string, unknown>)['data-phone-raw'];
    if (phoneField) {
      const { onChange } = props;
      props = {
        ...props,
        maxLength: props.maxLength != null && props.maxLength < 11 ? 11 : props.maxLength,
        onChange: onChange ? (event: React.ChangeEvent<HTMLInputElement>) => {
          const next = formatPhoneAsTyped(event.target.value);
          if (next !== event.target.value) event.target.value = next;
          onChange(event);
        } : onChange,
      };
    }
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-lg ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground outline-hidden focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-base",
          className,
        )}
        ref={ref}
        {...props}
        placeholder={command(props.placeholder)}
        aria-label={command(props['aria-label'])}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
