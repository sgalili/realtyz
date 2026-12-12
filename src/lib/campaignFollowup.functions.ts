import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { campaignFollowupSchema } from './campaignFollowup';
const scope=z.object({workspace:z.string().uuid(),key:z.string().min(1).max(300),channel:z.string().min(1).max(40)});
export const readCampaignFollowup=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((value:unknown)=>scope.parse(value)).handler(async({data,context})=>{
 const access=await context.supabase.rpc('ws_current_access',{_ws:data.workspace});
 if(access.error||!access.data)throw new Error('אין הרשאה למרחב העבודה');
 const row=await context.supabase.from('campaign_followup_preferences').select('mode,identity').eq('workspace_owner_id',data.workspace).eq('user_id',context.userId).eq('campaign_key',data.key).eq('channel',data.channel).maybeSingle();
 if(row.error)throw new Error('לא ניתן לטעון את הגדרות ההמשך');
 return row.data?campaignFollowupSchema.parse(row.data):null;
});
export const saveCampaignFollowup=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((value:unknown)=>scope.extend({settings:campaignFollowupSchema}).parse(value)).handler(async({data,context})=>{
 const access=await context.supabase.rpc('ws_current_access',{_ws:data.workspace});
 if(access.error||!access.data)throw new Error('אין הרשאה למרחב העבודה');
 const saved=await context.supabase.from('campaign_followup_preferences').upsert({workspace_owner_id:data.workspace,user_id:context.userId,campaign_key:data.key,channel:data.channel,mode:data.settings.mode,identity:data.settings.identity,updated_at:new Date().toISOString()},{onConflict:'workspace_owner_id,user_id,campaign_key'}).select('mode,identity').single();
 if(saved.error)throw new Error('הגדרות המשך ההודעה לא נשמרו');
 return campaignFollowupSchema.parse(saved.data);
});