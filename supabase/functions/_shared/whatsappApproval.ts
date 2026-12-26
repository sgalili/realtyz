export type WhatsAppApproval = { lead_id?: string | undefined; phone_number?: string | undefined; content: string };

const tail = (value: string | null | undefined) => String(value ?? '').replace(/\D/g, '').slice(-9);

/**
 * A manual WhatsApp send needs the sender's approval of this exact recipient and text.
 * The recipient is the saved client, or the exact phone number when the chat has no saved client.
 * The text is what the sender saw: before or after an invitation link is filled in.
 */
export function whatsappSendApproved(approval: WhatsAppApproval | null | undefined, target: { leadId?: string | null | undefined; phone?: string | null | undefined; content: string; finalContent: string }): boolean {
  if (!approval) return false;
  const recipient = target.leadId
    ? approval.lead_id === target.leadId
    : tail(target.phone).length === 9 && tail(approval.phone_number) === tail(target.phone);
  return recipient && (approval.content === target.finalContent || approval.content === target.content);
}
