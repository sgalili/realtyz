import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Super Admin only: Green API partner key for automatic personal WhatsApp setup. */
export function GreenPartnerTokenCard() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = useQuery({
    queryKey: ['green-partner-token-set'],
    queryFn: async () => {
      const { data, error } = await supabase.from('platform_private_settings').select('green_partner_token').eq('id', true).maybeSingle();
      if (error) throw error;
      return !!data?.green_partner_token;
    },
  });
  async function save() {
    setBusy(true);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from('platform_private_settings').upsert({ id: true, green_partner_token: value.trim(), updated_at: new Date().toISOString(), updated_by: auth.user?.id ?? null });
    setBusy(false);
    if (error) { toast.error('השמירה נכשלה'); return; }
    setValue(''); toast.success('מפתח ה-Partner נשמר'); void saved.refetch();
  }
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Label htmlFor="green-partner">מפתח Partner של Green API</Label>
      <p className="text-xs text-muted-foreground">{saved.data ? 'מפתח שמור. חיבורי וואטסאפ אישי ששולמו יושלמו אוטומטית.' : 'לא הוזן עדיין. משתמשים יכולים לשלם, ותקבל/י הודעה על כל תשלום.'}</p>
      <div className="flex gap-2">
        <Input id="green-partner" dir="ltr" type="password" autoComplete="off" value={value} onChange={e => setValue(e.target.value)} placeholder={saved.data ? '••••••••' : ''} />
        <Button disabled={busy || value.trim().length < 8} onClick={() => void save()}>שמירה</Button>
      </div>
    </div>
  );
}
