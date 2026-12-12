import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { feedbackDraftSchema, feedbackSendSchema, feedbackTopic, renderAppFeedback } from './appFeedbackPolicy';

export const prepareAppFeedback = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((value: unknown) => feedbackDraftSchema.parse(value)).handler(async ({ data, context }) => {
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const profile = await context.supabase.from('profiles').select('full_name').eq('id',context.userId).single();
  if (profile.error) throw new Error('לא ניתן לקרוא את פרטי השולח');
  const roles = await admin.from('user_roles').select('user_id').eq('role','super_admin');
  if (roles.error || !roles.data.length) throw new Error('לא נמצא נמען לתמיכה');
  const ids = [...new Set(roles.data.map(row => row.user_id))];
  const recipients = await admin.from('profiles').select('id,full_name').in('id',ids);
  if (recipients.error || recipients.data.length !== ids.length) throw new Error('לא ניתן לאמת את נמעני התמיכה');
  return { body: renderAppFeedback(profile.data.full_name?.trim() || 'משתמש TORAFF', feedbackTopic(data), data.content), recipients: recipients.data.map(row => ({id:row.id, name:row.full_name?.trim() || 'סופר אדמין'})) };
});

export const sendAppFeedback = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth]).inputValidator((value:unknown) => feedbackSendSchema.parse(value)).handler(async ({ data,context }) => {
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const profile = await context.supabase.from('profiles').select('full_name').eq('id',context.userId).single();
  if (profile.error) throw new Error('לא ניתן לאמת את השולח');
  const roles = await admin.from('user_roles').select('user_id').eq('role','super_admin');
  if (roles.error) throw new Error('לא ניתן לאמת את הנמענים');
  const ids = [...new Set(roles.data.map(row => row.user_id))].sort();
  if (JSON.stringify(ids) !== JSON.stringify([...new Set(data.recipients)].sort())) throw new Error('נמעני התמיכה השתנו. יש לאשר שוב');
  const sender = profile.data.full_name?.trim() || 'משתמש TORAFF';
  const body = renderAppFeedback(sender,feedbackTopic(data),data.content);
  if (body !== data.renderedBody) throw new Error('התוכן השתנה. יש לאשר שוב');
  const saved = await admin.rpc('record_app_feedback',{_id:data.id,_user:context.userId,_topic:feedbackTopic(data),_content:data.content,_sender:sender,_body:body});
  if (saved.error) throw new Error('הפידבק לא נשמר. ניתן לנסות שוב');
  const record = z.object({created:z.boolean(),id:z.string(),whatsapp:z.unknown().optional()}).parse(saved.data);
  if (!record.created) return { id:record.id, inApp:true, whatsapp:'previous' as const };
  const recipients = await admin.from('profiles').select('id,phone').in('id',ids);
  const results: Record<string, {accepted:boolean; providerId:string|null; reason:string|null}> = {};
  await Promise.all((recipients.data ?? []).map(async row => {
    if (!row.phone) { results[row.id]={accepted:false,providerId:null,reason:'missing_phone'}; return; }
    try {
      const response = await admin.functions.invoke('send-whatsapp',{body:{phone_number:row.phone,message:body,tenant_id:row.id,force_official:true}});
      const output = z.object({success:z.boolean().optional(),message_id:z.string().optional(),idMessage:z.string().optional(),error:z.string().optional()}).passthrough().safeParse(response.data);
      const providerId = output.success ? output.data.message_id ?? output.data.idMessage ?? null : null;
      results[row.id]={accepted:!response.error && output.success && output.data.success===true && !!providerId,providerId,reason:response.error?'request_failed':output.success?output.data.error ?? (!providerId?'missing_provider_id':null):'unverified_response'};
    } catch { results[row.id]={accepted:false,providerId:null,reason:'unverified_response'}; }
  }));
  const update = await admin.from('app_feedback').update({whatsapp_result:results}).eq('id',record.id).eq('user_id',context.userId);
  return {id:record.id,inApp:true,whatsapp:!recipients.error && !update.error && ids.every(id => results[id]?.accepted) ? 'accepted' as const : 'unverified' as const};
});