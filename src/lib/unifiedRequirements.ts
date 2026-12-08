export function requirementsToText(value: unknown): string {
  if (Array.isArray(value)) return value.map(item => String(item ?? '').trim()).filter(Boolean).join('\n');
  return String(value ?? '').trim();
}

/** Each nonempty line is an independent requirement for both matching engines. */
export function parseUnifiedRequirements(value: string): string[] {
  return [...new Set(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
}
