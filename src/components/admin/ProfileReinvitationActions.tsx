import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { AccountReinvitationActions } from './AccountReinvitationActions';
import { BrokerNumberEditor } from './BrokerNumberEditor';

export function ProfileReinvitationActions({ ownerId }: { ownerId: string }) {
  const gate = useSuperAdminGate();
  const enabled = gate.enabled && ownerId !== gate.uid;
  const profile = useQuery({ queryKey: ['admin-profile-reinvite', gate.uid, ownerId], enabled, queryFn: async () => {
    const { data, error } = await supabase.from('profiles').select('id,full_name,email').eq('id', ownerId).abortSignal(AbortSignal.timeout(15000)).single();
    if (error) throw error;
    return data;
  } });
  const contact = useQuery({ queryKey: ['admin-profile-reinvite-contact', gate.uid, ownerId], enabled, queryFn: async () => {
    const { data, error } = await supabase.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', ownerId).eq('workspace_owner_id', ownerId).maybeSingle();
    if (error) throw error;
    return data;
  } });
  if (!enabled) return null;
  if (profile.isPending) return <p role="status">טוען פעולות הזמנה…</p>;
  if (!profile.data || profile.isError) return <p role="alert" className="text-destructive">לא ניתן לטעון פרטי הזמנה לחשבון.</p>;
  return <div className="space-y-2 border-b border-border pb-3">
    <AccountReinvitationActions key={ownerId} account={profile.data} />
    <BrokerNumberEditor key={ownerId} brokerId={ownerId} name={profile.data.full_name || 'החשבון'} phone={contact.data?.whatsapp_phone ?? null} kind="whatsapp" existingAccount />
    {contact.isError && <p role="alert" className="text-destructive">לא ניתן לקרוא את מספר הוואטסאפ השמור.</p>}
  </div>;
}