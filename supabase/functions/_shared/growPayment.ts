export const GROW_SUBSCRIPTION_AMOUNT_ILS = 6500;
export const GROW_PAYMENT_METHODS = ['card', 'bit', 'apple_pay', 'google_pay', 'bank_transfer'] as const;
export type GrowPaymentMethod = typeof GROW_PAYMENT_METHODS[number];
export const GROW_CUSTOMER_FIELDS = ['full_name', 'phone', 'email', 'national_id'] as const;
export type GrowCustomerField = typeof GROW_CUSTOMER_FIELDS[number];
export function paymentSmsEligible(order: { status: string; environment: string; customer_phone?: string | null }) {
  return order.status === 'paid' && order.environment === 'live' && /^05\d{8}$/.test(order.customer_phone ?? '');
}
export function paymentSmsSummary(order: { title: string; amount_ils: number; id: string }) {
  const title = order.title.replace(/[\r\n\t]/g, ' ').slice(0, 70);
  return `TORAFF: התשלום עבור ${title} התקבל. סכום: ₪${order.amount_ils.toLocaleString('he-IL')}. אסמכתה: ${order.id.slice(0, 8)}.`;
}
export function personalWaPaymentSuccessUrl(siteUrl: string, accountId?: string) {
  const base = siteUrl.replace(/\/+$/, '');
  if (!accountId) return `${base}/profile?tab=connections&personal_wa=1`;
  return `${base}/campaigns?tab=broadcast&channel=whatsapp&settings=1&add=1&account=${encodeURIComponent(accountId)}`;
}
export function growConfigurationReady(s: { enabled?: boolean; subscription_title?: string; duration_days?: number | null; benefits?: string }) {
  return s.enabled === true && Boolean(s.subscription_title?.trim()) && Number.isInteger(s.duration_days) && Number(s.duration_days) >= 1 && Number(s.duration_days) <= 3650 && Boolean(s.benefits?.trim());
}
export function isMakeWebhookUrl(value: string) {
  try { const u = new URL(value); return u.protocol === 'https:' && /^hook\.(?:[a-z0-9-]+\.)?(?:make\.com|integromat\.com)$/.test(u.hostname) && !u.username && !u.password; } catch { return false; }
}
export function validGrowPaymentUrl(value: string) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && /(^|\.)(grow\.business|grow\.link|meshulam\.co\.il)$/.test(u.hostname); } catch { return false; }
}
const PAYMENT_URL_KEYS = ['payment_url', 'paymentUrl', 'url', 'checkout_url', 'checkoutUrl', 'payment_link', 'paymentLink', 'link', 'redirect_url', 'redirectUrl'];
const NESTED_KEYS = ['data', 'result', 'response', 'body', 'payment', 'process'];
/** Finds the first valid Grow payment URL in a Make response (top level, nested objects, arrays or JSON strings). */
export function extractGrowPaymentUrl(value: unknown, depth = 0): string {
  if (depth > 4 || value == null) return '';
  if (typeof value === 'string') {
    const t = value.trim();
    if (validGrowPaymentUrl(t)) return t;
    if (t.startsWith('{') || t.startsWith('[')) { try { return extractGrowPaymentUrl(JSON.parse(t), depth + 1); } catch { return ''; } }
    return '';
  }
  if (Array.isArray(value)) { for (const item of value) { const f = extractGrowPaymentUrl(item, depth + 1); if (f) return f; } return ''; }
  if (typeof value !== 'object') return '';
  const obj = value as Record<string, unknown>;
  for (const k of PAYMENT_URL_KEYS) { const v = obj[k]; if (typeof v === 'string' && validGrowPaymentUrl(v.trim())) return v.trim(); }
  for (const k of NESTED_KEYS) { const f = extractGrowPaymentUrl(obj[k], depth + 1); if (f) return f; }
  return '';
}
/** Safe diagnostic: which keys/hosts Make returned, never full URLs. */
export function describeMakeResponse(value: unknown) {
  if (!value || typeof value !== 'object') return typeof value;
  return Object.entries(value as Record<string, unknown>).slice(0, 15).map(([k, v]) => { if (typeof v === 'string') { try { return `${k}=host:${new URL(v).hostname}`; } catch { return `${k}=string`; } } return `${k}=${Array.isArray(v) ? 'array' : typeof v}`; }).join(',');
}
