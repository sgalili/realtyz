const officialTerminalStatuses = new Set(['sent', 'completed', 'failed', 'cancelled', 'canceled', 'delivered', 'read']);
const personalTerminalStatuses = new Set(['completed', 'failed', 'cancelled', 'canceled']);
const sentDocumentStatuses = new Set(['sent', 'awaiting_signature', 'viewed', 'expired', 'cancelled', 'signed', 'approved']);

export function canDeleteOfficialSentStatus(status: string) {
  return officialTerminalStatuses.has(status);
}

export function canDeletePersonalSentStatus(status: string) {
  return personalTerminalStatuses.has(status);
}

/** Every document actually sent may be permanently deleted, including signed and approved copies. */
export function canDeleteSentDocument(input: { sent_at: string | null; status: string }) {
  return !!input.sent_at && sentDocumentStatuses.has(input.status);
}
