import { z } from 'zod';
import type { RitaAdmin } from './ritaVoiceSecurity.server';
import { resolveRitaActorPolicy } from '../../supabase/functions/_shared/ritaActorPolicy';

export const ritaAppAssistantSchema = z.object({
  rita_call_context_id: z.string().uuid(),
  question: z.string().trim().min(1).max(1500),
});

type CallContext = { workspace_owner_id: string | null; lead_id: string | null; lead_phone: string | null; source_context: unknown };

const digits = (v: string | null | undefined) => String(v ?? '').replace(/\D/g, '').replace(/^0/, '972');

/**
 * Decide what the person on the phone may access. Full workspace data only when the
 * callee is the workspace owner on their own saved phone, on a real (non-test,
 * non-simulation) call they placed. Calls to leads stay lead-facing; others get
 * public knowledge only.
 */
export function ritaCallScope(context: CallContext, ownerPhone: string | null): { mode: 'owner' | 'lead' | 'public' | 'member'; owner: string | null; actor?: string } {
  const src = (context.source_context ?? {}) as Record<string, unknown>;
  const test = !!src['test_scenario'] || !!src['simulation_run'] || !!src['demo'];
  if (context.lead_id && context.workspace_owner_id) return { mode: 'lead', owner: context.workspace_owner_id };
  // The in-app voice call was opened by a signed-in user in their active workspace (the server wrote both), so
  // Rita's brain answers as that user, with that user's own roles and permissions, like the chat.
  const requester = typeof src['requested_by'] === 'string' ? src['requested_by'] : '';
  if (!test && src['channel'] === 'app_voice' && context.workspace_owner_id && /^[0-9a-f-]{36}$/i.test(requester)) return { mode: 'member', owner: context.workspace_owner_id, actor: requester };
  const verifiedOwner = !test && context.workspace_owner_id && src['requested_by'] === context.workspace_owner_id && ownerPhone && digits(ownerPhone) === digits(context.lead_phone)
    ? context.workspace_owner_id
    : null;
  const policy = resolveRitaActorPolicy({ actorUserId: verifiedOwner, workspaceOwnerId: context.workspace_owner_id, roles: verifiedOwner ? ['owner'] : [] });
  if (policy.audience === 'internal' && policy.canManageWorkspace) return { mode: 'owner', owner: context.workspace_owner_id };
  return { mode: 'public', owner: null };
}

export async function answerRitaAppQuestion(admin: RitaAdmin, raw: unknown): Promise<{ answer: string; scope: string }> {
  const input = ritaAppAssistantSchema.parse(raw);
  const { data: ctx, error } = await admin.from('rita_call_contexts').select('workspace_owner_id,lead_id,lead_phone,source_context').eq('id', input.rita_call_context_id).single();
  if (error || !ctx) throw new Error('Missing call context');
  let ownerPhone: string | null = null;
  if (ctx.workspace_owner_id) {
    const { data: p } = await admin.from('profiles').select('phone').eq('id', ctx.workspace_owner_id).maybeSingle();
    ownerPhone = p?.phone ?? null;
  }
  const scope = ritaCallScope(ctx, ownerPhone);
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  if (!url || !key) throw new Error('Rita backend unavailable');
  const body: Record<string, unknown> = { channel: 'voice', messages: [{ role: 'user', content: input.question }] };
  if (scope.mode === 'owner') body['workspace_owner_id'] = scope.owner;
  if (scope.mode === 'member') {
    body['workspace_owner_id'] = scope.owner;
    body['actor_user_id'] = scope.actor;
    // The same memory as the chat: the user's recent turns with Rita in this workspace (and thread), then the question.
    const src = (ctx.source_context ?? {}) as Record<string, unknown>;
    let history = admin.from('ai_drawer_history').select('role,content').eq('user_id', scope.actor!).eq('workspace_owner_id', scope.owner!);
    if (typeof src['thread_id'] === 'string') history = history.eq('thread_id' as never, src['thread_id'] as never);
    const { data: recent } = await history.order('created_at', { ascending: false }).limit(12);
    const turns = ((recent ?? []) as Array<{ role: string | null; content: string | null }>).reverse()
      .filter(r => r.content && (r.role === 'user' || r.role === 'assistant'))
      .map(r => ({ role: r.role as 'user' | 'assistant', content: String(r.content).slice(0, 1500) }));
    body['messages'] = [...turns, { role: 'user', content: input.question }];
  }
  if (scope.mode === 'lead') { body['lead_id'] = ctx.lead_id; body['workspace_owner_id'] = scope.owner; }
  const res = await fetch(`${url}/functions/v1/ai-agent`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) { console.error('rita app assistant', res.status, (await res.text()).slice(0, 300)); return { answer: 'לא הצלחתי לבדוק את זה כרגע. נסה שוב בעוד רגע.', scope: scope.mode }; }
  const data = await res.json() as { content?: unknown; type?: string };
  const answer = String(data.content ?? '').replace(/[*#`|]/g, '').replace(/[—–]/g, ',').replace(/\s+\n/g, '\n').trim().slice(0, 1200);
  return { answer: answer || 'אין לי מידע על זה כרגע.', scope: scope.mode };
}
