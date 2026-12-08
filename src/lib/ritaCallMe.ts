/** 9725XXXXXXXX or 05XXXXXXXX -> 05X-XXXXXXX for display. */
export function formatPhoneDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
  return local.length === 10 ? `${local.slice(0, 3)}-${local.slice(3)}` : raw;
}
