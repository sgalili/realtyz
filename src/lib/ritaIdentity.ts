/** Who Rita's answers are signed as, per scope: "lead:<id>", "client:<kind>" or "workspace". The workspace choice follows the
 * personal WhatsApp (in my name when connected, set by the database); with nothing saved, Rita's name from the official number. */
export type RitaIdentity = 'self' | 'rita';

function identities(extra: Record<string, unknown> | undefined): Record<string, unknown> {
  const root = extra?.['rita_identities'];
  return root && typeof root === 'object' && !Array.isArray(root) ? root as Record<string, unknown> : {};
}

/** The first scope with a saved choice wins, so a lead can differ from its client kind and the workspace. */
export function ritaIdentityFor(extra: Record<string, unknown> | undefined, scopes: string[]): RitaIdentity {
  const root = identities(extra);
  for (const scope of [...scopes, 'workspace']) { const value = root[scope]; if (value === 'self' || value === 'rita') return value; }
  return 'rita';
}

export function ritaIdentityPatch(extra: Record<string, unknown> | undefined, scope: string, identity: RitaIdentity) {
  return { extra: { ...(extra ?? {}), rita_identities: { ...identities(extra), [scope]: identity } } };
}

/** The saved choice only, or null when nobody chose "בשמי" or "בשם ריטה" for these scopes. */
export function ritaIdentitySaved(extra: Record<string, unknown> | undefined, scopes: string[]): RitaIdentity | null {
  const root = identities(extra);
  for (const scope of [...scopes, 'workspace']) { const value = root[scope]; if (value === 'self' || value === 'rita') return value; }
  return null;
}
