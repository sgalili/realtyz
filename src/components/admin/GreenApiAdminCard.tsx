import { useState, useEffect } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { getGreenAdminStatus, saveGreenAdminConfig, testGreenAvatar } from '@/lib/greenAdmin.functions';

const stateLabel = (s: string | null | undefined) => ({ authorized: 'מחובר ומאושר', notAuthorized: 'לא מאושר (נדרש חיבור מחדש)', blocked: 'חסום', sleepMode: 'במצב שינה', starting: 'מתחיל', yellowCard: 'אזהרת חסימה', network_error: 'שגיאת רשת' } as Record<string, string>)[s ?? ''] ?? (s || 'לא ידוע');

/** Super Admin only: the platform Green API account used for WhatsApp profile photos. */
export function GreenApiAdminCard() {
  const qc = useQueryClient();
  const load = useServerFn(getGreenAdminStatus);
  const save = useServerFn(saveGreenAdminConfig);
  const test = useServerFn(testGreenAvatar);
  const status = useQuery({ queryKey: ['green-admin-status'], queryFn: () => load() });
  const [instanceId, setInstanceId] = useState('');
  const [token, setToken] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => { if (status.data) { setInstanceId(status.data.instanceId); setApiUrl(status.data.apiUrl); } }, [status.data]);
  const saving = useMutation({ mutationFn: () => save({ data: { instanceId: instanceId.trim(), apiUrl: apiUrl.trim(), ...(token.trim() ? { token: token.trim() } : {}) } }), onSuccess: () => { setToken(''); void qc.invalidateQueries({ queryKey: ['green-admin-status'] }); } });
  const testing = useMutation({ mutationFn: () => test({ data: { phone } }) });
  const st = status.data?.state;
  const ok = st?.state === 'authorized';
  return <Card dir="rtl">
    <CardHeader><CardTitle className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-primary" />Green API · תמונות פרופיל WhatsApp</CardTitle>
      <CardDescription>חשבון Green API של הפלטפורמה. משמש לקריאת תמונות פרופיל בלבד, ללא שליחת הודעות. הטוקן לעולם לא מוצג.</CardDescription></CardHeader>
    <CardContent className="space-y-3">
      {status.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />בודק חיבור…</p>
        : status.isError ? <p className="text-sm text-destructive">{status.error instanceof Error ? status.error.message : 'טעינה נכשלה'}</p>
        : <p className={`rounded-md border p-2 text-sm ${ok ? 'border-success/40 bg-success/10' : 'border-destructive/30 bg-destructive/5 text-destructive'}`}>סטטוס: {st ? `${stateLabel(st.state)} (HTTP ${st.http})` : 'חסרים מזהה מופע או טוקן'}{st ? ` · נבדק ${new Date(st.checkedAt).toLocaleTimeString('he-IL')}` : ''}</p>}
      <label className="block space-y-1 text-sm"><span>מזהה מופע (idInstance)</span><Input value={instanceId} onChange={e => setInstanceId(e.target.value)} inputMode="numeric" dir="ltr" /></label>
      <label className="block space-y-1 text-sm"><span>טוקן (apiTokenInstance) {status.data?.hasToken ? '· שמור, השאירו ריק כדי לא לשנות' : ''}</span><Input type="password" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" dir="ltr" placeholder={status.data?.hasToken ? '••••••••' : ''} /></label>
      <label className="block space-y-1 text-sm"><span>כתובת שרת API (apiUrl)</span><Input value={apiUrl} onChange={e => setApiUrl(e.target.value)} dir="ltr" placeholder="https://api.green-api.com" /></label>
      {status.data?.mediaUrl && <p className="text-xs text-muted-foreground">כתובת מדיה (mediaUrl): <span dir="ltr">{status.data.mediaUrl}</span></p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => saving.mutate()} disabled={saving.isPending || !/^\d{6,20}$/.test(instanceId.trim())}>{saving.isPending && <Loader2 className="h-4 w-4 animate-spin" />}שמירה ובדיקת חיבור</Button>
        <Button variant="outline" onClick={() => void status.refetch()} disabled={status.isFetching}>בדיקת חיבור</Button>
      </div>
      {saving.isError && <p className="text-sm text-destructive">{saving.error instanceof Error ? saving.error.message : 'השמירה נכשלה'}</p>}
      <div className="space-y-2 border-t border-border pt-3">
        <p className="text-sm font-medium">בדיקת תמונת פרופיל למספר</p>
        <div className="flex gap-2"><Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="05X-XXXXXXX" dir="ltr" inputMode="tel" /><Button variant="outline" onClick={() => testing.mutate()} disabled={testing.isPending || phone.trim().length < 6}>{testing.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'בדיקה'}</Button></div>
        {testing.data && <div className="flex items-center gap-2 text-sm">{testing.data.url && <img src={testing.data.url} alt="" className="h-10 w-10 rounded-full object-cover" />}<span className={testing.data.url ? 'text-success' : 'text-muted-foreground'}>{testing.data.reason}</span></div>}
        {testing.isError && <p className="text-sm text-destructive">{testing.error instanceof Error ? testing.error.message : 'הבדיקה נכשלה'}</p>}
      </div>
    </CardContent>
  </Card>;
}
