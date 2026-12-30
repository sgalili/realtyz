import { supabase } from '@/integrations/supabase/client';
import { brokerUserError, transientBrokerConnectionError } from '../../supabase/functions/_shared/brokerRecovery';

// Per-broker card status reads (discovery worker + scanner) share one small gate: a page of
// cards firing dozens of parallel reads cold-booted ~30 functions at once and starved the
// scanner status read past its 25s deadline (503 scanner_request_deadline).
const STATUS_SLOTS = 4; let statusActive = 0; const statusWaiters: Array<() => void> = [];
export class BrokerInvitationSkipped extends Error {
  constructor(message: string) { super(message); this.name = 'BrokerInvitationSkipped'; }
}
export class BrokerInvitationUnresolved extends Error {
  constructor(message: string) { super(message); this.name = 'BrokerInvitationUnresolved'; }
}
export async function withBrokerStatusSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (statusActive >= STATUS_SLOTS) await new Promise<void>(r => statusWaiters.push(r));
  statusActive++;
  try { return await fn(); } finally { statusActive--; statusWaiters.shift()?.(); }
}

/** Attach the current user session explicitly; never replay an action after a 401. */
export async function authenticatedBrokerInvoke(fn: string, body: Record<string, unknown>) {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.access_token) throw new Error('יש להתחבר מחדש כדי להמשיך');
  return supabase.functions.invoke(fn, { body, headers: { Authorization: `Bearer ${session.access_token}` } });
}

/** Retry reads only; never replay saving, queue creation, sending or other mutations. */
const contactReads = new Map<string, Promise<unknown>>();
const contactReadActions = new Set(['list', 'history', 'imports', 'queue_list', 'followups', 'wa_avatars']);
export async function brokerWhatsAppRequest<T = any>(fn: string, body: Record<string, unknown>): Promise<T> {
  if (fn !== 'admin-broker-contact' || !contactReadActions.has(String(body.action))) {
    return performBrokerWhatsAppRequest<T>(fn, body);
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return performBrokerWhatsAppRequest<T>(fn, body);
  // Only simultaneous, identical reads from the same authenticated account share work.
  // No settled data is cached and mutations never enter this map.
  const key = JSON.stringify([session.user.id, session.access_token, body]);
  const pending = contactReads.get(key);
  if (pending) return pending as Promise<T>;
  // Share the existing status slots so contact views cannot starve scanner reads.
  const work = withBrokerStatusSlot(() => performBrokerWhatsAppRequest<T>(fn, body)).finally(() => contactReads.delete(key));
  contactReads.set(key, work);
  return work;
}

async function performBrokerWhatsAppRequest<T = any>(fn: string, body: Record<string, unknown>): Promise<T> {
  const readOnly = ['status', 'batch_status', 'bulk_targets'].includes(String(body.action)) ||
    (fn === 'admin-broker-invitation' && ['whatsapp_eligibility','texts'].includes(String(body.action))) ||
    (fn === 'admin-broker-contact' && ['list','history','imports'].includes(String(body.action)));
  const backoff = [250, 750];
  for (let attempt = 0; ; attempt++) {
    let reason: unknown;
    let scannerDeadline = false;
    try {
      const { data, error } = await authenticatedBrokerInvoke(fn, body);
      if (!error && fn === 'admin-broker-invitation' && body.action === 'send' && data?.status === 'skipped') {
        throw new BrokerInvitationSkipped(data.reason || 'החשבון אינו ממתין להזמנה ראשונה');
      }
      if (!error && fn === 'admin-broker-invitation' && body.action === 'send' && data?.status === 'unresolved') {
        // A read may recover a concurrent acceptance; never repeat the send mutation.
        const receipt = await authenticatedBrokerInvoke(fn, { action: 'send_status', broker_id: body.broker_id, request_id: body.request_id });
        if (!receipt.error && receipt.data?.success === true && receipt.data?.message_id) return receipt.data as T;
        throw new BrokerInvitationUnresolved(data.reason || 'לא ניתן לאשר אם ההזמנה נשלחה. יש לבדוק את היסטוריית השליחה לפני ניסיון נוסף.');
      }
      if (!error && !data?.error) return data as T;
      const context = (error as { context?: Response } | null)?.context;
      const detail = data?.error ? data : await context?.clone().json().catch(() => null);
      // An exhausted server deadline should recover on the next poll, not start
      // two more 25-second reads while the service is already overloaded.
      scannerDeadline = fn === 'broker-whatsapp-scanner' && body.action === 'status' && detail?.code === 'scanner_request_deadline';
      reason = { message: detail?.error ?? error?.message, status: detail?.retryable === false ? undefined : context?.status };
    } catch (error) { if (error instanceof BrokerInvitationSkipped || error instanceof BrokerInvitationUnresolved) throw error; reason = error; }
    if (scannerDeadline || !readOnly || !transientBrokerConnectionError(reason) || attempt >= backoff.length) {
      const safe = brokerUserError(reason);
      // A lost send response is uncertain, not permission to resend; preserve explicit server receipt warnings.
      const message = body.action === 'send' && transientBrokerConnectionError(reason) && safe !== (reason as {message?:string})?.message
        ? 'לא ניתן לאשר אם ההזמנה נשלחה. בדקו את היסטוריית השליחה לפני ניסיון נוסף.' : safe;
      throw new Error(message);
    }
    await new Promise(resolve => setTimeout(resolve, backoff[attempt]));
  }
}