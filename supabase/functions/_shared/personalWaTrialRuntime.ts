/** Shared server-only trial maintenance; caller must authorize before passing an admin client. */
type Env = (name: string) => string | undefined;
const base = 'https://api.green-api.com';
export async function personalWaPartner(admin: any, env: Env) {
  const { data, error } = await admin.from('platform_private_settings').select('green_partner_token').eq('id', true).maybeSingle();
  if (error) throw new Error('partner_settings_unavailable');
  return String(data?.green_partner_token ?? env('GREENAPI_PARTNER_TOKEN') ?? '').trim();
}
export async function personalWaAccess(admin: any, owner: string, instance: string | null = null, consume = false) {
  const { data, error } = await admin.rpc('personal_wa_access', { _owner: owner, _instance: instance, _consume: consume });
  if (error) throw new Error('בדיקת הניסיון והמנוי נכשלה');
  return data === true;
}
export async function notifyPersonalWaTrial(admin: any, owner: string, env: Env, request: typeof fetch = fetch) {
  const { data: trial } = await admin.from('personal_whatsapp_trials').select('admin_notified_at,admin_notify_attempt_at').eq('user_id', owner).maybeSingle();
  if (!trial || trial.admin_notified_at || (trial.admin_notify_attempt_at && Date.now()-Date.parse(trial.admin_notify_attempt_at)<300000)) return;
  // CAS prevents parallel retries from sending the same alert.
  let claim = admin.from('personal_whatsapp_trials').update({ admin_notify_attempt_at: new Date().toISOString() }).eq('user_id', owner).is('admin_notified_at', null);
  claim = trial.admin_notify_attempt_at ? claim.eq('admin_notify_attempt_at', trial.admin_notify_attempt_at) : claim.is('admin_notify_attempt_at', null);
  const { data: claimed, error: claimError } = await claim.select('user_id');
  if (claimError || !claimed?.length) return;
  const { data: roles, error } = await admin.from('user_roles').select('user_id').eq('role','super_admin').order('user_id').limit(1);
  const id = roles?.[0]?.user_id;
  const { data: profile } = id ? await admin.from('profiles').select('phone').eq('id', id).maybeSingle() : {data:null};
  const phone = String(profile?.phone ?? '').replace(/\D/g,'').replace(/^0/,'972');
  let failure = 'missing_admin_phone'; let accepted = false;
  if (!error && /^9725\d{8}$/.test(phone)) {
    try {
      const response = await request(`${env('SUPABASE_URL')}/functions/v1/send-whatsapp`, {
        method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${env('SUPABASE_SERVICE_ROLE_KEY') ?? ''}`},
        body:JSON.stringify({phone_number:phone,tenant_id:id,force_official:true,message:'בקשת ניסיון חדשה לוואטסאפ אישי ב-TORAFF. חסר מפתח Partner של Green API. יש להזין אותו תחת חיבורים כדי להשלים את החיבור. הבקשה מופיעה ברשימת ניסיונות הוואטסאפ.'}),
        signal:AbortSignal.timeout(10000),
      });
      const result = await response.json().catch(()=>null);
      accepted = response.ok && result?.success===true && !!result?.message_id;
      failure = accepted ? '' : 'official_admin_alert_not_accepted';
    } catch { failure='official_admin_alert_unavailable'; }
  }
  await admin.from('personal_whatsapp_trials').update({admin_notified_at:accepted?new Date().toISOString():null,admin_notify_error:accepted?null:failure}).eq('user_id',owner);
}
export function deletionConfirmed(response: Record<string, unknown>) {
  return response['deleteInstanceAccount'] === true || response['code'] === 404;
}
/** Existing minute dispatcher calls this: revoke immediately at expiry, retry provider cleanup, never touch paid/scanner/other-owner instances. */
export async function maintainPersonalWaTrials(admin: any, env: Env, request: typeof fetch = fetch) {
  const { data: trials, error } = await admin.rpc('claim_personal_wa_trial_cleanup');
  if (error) throw new Error('trial_cleanup_claim_failed');
  let deleted=0, deferred=0;
  for (const t of trials ?? []) {
    try {
      if (await personalWaAccess(admin,t.user_id)) {
        await admin.from('personal_whatsapp_trials').update({status:'converted',cleanup_lease_until:null}).eq('user_id',t.user_id).eq('status','deleting');continue;
      }
      // personal_wa_access deliberately blocks deleting rows; recheck confirmed payment separately.
      const {data:paid,error:paidError}=await admin.rpc('personal_wa_subscription_active',{_owner:t.user_id});
      if(paidError)throw new Error('subscription_check_unavailable');
      if(paid===true){await admin.from('personal_whatsapp_trials').update({status:'converted',cleanup_lease_until:null}).eq('user_id',t.user_id).eq('status','deleting');continue;}
      const instance = t.instance_id;
      if(instance){
        if(instance===env('GREEN_SCANNER_INSTANCE_ID') || !/^\d{1,12}$/.test(instance))throw new Error('protected_instance');
        const {data:settings,error:settingsError}=await admin.from('workspace_whatsapp_settings').select('workspace_owner_id,green_api_instance_id,green_api_token').eq('green_api_instance_id',instance).limit(2);
        if(settingsError || (!t.provider_deleted_at && (settings?.length!==1 || settings[0].workspace_owner_id!==t.user_id)) || (settings?.length && settings[0].workspace_owner_id!==t.user_id))throw new Error('instance_ownership_changed');
        if(!t.provider_deleted_at){
        const partner = await personalWaPartner(admin,env);if(!partner)throw new Error('partner_missing');
        const token = settings[0].green_api_token;
        if(token){
          const logout=await request(`${base}/waInstance${instance}/logout/${encodeURIComponent(token)}`,{signal:AbortSignal.timeout(7000)});
          if(!logout.ok && logout.status!==404)throw new Error('logout_failed');
        }
        const {data:latestPaid,error:latestError}=await admin.rpc('personal_wa_subscription_active',{_owner:t.user_id});
        if(latestError)throw new Error('subscription_check_unavailable');
        if(latestPaid===true){await admin.from('personal_whatsapp_trials').update({status:'converted',cleanup_lease_until:null}).eq('user_id',t.user_id).eq('status','deleting');continue;}
        const response=await request(`${base}/partner/deleteInstanceAccount/${encodeURIComponent(partner)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idInstance:Number(instance)}),signal:AbortSignal.timeout(7000)});
        const result=await response.json().catch(()=>({}));
        if(!response.ok || !deletionConfirmed(result))throw new Error('deletion_not_confirmed');
        const receipt=await admin.from('personal_whatsapp_trials').update({provider_deleted_at:new Date().toISOString()}).eq('user_id',t.user_id).eq('status','deleting').eq('cleanup_lease_until',t.cleanup_lease_until);
        if(receipt.error)throw new Error('deletion_receipt_save_failed');
        }
        const cleared=await admin.from('workspace_whatsapp_settings').update({green_api_instance_id:null,green_api_token:null,qr_status:'disconnected',qr_phone:null}).eq('workspace_owner_id',t.user_id).eq('green_api_instance_id',instance);
        if(cleared.error)throw new Error('connection_clear_failed');
        // Only unsent personal jobs are cancelled. Completed/sent records never change.
        await admin.from('campaign_activity_queue').update({status:'cancelled',last_error:'trial_expired'}).eq('workspace_owner_id',t.user_id).eq('wa_instance_id',instance).eq('status','pending');
      }
      const saved=await admin.from('personal_whatsapp_trials').update({status:'deleted',cleanup_error:null,cleanup_lease_until:null}).eq('user_id',t.user_id).eq('status','deleting');
      if(saved.error)throw new Error('cleanup_save_failed');deleted++;
    }catch(error){
      deferred++;
      const code=error instanceof Error?error.message:'cleanup_unavailable';
      await admin.from('personal_whatsapp_trials').update({cleanup_error:code,next_cleanup_at:new Date(Date.now()+300000).toISOString(),cleanup_lease_until:null}).eq('user_id',t.user_id).eq('status','deleting');
    }
  }
  // Retry missing-key admin alerts through the same dispatcher; no extra timer.
  if(!(await personalWaPartner(admin,env))){
    const {data:pending}=await admin.from('personal_whatsapp_trials').select('user_id').eq('status','active').is('admin_notified_at',null).gt('expires_at',new Date().toISOString()).order('started_at').limit(3);
    for(const row of pending??[])await notifyPersonalWaTrial(admin,row.user_id,env,request);
  }
  return {deleted,deferred};
}
