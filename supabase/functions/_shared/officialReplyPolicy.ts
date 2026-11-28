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