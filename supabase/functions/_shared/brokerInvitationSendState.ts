type InvitationSend = { created_by: string; broker_id: string; template_name: string; status: string; message_id: string | null };

/** Only the original caller and recipient may recover an existing request. Never dispatch again. */
export function existingInvitationSend(prior: InvitationSend, callerId: string, brokerId: string, templateName?: string) {
  if (prior.created_by !== callerId || prior.broker_id !== brokerId || (templateName !== undefined && prior.template_name !== templateName)) return null;
  if (prior.status === 'accepted' && prior.message_id) return { success: true, status: 'accepted', message_id: prior.message_id, duplicate: true };
  return { success: false, status: 'unresolved', duplicate: true, reason: 'השליחה כבר החלה, אך טרם התקבל אישור. יש לבדוק את היסטוריית השליחה. לא תישלח הזמנה נוספת.' };
}