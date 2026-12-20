import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { supabase } from '@/integrations/supabase/client';

export type ContactSuppression = { user_id: string; reason: string; source_text: string | null; created_at: string };

const CONFIRMATION = 'המשתמש ביקש במפורש, בכתב ובהקלטה, לחזור לרשימת התפוצה';

/** Shown instead of the next step: the user asked to be removed. Nothing we start goes out to them until a Super Admin undoes it. */
export function RemovalNotice({ userId, female, row }: { userId: string; female: boolean; row: ContactSuppression }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [checked, setChecked] = useState(false);
  const lift = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase.rpc as any)('admin_lift_contact_suppression', { _user: userId, _confirmation: CONFIRMATION });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(female ? 'היא חזרה לרשימת התפוצה' : 'הוא חזר לרשימת התפוצה');
      setConfirming(false); setChecked(false);
      void qc.invalidateQueries({ queryKey: ['contact-suppressions'] });
      void qc.invalidateQueries({ queryKey: ['admin-declined-brokers'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const when = new Date(row.created_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  return <div role="status" className="mx-2.5 mt-2 space-y-1 rounded-lg bg-destructive/10 px-2 py-1.5 text-xs">
    <div className="flex items-center gap-2">
      <Ban className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
      <b className="min-w-0 flex-1 text-destructive">{female ? 'ביקשה' : 'ביקש'} הסרה מרשימת התפוצה</b>
      {!confirming && <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" onClick={() => setConfirming(true)}>ביטול הסרה</Button>}
    </div>
    <p>{row.source_text ? <>ההודעה: "{row.source_text}" · </> : null}{when}</p>
    <p className="text-muted-foreground">בוצע: ההזמנות והתזכורות בוטלו, ולא תישלח {female ? 'אליה' : 'אליו'} שום הודעה יזומה בשום ערוץ. מענה אוטומטי או חצי אוטומטי יישלח רק אם {female ? 'היא תפנה' : 'הוא יפנה'} אלינו.</p>
    {confirming && <div className="space-y-2 rounded-md bg-background p-2">
      <label className="flex cursor-pointer items-start gap-2">
        <Checkbox checked={checked} onCheckedChange={v => setChecked(v === true)} className="mt-0.5" />
        <span>אני {female ? 'מאשר שהיא ביקשה' : 'מאשר שהוא ביקש'} במפורש, בכתב ובהקלטה, לחזור לרשימת התפוצה</span>
      </label>
      <div className="flex items-center gap-2">
        <Button size="sm" className="h-8 bg-success text-success-foreground hover:bg-success/90" disabled={!checked || lift.isPending} onClick={() => lift.mutate()}>{lift.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'החזרה לרשימת התפוצה'}</Button>
        <Button size="sm" variant="ghost" className="h-8" onClick={() => { setConfirming(false); setChecked(false); }}>ביטול</Button>
      </div>
    </div>}
  </div>;
}
