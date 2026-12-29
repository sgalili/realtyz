import { createServerFn } from '@tanstack/react-start';

/** The usage price list for visitors who are not signed in (the public pricing page). Read only, public labels and prices. */
export const getPublicActionPricing = createServerFn({ method: 'GET' }).handler(async () => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.from('action_pricing').select('action_key,label_he,unit_he,price_agorot').order('sort_order');
  if (error) throw new Error('לא ניתן לטעון את המחירון');
  return (data ?? []) as Array<{ action_key: string; label_he: string; unit_he: string; price_agorot: number }>;
});
