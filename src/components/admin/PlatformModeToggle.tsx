import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useBonusCredits } from '@/hooks/useBonusCredits';
import { usePersonalWaTrialDays } from '@/hooks/usePersonalWaTrialDays';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { usePlatformMode, type PlatformMode } from '@/hooks/usePlatformMode';

export function PlatformModeToggle() {
  const qc = useQueryClient();
  const { data: mode, isLoading: modeLoading, isPlaceholderData } = usePlatformMode();
  const isLoading = modeLoading || isPlaceholderData;
  const save = useMutation({
    mutationFn: async (next: PlatformMode) => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase.from('platform_system_settings')
        .update({ platform_mode: next, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null })
        .eq('id', true).select('platform_mode').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('אין הרשאה לשנות את מצב הפלטפורמה');
      return data.platform_mode as PlatformMode;
    },
    onSuccess: (m) => { qc.setQueryData(['platform-mode'], m); toast.success(m === 'brokers_only' ? 'הפלטפורמה במצב מתווכים בלבד' : 'הלוח הציבורי והשותפים הופעלו'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const full = mode === 'full_marketplace';
  return (<div className="space-y-3">
    <Card><CardContent className="flex items-center justify-between gap-4 p-4">
      <div className="min-w-0">
        <p className="font-bold">מצב פלטפורמה</p>
        <p className="text-sm text-muted-foreground">{full ? 'שוק מלא: לוח ציבורי + שותפים' : 'מתווכים בלבד (SaaS)'}</p>
      </div>
      <Switch aria-label="הפעלת לוח ציבורי ושותפים" checked={full} disabled={isLoading || save.isPending}
        onCheckedChange={(v) => save.mutate(v ? 'full_marketplace' : 'brokers_only')} />
    </CardContent></Card>
    <DailyBonusCreditsSetting />
    <PersonalWaTrialDaysSetting />
  </div>);
}

/** Super Admin-only: the daily bonus that resets every day; the welcome gift is edited in the billing screen. */
function DailyBonusCreditsSetting() {
  const qc = useQueryClient();
  const query = useBonusCredits();
  const [value, setValue] = useState('');
  useEffect(() => { if (query.data !== undefined) setValue(String(query.data.daily)); }, [query.data]);
  const n = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100000;
  const save = useMutation({
    mutationFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await (supabase as any).from('platform_system_settings')
        .update({ daily_bonus_credits: n, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null })
        .eq('id', true).select('daily_bonus_credits').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('אין הרשאה לשנות את הבונוס היומי');
      return Number(data.daily_bonus_credits);
    },
    onSuccess: (v) => { void qc.invalidateQueries({ queryKey: ['bonus-credits'] }); toast.success(`נשמר: ${v} קרדיטי בונוס בכל יום`); },
    onError: (e: Error) => toast.error(e.message),
  });
  return <Card><CardContent className="flex flex-wrap items-end justify-between gap-3 p-4">
    <div className="min-w-0 space-y-1">
      <label htmlFor="daily-bonus-credits" className="font-bold">קרדיטי בונוס בכל יום</label>
      <p className="text-sm text-muted-foreground">מתאפסים כל יום בחצות ולא נצברים. נוצלים לפני מתנת ההצטרפות ולפני קרדיטים בתשלום.</p>
    </div>
    <div className="flex items-center gap-2">
      <Input id="daily-bonus-credits" type="number" dir="ltr" min={0} max={100000} className="w-24" value={value} onChange={e => setValue(e.target.value)} />
      <Button onClick={() => save.mutate()} disabled={!valid || save.isPending || query.isLoading}>שמירה</Button>
    </div>
  </CardContent></Card>;
}

/** Super Admin-only: free personal WhatsApp trial length; new trial activations read the same saved value. */
function PersonalWaTrialDaysSetting() {
  const qc = useQueryClient();
  const query = usePersonalWaTrialDays();
  const [value, setValue] = useState('');
  useEffect(() => { if (query.data !== undefined) setValue(String(query.data)); }, [query.data]);
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= 90;
  const save = useMutation({
    mutationFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase.from('platform_system_settings')
        .update({ personal_wa_trial_days: n, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null })
        .eq('id', true).select('personal_wa_trial_days').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('אין הרשאה לשנות את ימי הניסיון');
      return Number(data.personal_wa_trial_days);
    },
    onSuccess: (v) => { qc.setQueryData(['personal-wa-trial-days'], v); toast.success(`נשמר: ${v} ימי ניסיון`); },
    onError: (e: Error) => toast.error(e.message),
  });
  return <Card><CardContent className="flex flex-wrap items-end justify-between gap-3 p-4">
    <label htmlFor="personal-wa-trial-days" className="font-bold">ימי ניסיון חינם בוואטסאפ שלי</label>
    <div className="flex items-center gap-2">
      <Input id="personal-wa-trial-days" type="number" dir="ltr" min={1} max={90} className="w-24" value={value} onChange={e => setValue(e.target.value)} />
      <Button onClick={() => save.mutate()} disabled={!valid || save.isPending || query.isLoading}>שמירה</Button>
    </div>
  </CardContent></Card>;
}
