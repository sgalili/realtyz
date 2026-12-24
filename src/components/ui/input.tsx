import * as React from "react";

import { cn } from "@/lib/utils";
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { formatPhoneAsTyped } from '@/lib/formatPhone';
import { FieldClearButton, clearNativeField, splitLayoutClasses } from './field-clear';

const CLEARABLE_TYPES = new Set([undefined, 'text', 'search', 'tel', 'email', 'url']);

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input"> & { clearable?: boolean }>(
  ({ className, type, clearable = true, ...props }, ref) => {
    const { command } = usePersonalLanguage();
    const inner = React.useRef<HTMLInputElement | null>(null);
    const setRef = React.useCallback((node: HTMLInputElement | null) => {
      inner.current = node;
      if (typeof ref === 'function') ref(node); else if (ref) ref.current = node;
    }, [ref]);
    // Every controlled text field gets an X at its start once it has content (codes of up to 6 digits excluded).
    const canClear = clearable && CLEARABLE_TYPES.has(type) && props.value !== undefined && !(props.maxLength != null && props.maxLength <= 6);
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
    const hasValue = canClear && String(props.value ?? '').length > 0 && !props.disabled && !props.readOnly;
    const layout = canClear ? splitLayoutClasses(className) : { wrapper: '', field: className ?? '' };
    const input = (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-lg ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground outline-hidden focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-base",
          layout.field,
          hasValue && '!ps-8',
        )}
        ref={setRef}
        {...props}
        placeholder={command(props.placeholder)}
        aria-label={command(props['aria-label'])}
      />
    );
    if (!canClear) return input;
    return <div className={cn('relative w-full min-w-0', layout.wrapper)} data-clearable-field>
      {input}
      {hasValue && <FieldClearButton className="start-1.5 top-1/2 -translate-y-1/2" onClear={() => clearNativeField(inner.current)} />}
    </div>;
  },
);
Input.displayName = "Input";

export { Input };
