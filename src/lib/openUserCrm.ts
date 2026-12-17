import { supabase } from '@/integrations/supabase/client';

/** Opens a platform user's CRM card (a lead with the same phone), else their public broker page; back returns here. */
export async function openUserCrm(navigate: (to: string, options?: { state?: unknown }) => void, userId: string, phone?: string | null) {
  let raw = phone ?? null;
  if (raw == null) {
    const { data } = await supabase.from('profiles').select('phone').eq('id', userId).maybeSingle();
    raw = data?.phone ?? null;
  }
  const digits = (raw ?? '').replace(/\D/g, '');
  const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
  const intl = local.startsWith('0') ? `972${local.slice(1)}` : digits;
  const state = { crmReturnTo: window.location.pathname + window.location.search };
  if (digits) {
    const { data: lead } = await supabase.from('leads').select('id').in('phone_number', [local, intl, `+${intl}`]).limit(1).maybeSingle();
    if (lead?.id) { navigate(`/lead-crm/${lead.id}`, { state }); return; }
  }
  navigate(`/broker/${userId}`, { state });
}
