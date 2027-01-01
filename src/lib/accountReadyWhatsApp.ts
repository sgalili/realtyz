import { authenticatedBrokerInvoke } from './brokerWhatsAppRequest';

export function accountReadyTemplateMessage(status: string): string {
  if (status === 'NOT_REGISTERED') return 'התבנית טרם נשלחה לאישור';
  if (status === 'PENDING') return 'התבנית ממתינה לאישור';
  if (status === 'REJECTED') return 'התבנית נדחתה. יש לבדוק את הנוסח בהגדרות WhatsApp';
  return 'התבנית אינה זמינה לשליחה כרגע';
}

async function invoke(body: Record<string, unknown>) {
  const { data, error } = await authenticatedBrokerInvoke('welcome-whatsapp', body);
  if (error || data?.error) {
    const detail = data?.error ? data : await (error as { context?: Response } | null)?.context?.clone().json().catch(() => null);
    throw new Error(detail?.error === 'template_not_approved' ? accountReadyTemplateMessage(String(detail.status)) : 'הפעולה נכשלה. נסו שוב מאוחר יותר');
  }
  return data;
}

export async function readAccountReadyTemplate(): Promise<string> {
  const data = await invoke({ action: 'account_ready_status' });
  return typeof data?.status === 'string' ? data.status : 'UNKNOWN';
}

export async function registerAccountReadyTemplate(): Promise<string> {
  const data = await invoke({ action: 'register_account_ready' });
  return typeof data?.status === 'string' ? data.status : 'UNKNOWN';
}

export async function sendAccountReady(brokerIds: string[]): Promise<{ sent: number; skipped: number }> {
  // Recheck live approval on every explicit send; registration never queues recipients.
  const status = await readAccountReadyTemplate();
  if (status !== 'APPROVED') throw new Error(accountReadyTemplateMessage(status));
  return invoke({ action: 'account_ready', broker_ids: brokerIds });
}
/** "Opened the link and did not finish": its own template, checked live before every send. */
export async function readClickFollowupTemplate(): Promise<string> {
  const data = await invoke({ action: 'click_followup_status' });
  return typeof data?.status === 'string' ? data.status : 'UNKNOWN';
}

export async function registerClickFollowupTemplate(): Promise<string> {
  const data = await invoke({ action: 'register_click_followup' });
  return typeof data?.status === 'string' ? data.status : 'UNKNOWN';
}

export async function sendClickFollowup(brokerIds: string[]): Promise<{ sent: number; skipped: number }> {
  const status = await readClickFollowupTemplate();
  if (status !== 'APPROVED') throw new Error(accountReadyTemplateMessage(status));
  return invoke({ action: 'click_followup', broker_ids: brokerIds });
}
