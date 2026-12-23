/** Local 05XXXXXXXX or international 9725XXXXXXXX, compared as 9725XXXXXXXX. */
const intl = (value: unknown) => {
  const digits = String(value ?? '').replace(/\D/g, '');
  return /^05\d{8}$/.test(digits) ? `972${digits.slice(1)}` : digits;
};

/**
 * A WhatsApp photo may be looked up only for the caller's own saved numbers
 * or for a client already saved in the caller's own workspace.
 */
export function personalWaLookupAllowed(phone: string, ownPhones: unknown[], isWorkspaceLead: boolean): boolean {
  const target = intl(phone);
  if (!/^9725\d{8}$/.test(target)) return false;
  return isWorkspaceLead || ownPhones.some(own => intl(own) === target);
}
