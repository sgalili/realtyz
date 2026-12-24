import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useServerFn } from '@tanstack/react-start';
import { checkGreenPartnerStatus, getGreenPartnerTokenStatus, saveGreenPartnerToken, syncGreenPartnerInstances, listIdleGreenInstances, deleteIdleGreenInstance } from '@/lib/greenAdmin.functions';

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
      <p className="text-xs text-muted-foreground">{saved.data ? 'מפתח שמור. חיבורי הוואטסאפ האישי ששולמו יושלמו אוטומטית.' : 'לא הוזן עדיין. משתמשים יכולים לשלם, ותקבל/י הודעה על כל תשלום.'}</p>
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
      {saved.data && <IdleInstances />}
    </div>
  );
}

const IDLE_REASON = { unassigned: 'לא משויך לאף משתמש', not_connected: 'לא מחובר', expired: 'פג תוקף' } as const;

/** Warns about provider instances nobody uses, so they can be deleted before they are billed again. */
function IdleInstances() {
  const list = useServerFn(listIdleGreenInstances);
  const remove = useServerFn(deleteIdleGreenInstance);
  const idle = useQuery({ queryKey: ['green-partner-idle'], queryFn: () => list() });
  const [deleting, setDeleting] = useState<string | null>(null);
  async function del(id: string) {
    if (!window.confirm(`למחוק לצמיתות את המופע ${id} ב-Green API? לא ניתן לבטל.`)) return;
    setDeleting(id);
    try { await remove({ data: { id } }); toast.success('המופע נמחק'); await idle.refetch(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'המחיקה נכשלה'); }
    finally { setDeleting(null); }
  }
  if (idle.isLoading) return <p className="text-sm text-muted-foreground">בודק מופעים לא בשימוש…</p>;
  if (idle.isError) return <p className="text-sm text-destructive">בדיקת המופעים נכשלה</p>;
  const items = idle.data?.items ?? [];
  if (!items.length) return <p className="text-sm text-success">אין מופעים מיותרים בחשבון</p>;
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
      <p className="text-sm font-semibold text-destructive">{items.length} מופעים לא בשימוש עלולים לגרום לחיוב מיותר</p>
      <ul className="space-y-1">
        {items.map(item => <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <span className="min-w-0 truncate"><span dir="ltr">{item.id}</span> · {IDLE_REASON[item.reason]}{item.phone ? <> · <span dir="ltr">0{item.phone.slice(3)}</span></> : null}</span>
          <Button size="sm" variant="destructive" className="shrink-0" disabled={deleting !== null} onClick={() => void del(item.id)}>{deleting === item.id ? 'מוחק…' : 'מחיקה'}</Button>
        </li>)}
      </ul>
    </div>
  );
}
