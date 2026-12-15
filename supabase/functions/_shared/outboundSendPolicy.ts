// Who may send messages, email or calls in the name of a workspace, and to which saved clients.
const SEND_ROLES = new Set(['owner', 'super_admin', 'managing_broker', 'lead_agent', 'agent', 'admin']);

/** A workspace member may send only with a role that handles clients; assistants and unknown roles may not. */
export function memberMaySend(role: unknown): boolean {
  return typeof role === 'string' && SEND_ROLES.has(role);
}

const lastNine = (value: unknown) => String(value ?? '').replace(/\D/g, '').slice(-9);

/** True when both values are the same Israeli mobile number, whatever the prefix format. */
export function samePhone(a: unknown, b: unknown): boolean {
  const x = lastNine(a);
  return x.length === 9 && x === lastNine(b);
}

/** A saved client is a valid recipient only inside the sender's verified workspace. */
export function leadInWorkspace(lead: { workspace_owner_id?: string | null } | null | undefined, workspace: string | null | undefined): boolean {
  return !!lead?.workspace_owner_id && !!workspace && lead.workspace_owner_id === workspace;
}

/** Six-digit sign-in codes; QA series codes are the fixed four digits followed by two zeros. */
export const LOGIN_CODE_PATTERN = /^\d{6}$/;
export const newLoginCode = (random: number) => String(random % 1_000_000).padStart(6, '0');

/** A Meta business account id is used only with the access token saved beside it, never with the platform token. */
export function pairedWabaCredentials(cfg: Record<string, unknown> | null | undefined, env: { wabaId?: string | null; token?: string | null }): { wabaId: string; token: string } | null {
  const ownId = String(cfg?.['waba_id'] ?? '').trim();
  const ownToken = String(cfg?.['access_token'] ?? '').trim();
  if (ownId || ownToken) return /^\d+$/.test(ownId) && ownToken ? { wabaId: ownId, token: ownToken } : null;
  const wabaId = String(env.wabaId ?? '').trim();
  const token = String(env.token ?? '').trim();
  return /^\d+$/.test(wabaId) && token ? { wabaId, token } : null;
}
