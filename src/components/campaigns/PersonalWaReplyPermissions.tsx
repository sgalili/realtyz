import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ShieldCheck, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { defaultPersonalWaReplySettings, personalWaReplySchema, type PersonalWaReplySettings } from '@/lib/personalWaReplyPolicy';
import { readPersonalWaReplyPermissions, savePersonalWaReplyPermissions } from '@/lib/personalWaReplyPermissions.functions';
import { toast } from 'sonner';

export function PersonalWaReplyPermissions({ workspace, instance, user }: { workspace: string; instance: string; user: string }) {
  const [open, setOpen] = useState(false);
  if (workspace !== user) return null;
  return <><Button type="button" variant="ghost" size="sm" className="gap-2 text-foreground" onClick={() => setOpen(true)}><ShieldCheck className="h-4 w-4" />הרשאות וכללי מענה</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>הרשאות וכללי מענה</DialogTitle><DialogDescription>להודעות אישיות בחשבון המחובר בלבד</DialogDescription></DialogHeader>
      {open && <PermissionsForm key={`${user}:${workspace}:${instance}`} workspace={workspace} instance={instance} onClose={() => setOpen(false)} />}
    </DialogContent></Dialog></>;
}

function PermissionsForm({ workspace, instance, onClose }: { workspace: string; instance: string; onClose: () => void }) {
  const read = useServerFn(readPersonalWaReplyPermissions);
  const query = useQuery({ queryKey: ['personal-wa-reply-permissions', workspace, instance], queryFn: () => read({ data: { workspace, instance } }), staleTime: 0 });
  if (query.isPending) return <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />טוען הרשאות…</p>;
  if (query.isError) return <div role="alert" className="space-y-3"><p>{query.error.message}</p><Button variant="outline" onClick={() => void query.refetch()}>נסו שוב</Button></div>;
  return <PermissionsEditor workspace={workspace} instance={instance} initial={query.data ?? defaultPersonalWaReplySettings} onClose={onClose} />;
}

function PermissionsEditor({ workspace, instance, initial, onClose }: { workspace: string; instance: string; initial: PersonalWaReplySettings; onClose: () => void }) {
  const [settings, setSettings] = useState(initial);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = useServerFn(savePersonalWaReplyPermissions);
  const client = useQueryClient();
  const update = (patch: Partial<PersonalWaReplySettings>) => { setSettings(value => ({ ...value, ...patch })); setConfirmed(false); };
  async function submit() {
    setBusy(true);
    try {
      const saved = await save({ data: { workspace, instance, settings, confirmed } });
      client.setQueryData(['personal-wa-reply-permissions', workspace, instance], saved);
      toast.success('הרשאות המענה נשמרו'); onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'שמירת ההרשאות נכשלה'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5 text-base">
    <fieldset disabled={busy} className="space-y-3"><legend className="mb-2 font-semibold">ימי פעילות</legend><div className="flex flex-wrap gap-x-5 gap-y-3">{['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'].map((day, index) => <label key={day} className="flex items-center gap-2"><Checkbox checked={settings.days.includes(index)} onCheckedChange={checked => update({ days: checked ? [...settings.days, index] : settings.days.filter(value => value !== index) })} />{day}</label>)}</div></fieldset>
    <div className="grid grid-cols-2 gap-4"><label className="space-y-2"><span>משעה</span><Input type="time" aria-label="שעת התחלה" dir="ltr" value={settings.start} disabled={busy} onChange={event => update({ start: event.target.value })} /></label><label className="space-y-2"><span>עד שעה</span><Input type="time" aria-label="שעת סיום" dir="ltr" value={settings.end} disabled={busy} onChange={event => update({ end: event.target.value })} /></label></div>
    <p className="text-sm text-muted-foreground">לפי שעון ישראל</p>
    <div className="space-y-2"><label className="font-semibold">זהות המענה</label><Select dir="rtl" disabled={busy} value={settings.identity} onValueChange={value => update({ identity: value === 'self' ? 'self' : 'rita' })}><SelectTrigger aria-label="זהות המענה"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="self">בשמי</SelectItem><SelectItem value="rita">בשם ריטה</SelectItem></SelectContent></Select></div>
    <div className="space-y-2"><label className="font-semibold">אופן הפעולה</label><Select dir="rtl" disabled={busy} value={settings.mode} onValueChange={value => { if (value === 'notify' || value === 'copilot' || value === 'autopilot') update({ mode: value }); }}><SelectTrigger aria-label="אופן הפעולה"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="notify">הצפת הודעות רלוונטיות בלבד</SelectItem><SelectItem value="copilot">חצי אוטומט עם תשובה לאישור</SelectItem><SelectItem value="autopilot">מענה אוטומטי מלא</SelectItem></SelectContent></Select></div>
    <p className="text-sm text-muted-foreground">ההרשאות חלות על שיחות שאושרו עד סיומן בלבד. בחצי אוטומט כל תשובה דורשת אישור. שליחת הודעות בהפצה אינה משתנה.</p>
    {settings.mode !== 'notify' && <label className="flex items-start gap-3"><Checkbox disabled={busy} checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} /><span>אני מאשר את המענה במסגרת הימים, השעות וההסכמות שנקבעו לכל שיחה</span></label>}
    {!personalWaReplySchema.safeParse(settings).success && <p role="alert" className="text-destructive">יש לבחור יום פעילות ושעת סיום מאוחרת משעת ההתחלה</p>}
    <DialogFooter className="flex-row justify-between sm:justify-between"><Button type="button" variant="success" className="gap-2" disabled={busy || !personalWaReplySchema.safeParse(settings).success || (settings.mode !== 'notify' && !confirmed)} onClick={() => void submit()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירה</Button><Button type="button" variant="ghost" disabled={busy} onClick={onClose}>ביטול</Button></DialogFooter>
  </div>;
}