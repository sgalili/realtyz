import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useServerFn } from '@tanstack/react-start';
import { checkGreenPartnerStatus, getGreenPartnerTokenStatus, saveGreenPartnerToken, syncGreenPartnerInstances } from '@/lib/greenAdmin.functions';

/** Super Admin only: Green API partner key for automatic personal WhatsApp setup. */
export function GreenPartnerTokenCard() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const readSaved = useServerFn(getGreenPartnerTokenStatus);
  const saveToken = useServerFn(saveGreenPartnerToken);
  const saved = useQuery({
    queryKey: ['green-partner-token-set'],
    queryFn: async () => (await readSaved()).hasToken,
  });
  const check = useServerFn(checkGreenPartnerStatus);
  const synchronize = useServerFn(syncGreenPartnerInstances);
  const probe = useQuery({ queryKey: ['green-partner-check'], queryFn: () => check(), enabled: false });
  const sync = useQuery({ queryKey: ['green-partner-sync'], queryFn: () => synchronize(), enabled: false });
  async function save() {
    setBusy(true);
    try {
      await saveToken({ data: { token: value.trim() } });
      setValue(''); toast.success('מפתח ה-Partner נשמר'); void saved.refetch(); void probe.refetch();
    } catch { toast.error('השמירה נכשלה'); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Label htmlFor="green-partner">מפתח Partner של Green API</Label>
      <p className="text-xs text-muted-foreground">{saved.data ? 'מפתח שמור. חיבורי וואטסאפ אישי ששולמו יושלמו אוטומטית.' : 'לא הוזן עדיין. משתמשים יכולים לשלם, ותקבל/י הודעה על כל תשלום.'}</p>
      <div className="flex gap-2">
        <Input id="green-partner" dir="ltr" type="password" autoComplete="off" value={value} onChange={e => setValue(e.target.value)} placeholder={saved.data ? '••••••••' : ''} />
        <Button disabled={busy || value.trim().length < 8} onClick={() => void save()}>שמירה</Button>
      </div>
      <p className="text-xs text-muted-foreground">כתובת שרת: <span dir="ltr">https://api.green-api.com/partner</span> · המפתח לעולם לא מוצג</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={probe.isFetching} onClick={() => void probe.refetch()}>{probe.isFetching ? 'בודק…' : 'בדיקת חיבור'}</Button>
        <Button variant="outline" size="sm" disabled={sync.isFetching || !saved.data} onClick={() => void sync.refetch()}>{sync.isFetching ? 'מסנכרן…' : 'סנכרון מופעים'}</Button>
        {probe.data && <span className={`text-sm ${probe.data.ok ? 'text-success' : 'text-destructive'}`}>{probe.data.reason}{probe.data.instances != null ? ` · ${probe.data.instances} מופעים` : ''}</span>}
        {probe.isError && <span className="text-sm text-destructive">הבדיקה נכשלה</span>}
        {sync.data && <span className="w-full text-sm text-muted-foreground">{sync.data.total} בחשבון · {sync.data.active} בתוקף · {sync.data.expired} פג תוקף · {sync.data.assigned} משויכים · {sync.data.unassigned} בתוקף ולא משויכים{sync.data.scanner ? ' · מופע הסריקה לא נספר' : ''}{sync.data.synchronized ? ` · ${sync.data.synchronized} טוקנים עודכנו` : ''}{sync.data.cleared ? ` · ${sync.data.cleared} מחוקים נוקו` : ''}</span>}
        {sync.isError && <span className="text-sm text-destructive">סנכרון המופעים נכשל</span>}
      </div>
    </div>
  );
}
