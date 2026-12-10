import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { PersonalWaAccount, PersonalWaAccountStatus } from './personalWhatsAppAccounts';

type Client = SupabaseClient<Database>;
const statuses = new Set<PersonalWaAccountStatus>(['disconnected', 'pending', 'connected', 'error']);
const status = (value: string): PersonalWaAccountStatus => statuses.has(value as PersonalWaAccountStatus) ? value as PersonalWaAccountStatus : 'error';

export async function listPersonalWaAccounts(admin: Client, owner: string): Promise<PersonalWaAccount[]> {
  const [primaryRead, secondaryRead, entitlementRead] = await Promise.all([
    admin.from('workspace_whatsapp_settings').select('id,green_api_instance_id,qr_status,qr_phone').eq('workspace_owner_id', owner).eq('connection_type', 'qr_session').maybeSingle(),
    admin.from('personal_whatsapp_accounts').select('id,green_api_instance_id,qr_status,qr_phone,billing_cancelled_at,created_at').eq('workspace_owner_id', owner).order('created_at', { ascending: true }),
    admin.from('grow_subscription_entitlements').select('personal_account_id,expires_at,cancelled_at,auto_renew').eq('user_id', owner).eq('workspace_owner_id', owner).eq('plan_code', 'personal_whatsapp_monthly').order('expires_at', { ascending: false }),
  ]);
  if (primaryRead.error || secondaryRead.error || entitlementRead.error) throw new Error('טעינת חשבונות הוואטסאפ נכשלה');
  const entitlements = entitlementRead.data ?? [];
  const paidUntil = (accountId: string | null) => entitlements.find(item => item.personal_account_id === accountId)?.expires_at ?? null;
  const renewalCancelled = (accountId: string) => entitlements.some(item => item.personal_account_id === accountId && (item.cancelled_at || !item.auto_renew));
  const accounts: PersonalWaAccount[] = [];
  if (primaryRead.data) {
    const access = primaryRead.data.green_api_instance_id ? await admin.rpc('personal_wa_access', { _owner: owner, _instance: primaryRead.data.green_api_instance_id, _consume: false }) : { data: false, error: null };
    if (access.error) throw new Error('טעינת חשבונות הוואטסאפ נכשלה');
    accounts.push({
      id: primaryRead.data.id,
      instanceId: primaryRead.data.green_api_instance_id,
      phone: primaryRead.data.qr_phone,
      status: access.data ? status(primaryRead.data.qr_status) : 'disconnected',
      secondary: false,
      paidUntil: paidUntil(null),
      renewalCancelled: false,
    });
  }
  for (const row of secondaryRead.data ?? []) {
    accounts.push({
      id: row.id,
      instanceId: row.green_api_instance_id,
      phone: row.qr_phone,
      status: status(row.qr_status),
      secondary: true,
      paidUntil: paidUntil(row.id),
      renewalCancelled: Boolean(row.billing_cancelled_at) || renewalCancelled(row.id),
    });
  }
  return accounts;
}

export async function loadAdditionalPersonalConnection(admin: Client, owner: string, accountId: string) {
  const { data: account, error } = await admin.from('personal_whatsapp_accounts').select('id,green_api_instance_id,green_api_token,qr_status,qr_phone').eq('id', accountId).eq('workspace_owner_id', owner).maybeSingle();
  if (error || !account?.green_api_instance_id || !account.green_api_token || account.qr_status !== 'connected' || !account.qr_phone) throw new Error('חשבון הוואטסאפ אינו מחובר');
  if (account.green_api_instance_id === process.env['GREEN_SCANNER_INSTANCE_ID']) throw new Error('מספר הסריקה אינו חיבור אישי');
  const [{ data: allowed, error: accessError }, primaryDuplicates, secondaryDuplicates] = await Promise.all([
    admin.rpc('personal_wa_access', { _owner: owner, _instance: account.green_api_instance_id, _consume: false }),
    admin.from('workspace_whatsapp_settings').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', account.green_api_instance_id),
    admin.from('personal_whatsapp_accounts').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', account.green_api_instance_id).neq('id', accountId),
  ]);
  if (accessError || !allowed || primaryDuplicates.error || secondaryDuplicates.error || primaryDuplicates.count || secondaryDuplicates.count) throw new Error('החיבור אינו זמין או אינו ייחודי לחשבון שלך');
  return { accountId: account.id, instance: account.green_api_instance_id, token: account.green_api_token, phone: account.qr_phone, secondary: true as const };
}
