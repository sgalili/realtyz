import { ruleSettingsPatch, saveWithSettings } from './monitorRuleSettings';
import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { ruleInput } from './fbMonitorPolicy';
const scope=z.object({workspace:z.string().uuid()});
const identity=scope.extend({id:z.string().uuid()});
export const readMonitorStack=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>scope.extend({limit:z.number().int().min(50).max(1000).default(100)}).parse(input)).handler(async({data,context})=>{
  const access=await context.supabase.rpc('ws_current_access',{_ws:data.workspace});if(access.error || !access.data)throw new Error('אין הרשאה לסביבת העבודה');
  const [rules,matches,runs,groups,pages,attributions]=await Promise.all([
    context.supabase.from('fb_monitor_rules').select('*').eq('workspace_owner_id',data.workspace).order('created_at'),
    context.supabase.from('fb_monitor_matches').select('*').eq('workspace_owner_id',data.workspace).order('updated_at',{ascending:false}).limit(data.limit),
    context.supabase.from('fb_monitor_runs').select('id,rule_id,status,error,found_count,created_at,completed_at').eq('workspace_owner_id',data.workspace).order('created_at',{ascending:false}).limit(200),
    context.supabase.from('fb_user_groups').select('group_id,group_name,is_selected,group_icon').eq('workspace_owner_id',data.workspace).eq('is_blocked',false).limit(1000),
    context.supabase.from('messenger_page_bindings').select('page_id,page_name,page_avatar_url').eq('owner_id',data.workspace),
    context.supabase.from('fb_monitor_attributions').select('match_id,rule_id,matched_keywords').eq('workspace_owner_id',data.workspace).limit(5000),
  ]);
  if ([rules,matches,runs,groups,pages,attributions].some(r=>r.error)) throw new Error('טעינת מחסנית החיפושים נכשלה');
  return {rules:rules.data??[],matches:matches.data??[],runs:runs.data??[],groups:groups.data??[],pages:pages.data??[],attributions:attributions.data??[]};
});
export const saveMonitorRule=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>scope.extend({id:z.string().uuid().optional(),rule:ruleInput}).parse(input)).handler(async({data,context})=>{
  const access=await context.supabase.rpc('ws_current_access',{_ws:data.workspace}); if(access.error || !access.data) throw new Error('אין הרשאה לסביבת העבודה');
  const row={...data.rule,workspace_owner_id:data.workspace,updated_at:new Date().toISOString()};
  const saved=data.id?await saveWithSettings(row,r=>context.supabase.from('fb_monitor_rules').update(r as never).eq('id',data.id!).eq('workspace_owner_id',data.workspace).select('id').single()):await saveWithSettings(row,r=>context.supabase.from('fb_monitor_rules').insert(r as never).select('id').single());
  if(saved.error) throw new Error('שמירת החיפוש נכשלה'); return saved.data;
});
export const changeMonitorRule=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>identity.extend({enabled:z.boolean().optional(),remove:z.boolean().default(false),patch:ruleSettingsPatch.optional()}).parse(input)).handler(async({data,context})=>{
  if(data.patch){ const access=await context.supabase.rpc('ws_current_access',{_ws:data.workspace}); if(access.error || !access.data) throw new Error('אין הרשאה לסביבת העבודה');
    const {group_ids,...rest}=data.patch; const patch={...rest,...(group_ids?{extra_group_ids:group_ids.filter(id=>/^\d+$/.test(id)),group_scope:group_ids.length?'replace':'connected'}:{}),updated_at:new Date().toISOString()};
    const r=await saveWithSettings(patch,x=>context.supabase.from('fb_monitor_rules').update(x as never).eq('id',data.id).eq('workspace_owner_id',data.workspace)); if(r.error) throw new Error('עדכון החיפוש נכשל'); return {ok:true}; }
  const result=data.remove?await context.supabase.from('fb_monitor_rules').delete().eq('id',data.id).eq('workspace_owner_id',data.workspace):await context.supabase.from('fb_monitor_rules').update({enabled:data.enabled??false}).eq('id',data.id).eq('workspace_owner_id',data.workspace);
  if(result.error) throw new Error('עדכון החיפוש נכשל'); return {ok:true};
});
export const runMonitorRule=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>identity.extend({origin:z.string().url()}).parse(input)).handler(async({data,context})=>{
  const { requireMonitoringRunning } = await import('./monitoringActivity.server');
  await requireMonitoringRunning(context.supabase, data.workspace);
  const rule=await context.supabase.from('fb_monitor_rules').select('*').eq('id',data.id).eq('workspace_owner_id',data.workspace).single(); if(rule.error || !rule.data) throw new Error('החיפוש אינו זמין');
  const [groups,pages]=await Promise.all([context.supabase.from('fb_user_groups').select('group_id,group_name,is_selected').eq('workspace_owner_id',data.workspace).eq('is_blocked',false).limit(1000),context.supabase.from('messenger_page_bindings').select('page_id,page_name').eq('owner_id',data.workspace)]);
  if(groups.error || pages.error) throw new Error('לא ניתן לבדוק את מקורות הסריקה');
  const r=rule.data; const extras=new Set(r.extra_group_ids); const targets:{url:string;name:string;kind:string}[]=[];
  if(r.scan_scope!=='page') for(const g of groups.data??[]) { if(!/^\d+$/.test(g.group_id)) continue; const included=r.group_scope==='replace'?extras.has(g.group_id):g.is_selected || (r.group_scope==='append'&&extras.has(g.group_id)); if(included) targets.push({url:`https://www.facebook.com/groups/${g.group_id}`,name:g.group_name??g.group_id,kind:'group'}); }
  if(r.scan_scope!=='groups') for(const p of pages.data??[]) if(r.page_ids.includes(p.page_id)) targets.push({url:`https://www.facebook.com/${p.page_id}`,name:p.page_name??p.page_id,kind:'page'});
  if(!targets.length) throw new Error('לא נבחרו מקורות מחוברים לסריקה');
  const origin=new URL(data.origin); if(!['https:','http:'].includes(origin.protocol) || (origin.protocol==='http:' && origin.hostname!=='localhost')) throw new Error('כתובת לא תקינה');
  // Caller can never redirect credentials/callbacks to another origin.
  const {getRequest}=await import('@tanstack/react-start/server'); const requestOrigin=new URL(getRequest().url).origin; if(origin.origin!==requestOrigin) throw new Error('כתובת לא מורשית');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const run=await supabaseAdmin.from('fb_monitor_runs').insert({workspace_owner_id:data.workspace,rule_id:r.id,requested_by:context.userId,rule_snapshot:{...r,enabled:true},targets}).select('*').single();
  if(run.error) throw new Error('החיפוש כבר בהרצה או שלא ניתן לשמור ריצה');
  const {dispatchMonitor}=await import('./fbMonitor.server');
  try {await dispatchMonitor(supabaseAdmin,data.workspace,{job_type:'monitor_scan',job_id:run.data.id,dispatch_token:run.data.dispatch_token,targets},requestOrigin);await supabaseAdmin.from('fb_monitor_runs').update({status:'running'}).eq('id',run.data.id).eq('status','queued');}
  catch(error){const message=error instanceof Error?error.message:'הרצה נכשלה';await supabaseAdmin.from('fb_monitor_runs').update({status:'failed',error:message,completed_at:new Date().toISOString()}).eq('id',run.data.id);throw error;}
  return {id:run.data.id};
});
export const readMonitorConversation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>identity.parse(input)).handler(async({data,context})=>{
  const [turns,outbox]=await Promise.all([context.supabase.from('fb_monitor_turns').select('*').eq('match_id',data.id).eq('workspace_owner_id',data.workspace).order('created_at').limit(200),context.supabase.from('fb_monitor_outbox').select('id,body,status,error,created_at').eq('match_id',data.id).eq('workspace_owner_id',data.workspace).order('created_at',{ascending:false}).limit(50)]);
  if(turns.error || outbox.error) throw new Error('טעינת השיחה נכשלה');return {turns:turns.data??[],outbox:outbox.data??[]};
});
export const actOnMonitorMatch=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>identity.extend({action:z.enum(['mode','draft','send','dismiss']),mode:z.enum(['manual','autopilot','copilot']).optional(),channel:z.enum(['messenger','comment']).default('messenger'),confirmed:z.boolean().default(false),text:z.string().trim().max(4000).optional(),version:z.number().int().nonnegative().optional(),requestKey:z.string().uuid().optional()}).parse(input)).handler(async({data,context})=>{
  const match=await context.supabase.from('fb_monitor_matches').select('*').eq('id',data.id).eq('workspace_owner_id',data.workspace).single();if(match.error || !match.data) throw new Error('הממצא אינו זמין');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {draftMonitorReply,sendMonitorReply}=await import('./fbMonitor.server');
  if(data.action==='dismiss') {const saved=await supabaseAdmin.from('fb_monitor_matches').update({status:'dismissed',mode:'manual'}).eq('id',data.id);if(saved.error)throw new Error('העדכון נכשל');return {ok:true};}
  const { requireMonitoringRunning } = await import('./monitoringActivity.server');
  if (!(data.action === 'mode' && data.mode === 'manual')) await requireMonitoringRunning(context.supabase, data.workspace);
  if(data.action==='mode'){
    if(!data.mode || (data.mode==='autopilot' && !data.confirmed)) throw new Error('יש לאשר בנפרד שליחה אוטומטית עבור השיחה');
    if(data.mode==='autopilot' && (!match.data.thread_id || match.data.recommended_action==='skip')) throw new Error('לא ניתן להפעיל שליחה אוטומטית לממצא הזה');
    const saved=await supabaseAdmin.from('fb_monitor_matches').update({mode:data.mode,last_error:null}).eq('id',data.id).select('*').single();if(saved.error) throw new Error('עדכון מצב ריטה נכשל');
    if(data.mode!=='manual'){const draft=await draftMonitorReply(supabaseAdmin,saved.data);if(data.mode==='autopilot'){const {getRequest}=await import('@tanstack/react-start/server');await sendMonitorReply(supabaseAdmin,{...saved.data,draft_version:saved.data.draft_version+1},draft.reply,saved.data.draft_version+1,`activation:${crypto.randomUUID()}`,context.userId,new URL(getRequest().url).origin);}}
    return {ok:true};
  }
  if(data.action==='draft'){await draftMonitorReply(supabaseAdmin,match.data);return {ok:true};}
  if(!data.confirmed || !data.text || data.version===undefined || !data.requestKey) throw new Error('נדרש אישור שליחה ותוכן הודעה');
  const {getRequest}=await import('@tanstack/react-start/server');await sendMonitorReply(supabaseAdmin,match.data,data.text,data.version,data.requestKey,context.userId,new URL(getRequest().url).origin,data.channel,false);return {ok:true};
});
