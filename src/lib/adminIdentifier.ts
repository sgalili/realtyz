/** Missing identifiers must not prevent displaying an administrative record. */
export function shortAdminIdentifier(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 8) : '';
}