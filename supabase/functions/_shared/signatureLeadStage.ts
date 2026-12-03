/** Signature activity never rewrites the client's independent sales stage. */
export function signatureLeadActivityUpdate(nowIso: string, identityNumber?: string): Record<string, string> {
  return {
    last_interaction_at: nowIso,
    ...(identityNumber ? { identity_number: identityNumber } : {}),
  };
}
