import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PERSONAL_WA_TRIAL_DAYS } from '@/lib/personalWhatsAppTrialPolicy';

/** Super Admin-configured personal WhatsApp trial length; new trial activations read the same saved value. */
export function usePersonalWaTrialDays() {
  return useQuery({
    queryKey: ['personal-wa-trial-days'],
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase.rpc('get_public_platform_settings');
      if (error) throw error;
      return Number(data?.[0]?.personal_wa_trial_days ?? PERSONAL_WA_TRIAL_DAYS);
    },
    staleTime: 60_000,
  });
}
