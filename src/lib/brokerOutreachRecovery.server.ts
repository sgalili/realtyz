import type { Database } from '@/integrations/supabase/types';
import { getRitaRuntime, type RitaAdmin } from './ritaVoiceSecurity.server';
import { processVerifiedRitaPostCall } from './ritaVoiceWebhook.server';
import { sendBrokerPostCall } from './brokerOutreach.server';
import { orderedRitaSend } from '../../supabase/functions/_shared/ritaOpeningFlow';
import { publicSiteOrigin, shortInvitationLink } from '../../supabase/functions/_shared/importInvitationPolicy';

type Job = Database['public']['Tables']['broker_outreach_recovery_jobs']['Row'];
export const BROKER_NONRESPONSE_TEMPLATE_BODY = 'היי {{1}}, כאן ריטה מTORAFF. רק מזכירה שהחשבון שלך מחכה לך. כשתרצה, היכנס עם מספר הטלפון הרשום וקוד אימות והתחל לעבוד עם הנכסים והלידים שלך. כניסה לחשבון: {{2}}. אם אינך מעוניין בהודעות נוספות, השב הסרה.';
class TemplateApprovalRequired extends Error {}

async function saveJob(admin: RitaAdmin, job: Job, values: Database['public']['Tables']['broker_outreach_recovery_jobs']['Update']) {
  const { error } = await admin.from('broker_outreach_recovery_jobs').update({ ...values, updated_at: new Date().toISOString() }).eq('job_key', job.job_key);
  if (error) throw error;
}

async function recoverPostCall(admin: RitaAdmin, job: Job) {
  if (!job.context_id) throw new Error('Missing stored call context');
  const { data: context, error } = await admin.from('rita_call_contexts').select('*').eq('id', job.context_id).eq('workspace_owner_id', job.workspace_owner_id).single();
  if (error) throw error;
  if (!context.conversation_id || !/^[a-zA-Z0-9_-]{1,160}$/.test(context.conversation_id)) throw new Error('Invalid stored conversation ID');
  if (context.status === 'failed') { await saveJob(admin, job, { status: 'cancelled', last_error: 'Call did not connect' }); return; }
  const source = context.source_context && typeof context.source_context === 'object' && !Array.isArray(context.source_context) ? context.source_context : {};
  if (source['post_call_synced'] === context.conversation_id) {
    if(await sendBrokerPostCall(admin, context)===false)await saveJob(admin,job,{status:'needs_review',last_error:'No authorized broker or rehearsal call proof'});
    return;
  }
  const key = process.env['ELEVENLABS_API_KEY'];
  if (!key) throw new Error('Voice provider is unavailable');
  const runtime = await getRitaRuntime(admin);
  const response = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${encodeURIComponent(context.conversation_id)}`, {
    headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Provider call-status check failed (${response.status})`);
  const data = await response.json() as Record<string, unknown>;
  if (data['conversation_id'] !== context.conversation_id || data['agent_id'] !== runtime.agent_id) throw new Error('Provider call identity mismatch');
  if (data['status'] === 'failed') { await saveJob(admin, job, { status: 'cancelled', last_error: 'Provider reports call failure' }); return; }
  if (!['done', 'completed'].includes(String(data['status']))) {
    await saveJob(admin, job, { status: job.attempts >= 10 ? 'needs_review' : 'pending', due_at: new Date(Date.now() + 120_000).toISOString(), last_error: 'Awaiting provider call completion' });
    return;
  }
  await processVerifiedRitaPostCall(admin, { type: 'post_call_transcription', data }, runtime.agent_id);
}

