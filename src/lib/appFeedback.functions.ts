import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { feedbackDraftSchema, feedbackSendSchema, feedbackTopic, renderAppFeedback, feedbackFileSchema } from './appFeedbackPolicy';

export const listAppFeedback = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((value:unknown)=>z.object({page:z.number().int().min(0).max(10000),id:z.string().uuid().optional()}).parse(value)).handler(async({data,context})=>{
  let query=context.supabase.from('app_feedback').select('id,topic,content,sender_name,created_at,attachments,whatsapp_result').order('created_at',{ascending:false}).order('id');
  if(data.id)query=query.eq('id',data.id);
  const result=await query.range(data.page*20,data.page*20+19);
  if(result.error)throw new Error('לא ניתן לטעון את היסטוריית הפידבקים');
  return Promise.all(result.data.map(async row=>{
    const files=z.array(feedbackFileSchema).parse(row.attachments);
    const attachments=await Promise.all(files.map(async file=>{const signed=await context.supabase.storage.from('app-feedback-files').createSignedUrl(file.path,300);return {...file,url:signed.data?.signedUrl??null};}));
    return {...row,attachments};
  }));
});

export const prepareAppFeedback = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((value: unknown) => feedbackDraftSchema.parse(value)).handler(async ({ data, context }) => {
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const profile = await context.supabase.from('profiles').select('full_name').eq('id',context.userId).single();
  if (profile.error) throw new Error('לא ניתן לקרוא את פרטי השולח');
  const roles = await admin.from('user_roles').select('user_id').eq('role','super_admin');
  if (roles.error || !roles.data.length) throw new Error('לא נמצא נמען לתמיכה');
  const ids = [...new Set(roles.data.map(row => row.user_id))];
  const recipients = await admin.from('profiles').select('id,full_name').in('id',ids);
  if (recipients.error || recipients.data.length !== ids.length) throw new Error('לא ניתן לאמת את נמעני התמיכה');
  return { body: renderAppFeedback(profile.data.full_name?.trim() || 'משתמש TORAFF', feedbackTopic(data), data.content, data.attachments), recipients: recipients.data.map(row => ({id:row.id, name:row.full_name?.trim() || 'סופר אדמין'})) };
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
  const body = renderAppFeedback(sender,feedbackTopic(data),data.content,data.attachments);
  if (body !== data.renderedBody) throw new Error('התוכן השתנה. יש לאשר שוב');
  const media=await Promise.all(data.attachments.map(async file=>{
    if(!file.path.startsWith(`${context.userId}/`) || file.path.split('/').length!==3)throw new Error('הקובץ אינו שייך לשולח');
    const downloaded=await context.supabase.storage.from('app-feedback-files').download(file.path);
    if(downloaded.error || !downloaded.data || downloaded.data.size!==file.size || downloaded.data.type!==file.type)throw new Error('לא ניתן לאמת את הקובץ המצורף');
    const bytes=new Uint8Array(await downloaded.data.arrayBuffer()); let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return {base64:btoa(binary),file_name:file.name,mime_type:file.type};
  }));
  const args={_id:data.id,_user:context.userId,_topic:feedbackTopic(data),_content:data.content,_sender:sender,_body:body};
  const saved = await admin.rpc('record_app_feedback_files',{...args,_files:data.attachments});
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
      const accepted=!response.error && output.success && output.data.success===true && !!providerId;
      results[row.id]={accepted,providerId,reason:response.error?'request_failed':output.success?output.data.error ?? (!providerId?'missing_provider_id':null):'unverified_response'};
      if(accepted)for(const [index,file] of media.entries()){
        try{
          const sent=await admin.functions.invoke('send-whatsapp',{body:{phone_number:row.phone,message:`קובץ מצורף לפידבק: ${data.attachments[index]?.name ?? ''}`,file,tenant_id:row.id,force_official:true}});
          const parsed=z.object({success:z.boolean().optional(),message_id:z.string().optional(),idMessage:z.string().optional()}).safeParse(sent.data);
          const id=parsed.success?parsed.data.message_id??parsed.data.idMessage??null:null;
          results[`${row.id}:file:${index}`]={accepted:!sent.error&&parsed.success&&parsed.data.success===true&&!!id,providerId:id,reason:id?null:'file_send_unverified'};
        }catch{results[`${row.id}:file:${index}`]={accepted:false,providerId:null,reason:'file_send_unverified'};}
      }
    } catch { results[row.id]={accepted:false,providerId:null,reason:'unverified_response'}; }
  }));
  const update = await admin.from('app_feedback').update({whatsapp_result:results}).eq('id',record.id).eq('user_id',context.userId);
  return {id:record.id,inApp:true,whatsapp:!recipients.error && !update.error && ids.every(id => results[id]?.accepted && media.every((_,index)=>results[`${id}:file:${index}`]?.accepted)) ? 'accepted' as const : 'unverified' as const};
});