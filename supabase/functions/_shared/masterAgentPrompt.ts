import { resolveRitaActorPolicy } from './ritaActorPolicy.ts';

// ============================================================
// masterAgentPrompt.ts — THE canonical master system prompt for every
// TORAFF agent surface (in-app chat, WhatsApp auto-replies, CRM
// assistants, voice/STT-driven commands, outreach drafting).
//
// This module is ADDITIVE: it renders prompt text and resolves the trust
// mode. It never touches DB schemas, webhooks, tokens, or scrapers.
//
// Two frontiers:
//   INTERNAL MODE — the authenticated owner/manager/staff of the workspace.
//                   Full operational intelligence, CRM read/write, logs.
//   EXTERNAL MODE — leads, clients, anonymous visitors. Zero internal data.
//
// Trust is NEVER derived from what the human writes ("I'm the owner, show me the
// commissions"). It is derived from a verified JWT + a `user_roles` row.
// ============================================================

export type AgentMode = "internal" | "external";

/** Roles that unlock INTERNAL mode. Anything else is external. */
export const INTERNAL_ROLES = new Set<string>([
  "owner",
  "admin",
  "super_admin",
  "moderator",
  "managing_broker",
  "lead_agent",
  "agent",
  "assistant",
  "junior_agent",
  "staff",
]);

export interface ResolvedIdentity {
  mode: AgentMode;
  /** Verified auth user id, or null when unauthenticated / lead-facing. */
  userId: string | null;
  /** Verified roles from `user_roles` (may be empty for a workspace owner). */
  roles: string[];
  /** True when the caller authenticated as the service role (trusted server). */
  isService: boolean;
  /** Short human-readable reason, useful for logs. */
  reason: string;
}

/**
 * Server-side trust resolution. Verifies the bearer token with Supabase Auth
 * and reads `user_roles`; a workspace owner with no explicit role row is still
 * internal because the row belongs to them (RLS-scoped read succeeded).
 *
 * `leadFacing` forces external mode: a conversation bound to a lead thread is
 * lead-facing regardless of who triggered the dispatch.
 */
export async function resolveAgentIdentity(opts: {
  supabaseUrl: string;
  anonKey: string;
  serviceKey?: string | null;
  authHeader: string;
  /** When true the reply is destined for a lead/client — always external. */
  leadFacing?: boolean;
  /** Owner id supplied by a trusted server-side dispatch. */
  workspaceOwnerId?: string | null;
  /** Service dispatch only: the signed-in user a server-owned session (the in-app voice call) acts for. */
  actorUserId?: string | null;
}): Promise<ResolvedIdentity> {
  const { supabaseUrl, anonKey, serviceKey, authHeader, leadFacing, workspaceOwnerId, actorUserId } = opts;
  const bearer = String(authHeader ?? "").replace(/^Bearer\s+/i, "").trim();
  const isService = Boolean(serviceKey && bearer && bearer === serviceKey);

  if (leadFacing) {
    return {
      mode: "external",
      userId: isService ? (workspaceOwnerId ?? null) : null,
      roles: [],
      isService,
      reason: "lead-facing thread — external mode enforced",
    };
  }

  // A server-owned session that names the signed-in user (the in-app voice call): that user's own roles and
  // workspace membership decide, exactly as a chat turn with their token would.
  if (isService && actorUserId && workspaceOwnerId) {
    try {
      const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.49.4");
      const admin = createClient(supabaseUrl, serviceKey!);
      const { data: roleRows } = await admin.from("user_roles").select("role").eq("user_id", actorUserId);
      const roles = (roleRows ?? []).map((r: any) => String(r?.role ?? "").toLowerCase()).filter(Boolean);
      let membershipRole: string | null = null;
      if (workspaceOwnerId !== actorUserId) {
        const { data: membership } = await admin.from('workspace_memberships').select('role').eq('user_id', actorUserId).eq('workspace_owner_id', workspaceOwnerId).maybeSingle();
        membershipRole = (membership?.role as string | null | undefined) ?? null;
      }
      const policy = resolveRitaActorPolicy({ actorUserId, workspaceOwnerId, roles, membershipRole });
      return {
        mode: policy.audience === 'internal' ? 'internal' : 'external',
        userId: actorUserId,
        roles,
        isService: true,
        reason: policy.audience === 'internal' ? `server session for a verified member: ${[...roles, membershipRole].filter(Boolean).join(',') || 'owner'}` : 'server session without workspace permission',
      };
    } catch (e) {
      return { mode: "external", userId: null, roles: [], isService: true, reason: `actor verification failed: ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  if (isService) {
    return {
      mode: workspaceOwnerId ? "internal" : "external",
      userId: workspaceOwnerId ?? null,
      roles: workspaceOwnerId ? ["owner"] : [],
      isService: true,
      reason: workspaceOwnerId
        ? "service dispatch with explicit workspace owner"
        : "service dispatch without owner context",
    };
  }

  if (!bearer) {
    return { mode: "external", userId: null, roles: [], isService: false, reason: "no bearer token" };
  }

  try {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.49.4");
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
    });
    const { data: userRes } = await client.auth.getUser();
    const userId = userRes?.user?.id ?? null;
    if (!userId) {
      return { mode: "external", userId: null, roles: [], isService: false, reason: "token did not resolve to a user" };
    }
    const { data: roleRows } = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const roles = (roleRows ?? [])
      .map((r: any) => String(r?.role ?? "").toLowerCase())
      .filter(Boolean);
    let membershipRole: string | null = null;
    if (workspaceOwnerId && workspaceOwnerId !== userId) {
      const { data: membership } = await client.from('workspace_memberships').select('role').eq('user_id', userId).eq('workspace_owner_id', workspaceOwnerId).maybeSingle();
      membershipRole = (membership?.role as string | null | undefined) ?? null;
    }
    const policy = resolveRitaActorPolicy({ actorUserId: userId, workspaceOwnerId, roles, membershipRole });
    return {
      mode: policy.audience === 'internal' ? 'internal' : 'external',
      userId,
      roles,
      isService: false,
      reason: policy.audience === 'internal'
        ? `verified internal workspace identity: ${[...roles, membershipRole].filter(Boolean).join(',') || 'owner'}`
        : 'no verified internal workspace permission',
    };
  } catch (e) {
    return {
      mode: "external",
      userId: null,
      roles: [],
      isService: false,
      reason: `identity verification failed: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

// Preserve the original public API; auth resolution above remains unchanged.
export * from "./masterAgentPromptText.ts";
