import { format, isValid } from 'date-fns';

/** Keep incomplete activity records visible without inventing a timestamp. */
export function formatAdminDateTime(value: unknown): string {
  if (value == null || value === '') return '';
  if (!(value instanceof Date) && typeof value !== 'string' && typeof value !== 'number') return '';
  const date = value instanceof Date ? value : new Date(value);
  return isValid(date) ? format(date, 'dd/MM HH:mm') : '';
}