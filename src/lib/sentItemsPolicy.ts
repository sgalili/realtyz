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

/**
 * Files a deleted signing document may take with it: only its own original and signed PDF,
 * stored under the creator's folder and named after the document. Any other saved path is left untouched.
 */
export function ownedClosingDocPaths(row: { id: string; user_id: string | null; pdf_path: string | null; signed_pdf_path: string | null }): string[] {
  if (!row.user_id || !row.id) return [];
  const original = `${row.user_id}/${row.id}.pdf`;
  const signed = `${row.user_id}/${row.id}.signed.pdf`;
  return [row.pdf_path === original ? original : null, row.signed_pdf_path === signed ? signed : null].filter((path): path is string => !!path);
}
