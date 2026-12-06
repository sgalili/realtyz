import { orderedRitaSend } from './ritaOpeningFlow.ts';
import { approvalNoticePayload, customTemplateOwner, templateApprovalNotice } from './templateApprovalNotice.ts';

/** Trusted service only. In-app notices are durable; no Green API or cold free text. */
export async function deliverTemplateApprovalNotices(admin: any, origin: string, serviceKey: string, owner?: string, officialPhoneId = '') {
  const now = new Date().toISOString();
  let query = admin.from('notifications').select('id,user_id,delivery_result').eq('event_type','template_approved')
    .in('delivery_result->>whatsapp_status',['pending','blocked_service_window'])
    .or(`delivery_result->>next_attempt_at.is.null,delivery_result->>next_attempt_at.lte.${now}`)
    .order('created_at', { ascending: true }).limit(3);
  if (owner) query = query.eq('user_id',owner);
  const { data: rows, error } = await query;
  if (error) throw new Error('template_notice_read_failed');
  for (const row of rows ?? []) {
    const details = row.delivery_result ?? {};
    const name = String(details.template_name ?? '');
    if (customTemplateOwner(name) !== row.user_id) continue;
    const [template, profile, provider] = await Promise.all([
      admin.from('wa_message_templates').select('status').eq('owner_user_id',row.user_id).eq('name',name).eq('status','APPROVED').limit(1).maybeSingle(),
      admin.from('profiles').select('phone,gender').eq('id',row.user_id).maybeSingle(),
      admin.from('wa_providers').select('config').eq('user_id',row.user_id).eq('provider_name','WBA').limit(1).maybeSingle(),
    ]);
    if (template.error || profile.error || provider.error) throw new Error('template_notice_context_failed');
    let phone = String(profile.data?.phone ?? '').replace(/\D/g,'');
    if (phone.startsWith('0')) phone = `972${phone.slice(1)}`;
    const save = async (patch: Record<string, unknown>) => {
      const result = await admin.from('notifications').update({ delivery_result: { ...details, ...patch } }).eq('id',row.id).in('delivery_result->>whatsapp_status',['pending','blocked_service_window','review_required']);
      if (result.error) throw new Error('template_notice_save_failed');
    };
    if (!template.data) { await save({whatsapp_status:'template_not_approved'}); continue; }
    if (!/^9725\d{8}$/.test(phone)) { await save({whatsapp_status:'missing_saved_phone'}); continue; }
    const phoneNumberId = String(provider.data?.config?.phone_number_id || officialPhoneId);
    const window = await admin.rpc('template_approval_service_window',{_phone:phone,_phone_number_id:phoneNumberId});
    if (window.error) throw new Error('template_notice_window_failed');
    if (window.data !== true) {
      await save({whatsapp_status:'blocked_service_window',next_attempt_at:new Date(Date.now()+30*60_000).toISOString(),reason:'official_approved_notification_template_required_or_user_reply'});
      continue;
    }
    try {
      const id = await orderedRitaSend(admin, { flow:`template-approval:${row.id}`,step:'text',phone,owner:row.user_id,payload:{} }, async () => {
        const response = await fetch(`${origin}/functions/v1/send-whatsapp`, {method:'POST',headers:{Authorization:`Bearer ${serviceKey}`,'Content-Type':'application/json'},body:JSON.stringify(approvalNoticePayload(phone,row.user_id,templateApprovalNotice(profile.data?.gender))),signal:AbortSignal.timeout(10000)});
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success || !result.message_id) throw new Error(`template_notice_send_http_${response.status}`);
        return String(result.message_id);
      });
      await save({whatsapp_status:'accepted',message_id:id,accepted_at:new Date().toISOString(),next_attempt_at:null});
    } catch (error) {
      // The ordered-send ledger retains the claim and accepted id across write failures.
      await save({whatsapp_status:'review_required',reason:error instanceof Error ? error.message : 'template_notice_uncertain'});
    }
  }
}

export async function applyCustomTemplateStatus(admin: any, waba: string, value: any, platformWaba: string) {
  const name = String(value?.message_template_name ?? '');
  const owner = customTemplateOwner(name);
  const status = String(value?.event ?? '').toUpperCase();
  if (!owner || !['APPROVED','REJECTED','PAUSED','DISABLED','PENDING'].includes(status)) return;
  const provider = await admin.from('wa_providers').select('config').eq('user_id',owner).eq('provider_name','WBA').limit(1).maybeSingle();
  if (provider.error) throw new Error('template_notice_provider_failed');
  if (!waba || waba !== String(provider.data?.config?.waba_id || platformWaba || '')) return;
  const language = String(value?.message_template_language ?? '');
  let update = admin.from('wa_message_templates').update({status,synced_at:new Date().toISOString()}).eq('owner_user_id',owner).eq('name',name);
  if (language) update = update.eq('language',language);
  const result = await update;
  if (result.error) throw new Error('template_notice_status_save_failed');
}