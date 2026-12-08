// Immediate human handoff: one service-only RPC saves the handoff, unread
// in-app notifications, Super Admin tasks and the client timeline; then each
// Super Admin gets an official WhatsApp alert. A repeated key never resends.
import type { RitaAdmin } from './ritaVoiceSecurity.server';

export type HandoffInput = {
  key: string;
  channel: 'phone' | 'sidebar' | 'whatsapp' | 'sms' | string;
  workspaceOwnerId?: string | null;
  leadId?: string | null;
  name?: string | null;
  phone?: string | null;
  summary: string;
  action?: string;
};

type RpcResult = { id: string; created: boolean; body?: string; admins?: Array<{ id: string; phone: string | null }> };

export async function requestHumanHandoff(admin: RitaAdmin, input: HandoffInput) {
  const { data, error } = await (admin as any).rpc('rita_request_human_handoff', {
    _key: input.key.slice(0, 200), _channel: input.channel, _workspace: input.workspaceOwnerId ?? null, _lead: input.leadId ?? null,
    _name: input.name ?? null, _phone: input.phone ?? null, _summary: input.summary.slice(0, 3000),
    _action: input.action ?? 'ליצור קשר עם הלקוח בהקדם ולהמשיך את הטיפול במקום ריטה',
  });
  if (error) throw error;
  const result = data as RpcResult;
  if (!result.created) return { id: result.id, duplicate: true as const };
  const sends: Record<string, unknown> = {};
  await Promise.all((result.admins ?? []).map(async a => {
    if (!a.phone) { sends[a.id] = { skipped: 'missing_phone' }; return; }
    try {
      const { data: out, error: sendError } = await (admin as any).functions.invoke('send-whatsapp', { body: { phone_number: a.phone, message: result.body, tenant_id: a.id, force_official: true } });
      sends[a.id] = { accepted: !sendError && out?.success === true, error: sendError ? String(sendError.message ?? sendError) : out?.error ?? null };
    } catch (e) { sends[a.id] = { error: String((e as Error)?.message ?? e) }; }
  }));
  await (admin as any).from('rita_human_handoffs').update({ whatsapp_result: sends, updated_at: new Date().toISOString() }).eq('id', result.id);
  return { id: result.id, duplicate: false as const, whatsapp: sends };
}