async function sendNonresponseReminder(admin: RitaAdmin, job: Job) {
  const { data: allowed, error: eligibleError } = await admin.rpc('broker_nonresponse_job_eligible', { _key: job.job_key });
  if (eligibleError) throw eligibleError;
  if (!allowed) { await saveJob(admin, job, { status: 'cancelled' }); return; }
  const { data: settings, error: settingsError } = await admin.from('platform_system_settings').select('broker_nonresponse_template_name').eq('id', true).single();
  if (settingsError) throw settingsError;
  const name = settings.broker_nonresponse_template_name;
  if (!name) throw new TemplateApprovalRequired('No approved 24-hour reminder template is configured');
  if (!job.sender_owner_id || !job.phone) throw new Error('Missing authorized invitation sender or personal WhatsApp number');
  const { data: role, error: roleError } = await admin.from('user_roles').select('user_id').eq('user_id', job.sender_owner_id).eq('role', 'super_admin').maybeSingle();
  if (roleError) throw roleError;
  if (!role) throw new Error('Invitation sender is no longer authorized');
  const { data: rows, error: senderError } = await admin.from('wa_providers').select('config').eq('user_id', job.sender_owner_id).is('tenant_id', null).eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false }).limit(20);
  if (senderError) throw senderError;
  const configs = (rows ?? []).map(row => row.config as Record<string, unknown>);
  const config = configs.find(value => String(value['display_phone_number'] ?? value['phone_number'] ?? '').replace(/\D/g, '') === '972537983832') ?? {};
  const waba = String(config['waba_id'] ?? process.env['META_WABA_ID'] ?? '');
  const number = String(config['phone_number_id'] ?? process.env['META_WA_PHONE_NUMBER_ID'] ?? '');
  const token = String(process.env['META_WA_ACCESS_TOKEN'] ?? config['access_token'] ?? '');
  const version = String(config['api_version'] ?? 'v25.0');
  if (!/^\d+$/.test(waba) || !/^\d+$/.test(number) || !/^v\d+\.0$/.test(version) || !token) throw new Error('Official WhatsApp account is unavailable');
  const check = await fetch(`https://graph.facebook.com/${version}/${waba}/message_templates?name=${encodeURIComponent(name)}&fields=name,status,language,components&limit=100`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  if (!check.ok) throw new TemplateApprovalRequired(`Meta approval check failed (${check.status})`);
  const result = await check.json() as { data?: { name?: string; status?: string; language?: string; components?: { type?: string; text?: string }[] }[] };
  const template = result.data?.find(value => value.name === name && value.status === 'APPROVED' && value.language === 'he');
  if (template?.components?.find(component => component.type === 'BODY')?.text !== BROKER_NONRESPONSE_TEMPLATE_BODY) throw new TemplateApprovalRequired('Reminder template is not approved with the configured male-form reminder wording');
  const { data: profile, error: profileError } = await admin.from('profiles').select('full_name,gender').eq('id', job.workspace_owner_id).single();
  const { data: onboarding, error: onboardingError } = await admin.from('admin_broker_onboarding').select('invitation_link_token').eq('user_id', job.workspace_owner_id).single();
  if (profileError || onboardingError) throw profileError ?? onboardingError;
  if (profile.gender === 'female' || !onboarding.invitation_link_token) throw new TemplateApprovalRequired('A matching recipient template and invitation link are required');
  const { data: stillAllowed, error: recheckError } = await admin.rpc('broker_nonresponse_job_eligible', { _key: job.job_key });
  if (recheckError) throw recheckError;
  if (!stillAllowed) { await saveJob(admin, job, { status: 'cancelled' }); return; }
  const link = shortInvitationLink(publicSiteOrigin(), onboarding.invitation_link_token);
  const messageId = await orderedRitaSend(admin, { flow: job.job_key, step: 'text', phone: job.phone, owner: job.sender_owner_id, payload: {} }, async () => {
    const response = await fetch(`https://graph.facebook.com/${version}/${number}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: job.phone, type: 'template', template: { name, language: { code: 'he' }, components: [{ type: 'body', parameters: [{ type: 'text', text: profile.full_name?.trim().split(/\s+/)[0] || 'שלום' }, { type: 'text', text: link }] }] } }), signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Reminder send requires review (${response.status})`);
    const body = await response.json() as { messages?: { id?: string }[] };
    const id = body.messages?.[0]?.id;
    if (!id) throw new Error('outreach_send_uncertain: reminder message ID missing');
    return id;
  });
  await saveJob(admin, job, { status: 'accepted', provider_message_id: messageId, last_error: null });
}

export async function runBrokerOutreachRecovery(admin: RitaAdmin) {
  const { data: jobs, error } = await admin.rpc('claim_broker_outreach_recovery_jobs', { _limit: 2 });
  if (error) throw error;
  for (const job of jobs ?? []) {
    try {
      if (job.kind === 'post_call') await recoverPostCall(admin, job);
      else await sendNonresponseReminder(admin, job);
    } catch (error) {
      const reason = error instanceof Error ? error.message : JSON.stringify(error);
      console.error('[broker-outreach-recovery]', job.kind, job.job_key, reason);
      await saveJob(admin, job, { status: error instanceof TemplateApprovalRequired ? 'blocked_template' : job.kind === 'post_call' && job.attempts < 10 && !/outreach_send_uncertain|requires review/.test(reason) ? 'pending' : 'needs_review', due_at: new Date(Date.now() + 120_000).toISOString(), last_error: reason.slice(0, 1000) });
    }
  }
  return { processed: jobs?.length ?? 0 };
}