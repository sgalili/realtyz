import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { waRuleInput } from './waGroupMonitorPolicy';
import { ruleSettingsPatch, saveWithSettings } from './monitorRuleSettings';
const scope = z.object({ workspace: z.string().uuid(), accountId: z.string().uuid().optional() });
const identity = scope.extend({ id: z.string().uuid() });
async function guard(supabase: Parameters<typeof import('./personalWhatsAppCampaign.server').authorizePersonalWa>[0], userId: string, workspace: string) {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(supabase, userId, workspace);
}
export const readWaGroupMonitor = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => scope.parse(input)).handler(async ({ data, context }) => {
  await guard(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { readWaConnectionStatus } = await import('./waGroupMonitor.server');
  const connection = await readWaConnectionStatus(supabaseAdmin, context.userId, data.workspace, data.accountId).catch(() => ({ status: 'disconnected' as const, stage: 'unpaid' as const, phone: null, instanceId: null }));
  const instance = connection.instanceId;
  let rulesQuery = context.supabase.from('wa_group_monitor_rules').select('*').eq('workspace_owner_id', data.workspace);
  let findingsQuery = context.supabase.from('wa_group_monitor_findings').select('*').eq('workspace_owner_id', data.workspace).neq('status', 'dismissed');
  let activityQuery = context.supabase.from('personal_whatsapp_campaign_limits').select('paused').eq('workspace_owner_id', data.workspace);
  if (data.accountId) { const accountInstance = instance ?? '__not_connected__'; rulesQuery = rulesQuery.eq('instance_id', accountInstance); findingsQuery = findingsQuery.eq('instance_id', accountInstance); activityQuery = activityQuery.eq('instance_id', accountInstance); }
  const [rules, findings, activity] = await Promise.all([
    rulesQuery.order('created_at'),
    findingsQuery.order('message_at', { ascending: false, nullsFirst: false }).limit(200),
    activityQuery,
  ]);
  if (rules.error || findings.error || activity.error) throw new Error('טעינת הניטור נכשלה');
  const phones = [...new Set((findings.data ?? []).map(f => f.sender_chat_id?.split('@')[0]).filter((p): p is string => !!p))];
  const leads = phones.length ? await context.supabase.from('leads').select('id,phone_number').eq('workspace_owner_id', data.workspace).in('phone_number', phones) : { data: [] };
  const leadByPhone = Object.fromEntries((leads.data ?? []).map(l => [l.phone_number ?? '', l.id]));
  return { connection, paused: (activity.data ?? []).some(row => row.paused), rules: rules.data ?? [], findings: (findings.data ?? []).map(f => ({ ...f, lead_id: (f.sender_chat_id ? leadByPhone[f.sender_chat_id.split('@')[0] ?? ''] : undefined) ?? null })) };
});
export const saveWaGroupRule = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => scope.extend({ id: z.string().uuid().optional(), rule: waRuleInput }).parse(input)).handler(async ({ data, context }) => {
  await guard(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  const row = { ...data.rule, instance_id: connection.instance, event_activation_at: data.rule.enabled ? new Date().toISOString() : null, keywords: [...new Set(data.rule.keywords)], updated_at: new Date().toISOString() };
  const saved = data.id
    ? await saveWithSettings(row, r => context.supabase.from('wa_group_monitor_rules').update(r as never).eq('id', data.id!).eq('workspace_owner_id', data.workspace).eq('instance_id', connection.instance).select('id').single())
    : await saveWithSettings({ ...row, workspace_owner_id: data.workspace, created_by: context.userId }, r => context.supabase.from('wa_group_monitor_rules').insert(r as never).select('id').single());
  if (saved.error) throw new Error('שמירת החיפוש נכשלה');
  // Free AI search: Rita derives the search terms once and keeps them on the rule.
  const { splitQueries } = await import('./monitorAiSearch');
  const free = splitQueries(row.keywords).free;
  const terms = free.length ? await (await import('./monitorAiSearch.server')).deriveFreeQueryTerms(free) : {};
  await context.supabase.from('wa_group_monitor_rules').update({ ai_terms: terms }).eq('id', saved.data.id).eq('workspace_owner_id', data.workspace);
  return { id: saved.data.id, terms };
});
export const changeWaGroupRule = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => identity.extend({ enabled: z.boolean().optional(), remove: z.boolean().default(false), patch: ruleSettingsPatch.optional() }).parse(input)).handler(async ({ data, context }) => {
  await guard(context.supabase, context.userId, data.workspace);
  if (data.patch) {
    const groups = data.patch.group_ids?.filter(id => /^[\d-]+@g\.us$/.test(id));
    const patch = { ...data.patch, ...(groups ? { group_ids: groups } : {}), updated_at: new Date().toISOString() };
    const result = await saveWithSettings(patch, r => context.supabase.from('wa_group_monitor_rules').update(r as never).eq('id', data.id).eq('workspace_owner_id', data.workspace));
    if (result.error) throw new Error('העדכון נכשל');
    return { ok: true };
  }
  const result = data.remove
    ? await context.supabase.from('wa_group_monitor_rules').delete().eq('id', data.id).eq('workspace_owner_id', data.workspace)
    : await context.supabase.from('wa_group_monitor_rules').update({ enabled: data.enabled ?? true, event_activation_at: data.enabled === false ? null : new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', data.id).eq('workspace_owner_id', data.workspace);
  if (result.error) throw new Error('העדכון נכשל');
  return { ok: true };
});
export const runWaGroupRules = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => scope.extend({ ids: z.array(z.string().uuid()).min(1).max(20), days: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)]).optional() }).parse(input)).handler(async ({ data, context }) => {
  await guard(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { runWaRules } = await import('./waGroupMonitor.server');
  return runWaRules(supabaseAdmin, context.userId, data.workspace, data.ids, data.accountId, data.days);
});
export const actOnWaGroupFinding = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => identity.extend({ action: z.enum(['mode', 'draft', 'send', 'dismiss']), mode: z.enum(['manual', 'autopilot', 'copilot']).optional(), confirmed: z.boolean().default(false), text: z.string().trim().max(2000).optional(), guidance: z.string().trim().max(1000).optional() }).parse(input)).handler(async ({ data, context }) => {
  await guard(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { draftWaReply, requireWaActivityRunning } = await import('./waGroupMonitor.server');
  const { maySendFinding } = await import('./waGroupMonitorPolicy');
  const found = await supabaseAdmin.from('wa_group_monitor_findings').select('*').eq('id', data.id).eq('workspace_owner_id', data.workspace).single();
  if (found.error || !found.data) throw new Error('הממצא אינו זמין');
  const finding = found.data;
  if (data.action === 'dismiss') { await supabaseAdmin.from('wa_group_monitor_findings').update({ status: 'dismissed', mode: 'manual' }).eq('id', data.id); return { ok: true }; }
  await requireWaActivityRunning(supabaseAdmin, data.workspace, finding.instance_id);
  if (data.action === 'draft') { const drafted = await draftWaReply(supabaseAdmin, finding, data.guidance); return { ok: true, questions: drafted.questions as string[], draft_message: drafted.draft_message ?? null }; }
  if (data.action === 'mode') {
    if (!data.mode) throw new Error('יש לבחור מצב');
    if (data.mode === 'autopilot' && !data.confirmed) throw new Error('טייס אוטומטי דורש הסכמה נפרדת לשליחה');
    const saved = await supabaseAdmin.from('wa_group_monitor_findings').update({ mode: data.mode, autopilot_consent_at: data.mode === 'autopilot' ? new Date().toISOString() : null, autopilot_consent_by: data.mode === 'autopilot' ? context.userId : null, last_error: null }).eq('id', data.id).select('*').single();
    if (saved.error) throw new Error('עדכון המצב נכשל');
    if (data.mode === 'copilot' && !saved.data.draft_message) await draftWaReply(supabaseAdmin, saved.data);
    if (data.mode === 'autopilot' && saved.data.status === 'new' && maySendFinding('autopilot', false, true)) {
      const drafted = await draftWaReply(supabaseAdmin, saved.data);
      const { sendInitialMonitorReply } = await import('./waMonitorConversation.server');
      // Rita may advise not to approach: then nothing is sent.
      if (drafted.draft_message) await sendInitialMonitorReply(supabaseAdmin, drafted, drafted.draft_message, context.userId);
    }
    return { ok: true };
  }
  if (!maySendFinding(finding.mode as 'manual', data.confirmed, false) || !data.text) throw new Error('נדרש אישור מפורש ותוכן הודעה');
  const { sendInitialMonitorReply } = await import('./waMonitorConversation.server');
  await sendInitialMonitorReply(supabaseAdmin, finding, data.text, context.userId, true);
  return { ok: true };
});
