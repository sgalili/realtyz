import { supabase } from '@/integrations/supabase/client';

/**
 * Opens a platform user's client card in my own CRM (a lead with the same phone, assigned to me).
 * A user without one gets it now, so the click never lands on a public profile page. Back returns to where I was.
 */
export async function openUserCrm(navigate: (to: string, options?: { state?: unknown }) => void, userId: string, phone?: string | null) {
  const state = { crmReturnTo: window.location.pathname + window.location.search };
  const { data: profile } = await supabase.from('profiles').select('phone, full_name').eq('id', userId).maybeSingle();
  const raw = phone ?? profile?.phone ?? null;
  const digits = (raw ?? '').replace(/\D/g, '');
  const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
  const intl = local.startsWith('0') ? `972${local.slice(1)}` : digits;
  const { data: auth } = await supabase.auth.getUser();
  const me = auth.user?.id;
  if (digits && me) {
    const { data: mine } = await supabase.from('leads').select('id').eq('assigned_to', me).in('phone_number', [local, intl, `+${intl}`, `${local.slice(0, 3)}-${local.slice(3)}`, `+${intl.slice(0, 3)} ${intl.slice(3)}`]).order('created_at', { ascending: true }).limit(1).maybeSingle();
    if (mine?.id) { navigate(`/lead-crm/${mine.id}`, { state }); return; }
    const { data: created, error } = await supabase.from('leads')
      .insert({ full_name: profile?.full_name?.trim() || local, phone_number: local, workspace_owner_id: me, assigned_to: me, status: 'new', lead_stage: 'new' } as never)
      .select('id').single();
    if (!error && created) { navigate(`/lead-crm/${(created as { id: string }).id}`, { state }); return; }
  }
  navigate(`/broker/${userId}`, { state });
}
