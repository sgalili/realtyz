// Who Rita's lead-facing answers are signed as. Mirrors src/lib/ritaIdentity.ts:
// scopes "lead:<id>", then "client:<kind>", then "workspace" (which follows the personal WhatsApp connection);
// with nothing saved, Rita's name.
export type RitaIdentity = "self" | "rita";

export function ritaIdentityFromExtra(extra: unknown, leadId: string | null, kind: string | null): RitaIdentity {
  const root = extra && typeof extra === "object" ? (extra as Record<string, unknown>)["rita_identities"] : null;
  if (!root || typeof root !== "object" || Array.isArray(root)) return "rita";
  const map = root as Record<string, unknown>;
  for (const scope of [leadId ? `lead:${leadId}` : "", kind ? `client:${kind}` : "", "workspace"]) {
    const value = scope ? map[scope] : null;
    if (value === "self" || value === "rita") return value;
  }
  return "rita";
}

// deno-lint-ignore no-explicit-any
export async function loadRitaIdentity(admin: any, ownerId: string | null, leadId: string | null, kind: string | null): Promise<RitaIdentity> {
  if (!ownerId) return "rita";
  try {
    const { data } = await admin.from("platform_settings").select("extra").eq("user_id", ownerId).maybeSingle();
    return ritaIdentityFromExtra(data?.extra, leadId, kind);
  } catch (_) { return "rita"; }
}

/** Prompt block that replaces the agent's identity with Rita's for this conversation. */
export function ritaIdentityBlock(identity: RitaIdentity, agentName: string | null): string {
  if (identity !== "rita") return "";
  const who = agentName ? `של ${agentName}` : "של המתווך";
  return `IDENTITY OVERRIDE (wins over the PERSONA block): in this conversation you write as ריטה, the assistant ${who}, not as the agent. Speak in feminine first person, introduce yourself once as "ריטה, העוזרת ${who}" if this is your first message, never claim to be the agent, and never sign with the agent's name.`;
}
