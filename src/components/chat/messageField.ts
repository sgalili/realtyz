/** Insert into the user's selection without losing surrounding content. */
export function insertMessageText(value: string, text: string, start: number, end: number, maxLength?: number) {
  const from = Math.max(0, Math.min(value.length, start));
  const to = Math.max(from, Math.min(value.length, end));
  const next = value.slice(0, from) + text + value.slice(to);
  if (maxLength !== undefined && maxLength >= 0 && next.length > maxLength) return null;
  return { value: next, cursor: from + text.length };
}

export function updateMessageField(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  if (field.disabled || field.readOnly || !field.isConnected) return false;
  const next = insertMessageText(field.value, text, field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, field.hasAttribute('maxlength') ? field.maxLength : undefined);
  if (!next) return false;
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (!setter) return false;
  setter.call(field, next.value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
  field.setSelectionRange(next.cursor, next.cursor);
  return true;
}