import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const DAILY_BONUS_CREDITS_DEFAULT = 5;
export const WELCOME_BONUS_CREDITS_DEFAULT = 20;
export type BonusCredits = { daily: number; welcome: number };
export const BONUS_CREDITS_DEFAULT: BonusCredits = { daily: DAILY_BONUS_CREDITS_DEFAULT, welcome: WELCOME_BONUS_CREDITS_DEFAULT };

/** Super Admin-configured bonus amounts: a welcome gift once, and a daily bonus that resets every day. */
export function useBonusCredits() {
  return useQuery({
    queryKey: ['bonus-credits'],
    queryFn: async (): Promise<BonusCredits> => {
      const { data: rows, error } = await (supabase as any).rpc('get_public_platform_settings');
      if (error) throw error;
      const data = rows?.[0];
      return {
        daily: Number(data?.daily_bonus_credits ?? DAILY_BONUS_CREDITS_DEFAULT),
        welcome: Number(data?.welcome_bonus_credits ?? WELCOME_BONUS_CREDITS_DEFAULT),
      };
    },
    staleTime: 60_000,
  });
}

/** One line for every screen: "20 קרדיטים מתנה בהצטרפות ועוד 5 קרדיטי בונוס בכל יום". */
export function bonusCreditsLine(b: BonusCredits) {
  return `${b.welcome} קרדיטים מתנה בהצטרפות ועוד ${b.daily} קרדיטי בונוס בכל יום`;
}
