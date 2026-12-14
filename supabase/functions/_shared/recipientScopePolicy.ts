export function allRequestedRecordsReturned(ids: readonly string[], rows: readonly { id: unknown }[]): boolean {
  const returned = new Set(rows.map((row) => row.id));
  return ids.every((id) => returned.has(id));
}

export function recordScopeOwners(row: Record<string, unknown>, columns: readonly string[]): unknown[] {
  return (columns.includes('workspace_owner_id') ? [row['workspace_owner_id']] : columns.map((column) => row[column])).filter(Boolean);
}

export function selectedWaRecipient(
  lead: { phone_number: string | null; workspace_owner_id: string | null } | null,
  explicitPhone: string | null | undefined,
  explicitWorkspace: string | null | undefined,
  normalize: (value: string) => string | null,
): { phone: string; workspace: string } | { error: string } {
  if (!lead?.phone_number || !lead.workspace_owner_id) return { error: 'lead_not_found' };
  const phone = normalize(lead.phone_number);
  if (!phone) return { error: 'invalid_lead_phone' };
  if (explicitPhone && normalize(explicitPhone) !== phone) return { error: 'lead_phone_mismatch' };
  if (explicitWorkspace && explicitWorkspace !== lead.workspace_owner_id) return { error: 'lead_workspace_mismatch' };
  return { phone, workspace: lead.workspace_owner_id };
}