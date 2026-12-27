import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { mergePersonalWaChatMessages, personalWaChatTarget, personalWaChatThreads, personalWaHistoryMedia, systemPersonalWaMessages, type PersonalWaChatMessage } from './personalWaChats';

const input = z.object({ page:z.number().int().min(0).max(20).default(0), instance:z.string().regex(/^\d+$/).optional(), chat:z.string().refine(personalWaChatTarget).optional(), accountId:z.string().uuid().optional(), count:z.number().int().min(100).max(1000).default(100) });
export const getPersonalWaChats = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((value:unknown)=>input.parse(value)).handler(async({data,context})=>{
  let logsQuery=context.supabase.from('personal_whatsapp_message_log').select('external_id,instance_id,chat_id,body,direction,provider_timestamp,created_at,payload,delivery_status').eq('workspace_owner_id',context.userId).in('direction',data.instance&&data.chat?['in','out','status']:['in','out']);
  let jobsQuery=context.supabase.from('campaign_activity_queue').select('wa_instance_id,target_ref,target_label,payload,completed_at,created_at').eq('workspace_owner_id',context.userId).in('status',['completed','failed']).not('wa_instance_id','is',null);
  if(data.instance&&data.chat){logsQuery=logsQuery.eq('instance_id',data.instance).eq('chat_id',data.chat);jobsQuery=jobsQuery.eq('wa_instance_id',data.instance).eq('target_ref',data.chat);}
  const [logs,jobs]=await Promise.all([logsQuery.order('created_at',{ascending:false}).range(data.page*500,data.page*500+499),jobsQuery.order('created_at',{ascending:false}).range(data.page*500,data.page*500+499)]);
  if(logs.error||jobs.error)throw new Error('לא ניתן לטעון את השיחות כרגע');
  const rows:PersonalWaChatMessage[]=[];
  // The file sent with a campaign message shows in its bubble (a short signed link to the private campaign file).
  const mediaPaths=[...new Set((jobs.data??[]).map(job=>{const p=job.payload as Record<string,any>|null;return typeof p?.media?.path==='string'?p.media.path as string:null;}).filter((path):path is string=>!!path&&path.startsWith(`${context.userId}/`)))];
  const signedMedia=new Map<string,string>();
  if(mediaPaths.length){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:signed}=await supabaseAdmin.storage.from('personal-wa-media').createSignedUrls(mediaPaths.slice(0,200),3600);for(const item of signed??[])if(item.path&&item.signedUrl)signedMedia.set(item.path,item.signedUrl);}
  const jobMedia=(payload:Record<string,any>):PersonalWaChatMessage['media']|undefined=>{const m=payload['media'];const url=typeof m?.path==='string'?signedMedia.get(m.path):undefined;if(!url)return undefined;const mime=String(m.mime??'');return{kind:mime.startsWith('video/')?'video':mime.startsWith('image/')?'image':mime.startsWith('audio/')?'audio':'document',directUrl:url,fileName:typeof m.name==='string'?m.name:null};};
  // A chat that got a Rita draft or answer after a campaign counts as a system chat, also for group members answered in private.
  let repliesQuery=context.supabase.from('personal_wa_campaign_replies').select('instance_id,chat_id,incoming_external_id,incoming_text,created_at').eq('workspace_owner_id',context.userId);
  if(data.instance&&data.chat)repliesQuery=repliesQuery.eq('instance_id',data.instance).eq('chat_id',data.chat);
  const replies=await repliesQuery.order('created_at',{ascending:false}).limit(200);
  for(const reply of replies.data??[])rows.push({id:reply.incoming_external_id,instance:reply.instance_id,chat:reply.chat_id,name:reply.chat_id,body:reply.incoming_text,time:reply.created_at,outgoing:false,initiated:true,status:''});
  for(const job of jobs.data??[]){const payload=job.payload&&typeof job.payload==='object'&&!Array.isArray(job.payload)?job.payload:{};const id=payload['provider_message_id'];if(typeof id!=='string'||!id||!job.wa_instance_id||!job.target_ref||!personalWaChatTarget(job.target_ref))continue;rows.push({id,instance:job.wa_instance_id,chat:job.target_ref,name:job.target_label??job.target_ref,body:typeof payload['body']==='string'?payload['body']:'',time:job.completed_at??job.created_at,outgoing:true,initiated:true,status:typeof payload['provider_failed']==='string'?'failed':'accepted',...(jobMedia(payload as Record<string,any>)?{media:jobMedia(payload as Record<string,any>)}:{}),...(typeof payload['provider_failed']==='string'?{error:payload['provider_failed']}:{})});}
  for(const log of logs.data??[]){if(!log.chat_id||!personalWaChatTarget(log.chat_id))continue;const payload=log.payload&&typeof log.payload==='object'&&!Array.isArray(log.payload)?log.payload:{};rows.push({id:log.external_id,instance:log.instance_id,chat:log.chat_id,name:typeof payload['chatName']==='string'?payload['chatName']:log.chat_id,body:log.body??'',time:log.provider_timestamp??log.created_at,outgoing:log.direction!=='in',initiated:false,status:log.delivery_status,...(log.direction==='status'?{statusOnly:true,...(typeof payload['description']==='string'&&payload['description']?{error:payload['description']}:{})}:{})});}
  let liveError:string|null=null;
  if(data.instance&&data.chat&&data.accountId&&rows.some(row=>row.initiated&&row.instance===data.instance&&row.chat===data.chat)){
    try{
      const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
      const {loadPersonalConnection}=await import('./personalWhatsAppCampaign.server');
      const connection=await loadPersonalConnection(supabaseAdmin,context.userId,data.accountId);
      if(connection.instance!==data.instance)throw new Error('account changed');
      const {personalGreenChatHistory}=await import('./personalWhatsAppProvider.server');
      const history=await personalGreenChatHistory(connection,data.chat,data.count);
      if(Array.isArray(history))for(const item of history){if(!item||typeof item!=='object'||Array.isArray(item))continue;const row=item as Record<string,unknown>;if(typeof row['idMessage']!=='string'||!row['idMessage'])continue;const time=Number(row['timestamp']);if(!Number.isFinite(time)||time<=0)continue;const text=row['textMessage']??row['caption'];const media=personalWaHistoryMedia(row);rows.push({id:row['idMessage'],instance:data.instance,chat:data.chat,name:data.chat,body:typeof text==='string'?text:media?'':'הודעת מדיה',time:new Date(time*1000).toISOString(),outgoing:row['type']==='outgoing',initiated:false,status:typeof row['statusMessage']==='string'?row['statusMessage']:'',...(media?{media}:{})});}
    }catch{liveError='ההיסטוריה השמורה מוצגת. ההיסטוריה מוואטסאפ אינה זמינה כרגע.';}
  }
  const messages=mergePersonalWaChatMessages(systemPersonalWaMessages(rows));
  return {messages,threads:personalWaChatThreads(messages),hasMore:logs.data?.length===500||jobs.data?.length===500,liveError};
});
