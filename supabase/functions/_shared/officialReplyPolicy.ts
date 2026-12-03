/** A claimed, persisted inbound message is evidence, never a browser-provided bypass. */
export function canReplyToSilentVisitor(input: {
  serviceCaller: boolean; forceOfficial: boolean; phone: string; messageId: string;
  record: { message_id: string; phone: string; state: string; created_at: string } | null;
  now: number;
}): boolean {
  const row = input.record;
  if (!input.serviceCaller || !input.forceOfficial || !row || row.state !== 'claimed' ||
    row.phone !== input.phone || row.message_id !== input.messageId) return false;
  const age = input.now - Date.parse(row.created_at);
  return age >= 0 && age < 24 * 60 * 60 * 1000;
}

/** A saved positive invitation reply authorizes only its own official follow-ups. */
export function canContinueBrokerInvitation(input: {
  serviceCaller: boolean; forceOfficial: boolean; phone: string; brokerId: string; outreachId: string;
  contact: { broker_id: string; workspace_owner_id: string; whatsapp_phone: string } | null;
  journey: { broker_id: string; outreach_message_id: string; outreach_channel: string; enabled: boolean; interested_at: string | null; opted_out_at: string | null } | null;
  now: number;
}): boolean {
  const contact = input.contact; const journey = input.journey;
  if (!input.serviceCaller || !input.forceOfficial || !contact || !journey) return false;
  if (contact.broker_id !== input.brokerId || contact.workspace_owner_id !== input.brokerId || contact.whatsapp_phone !== input.phone) return false;
  if (journey.broker_id !== input.brokerId || journey.outreach_message_id !== input.outreachId || journey.outreach_channel !== 'whatsapp' || !journey.enabled || journey.opted_out_at || !journey.interested_at) return false;
  const age = input.now - Date.parse(journey.interested_at);
  return age >= 0 && age < 24 * 60 * 60 * 1000;
}