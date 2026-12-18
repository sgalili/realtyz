/**
 * Demo accounts (the demo workspace logins and the recorded demo broker) are not real users: the Super Admin users
 * page leaves them out of every tab and count. They stay in the database because the demo workspace signs in with them.
 */
const DEMO_PHONES = new Set(['972501234567', '972537759408']);

export function isDemoAccount(a: { phone?: string | null; full_name?: string | null }) {
  const d = String(a.phone ?? '').replace(/\D/g, '');
  const intl = d.startsWith('0') ? `972${d.slice(1)}` : d;
  if (/^972500\d{6}$/.test(intl) || DEMO_PHONES.has(intl)) return true;
  return /(^|\s)דמו($|\s)/.test(String(a.full_name ?? '').trim());
}
