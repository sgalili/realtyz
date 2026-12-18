import { brokerInvitationPhone } from './brokerInvitationTemplate.ts';

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const phoneValue = (value: unknown) => typeof value === 'string' ? value : null;
const rowPhones = (value: unknown) => Array.isArray(value) ? value.map(row => phoneValue(typeof row === 'string' ? row : record(row)['value'])) : [];

/** Read only confirmed server-owned rows from the exact target account, never browser drafts or office contacts. */
export function savedBrokerProfilePhone(brokerId: string, profilePhone: string | null, savedAccount?: unknown) {
  const account = record(savedAccount);
  const owned = account['id'] === brokerId;
  const metadata = owned ? record(account['user_metadata']) : {};
  const contacts = record(metadata['profile_contacts']);
  const candidates = [
    ...rowPhones(contacts['whatsapps']), profilePhone, ...rowPhones(contacts['phones']),
    ...(owned ? [phoneValue(account['phone'])] : []), phoneValue(metadata['phone_number']), phoneValue(metadata['phone']),
  ];
  for (const candidate of candidates) {
    const phone = brokerInvitationPhone(null, candidate);
    if (phone) return phone;
  }
  return null;
}

/** Caller authorization belongs to the invitation endpoint; all target reads use the exact account ID. */
export async function readBrokerInvitationRecipient(admin: any, brokerId: string, profilePhone: string | null, savedAccount?: unknown) {
  const { data: contact, error } = await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', brokerId).eq('workspace_owner_id', brokerId).maybeSingle();
  if (error) throw new Error('בדיקת מספר WhatsApp השמור נכשלה');
  const phone = brokerInvitationPhone(contact?.whatsapp_phone ?? null, savedBrokerProfilePhone(brokerId, profilePhone, savedAccount));
  if (!phone) return { phone: null, usesProfilePhone: false };
  const [{ data: shared, error: sharedError }, { count, error: countError }] = await Promise.all([
    admin.from('broker_whatsapp_shared_numbers').select('whatsapp_phone').eq('whatsapp_phone', phone).maybeSingle(),
    admin.from('broker_whatsapp_contacts').select('broker_id', { head: true, count: 'exact' }).eq('whatsapp_phone', phone).neq('broker_id', brokerId),
  ]);
  if (sharedError || countError || count == null) throw new Error('לא ניתן לבדוק את שיוך מספר WhatsApp כרגע');
  if (shared || count > 0) throw new Error('מספר הוואטסאפ משותף למספר חשבונות. יש לשמור מספר אישי חד משמעי לפני שליחה.');
  return { phone, usesProfilePhone: !contact?.whatsapp_phone };
}

/** Persist only the invitation identity, so replies and consumed OTPs reuse the existing account. */
export async function bindBrokerInvitationProfilePhone(admin: any, brokerId: string, phone: string) {
  const { data: line } = await admin.from('broker_wa_scanner_settings').select('scanner_phone').eq('id', true).maybeSingle();
  if (line?.scanner_phone === phone) throw new Error('המספר בפרופיל הוא המספר של קו הסריקה ולא של המתווך. ההזמנה לא נשלחה.');
  const { error } = await admin.from('broker_whatsapp_contacts').upsert({
    broker_id: brokerId, workspace_owner_id: brokerId, whatsapp_phone: phone,
    whatsapp_link: `https://wa.me/${phone}`, source_url: 'profile',
  }, { onConflict: 'broker_id', ignoreDuplicates: true });
  if (error) throw new Error('שמירת מספר הפרופיל להזמנה נכשלה. ההזמנה לא נשלחה.');
  // Never overwrite a personal contact saved concurrently, nor dispatch to a now-ambiguous recipient.
  const current = await readBrokerInvitationRecipient(admin, brokerId, null);
  if (current.phone !== phone) throw new Error('מספר הוואטסאפ השתנה. יש לרענן לפני שליחה.');
}