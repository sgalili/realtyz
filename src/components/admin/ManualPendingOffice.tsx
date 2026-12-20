import { cleanYad2Paste } from '@/lib/yad2ImportLinks';
import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { addManualPendingOffice } from '@/lib/manualPendingOffice.functions';
import { manualPendingOfficeSchema } from '@/lib/manualPendingOfficeSchema';
import type { ContactBroker } from './BrokerContactQueueCard';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { INITIAL_BROKER_IMPORT_CAP, startTargetBrokerImport } from '@/lib/brokerTargetImport';
import { brokerInvitationPhone } from '../../../supabase/functions/_shared/brokerInvitationTemplate';

const emptyDraft = { office: '', name: '', city: '', license: '', phone: '', whatsapp: '', email: '', gender: 'male' as 'male' | 'female' };

export function ManualPendingOffice() {
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState('');
  const [draft, setDraft] = useState(emptyDraft);
  const [sourceUrl, setSourceUrl] = useState('');
  const [sendRequestId, setSendRequestId] = useState('');
  const invitationPhone = brokerInvitationPhone(draft.whatsapp, draft.phone);
  const qc = useQueryClient();
  const add = useServerFn(addManualPendingOffice);
  const save = useMutation({
    // The invitation is sent inside the same mutation, so it survives this toolbar remounting while queries refresh.
    mutationFn: async (invite: boolean) => {
      const result = await add({ data: { ...draft, requestId } });
      if (!invite) return { ...result, invite: null };
      try {
        const sent = await brokerWhatsAppRequest('admin-broker-invitation', { action: 'send', broker_id: result.userId, request_id: sendRequestId, consent: true, demo: false, attachment_id: null, use_discovered_whatsapp: true }) as { success?: boolean; status?: string; reason?: string } | null;
        return { ...result, invite: sent?.status === 'skipped' ? `ההזמנה לא נשלחה: ${sent.reason ?? 'המתווך אינו ממתין להזמנה'}` : 'ok' };
      } catch (error) { return { ...result, invite: `המשרד נשמר, אך שליחת ההזמנה נכשלה: ${error instanceof Error ? error.message : 'שגיאה'}` }; }
    }, onSuccess: result => {
    const saved = manualPendingOfficeSchema.parse({ ...draft, requestId });
    const broker: ContactBroker = { user_id: result.userId, full_name: saved.name || saved.office, office_name: saved.office, city: saved.city || null, license_number: saved.license || null, phone: saved.phone || null, whatsapp_phone: saved.whatsapp || null, email: saved.email || null, gender: saved.gender, license_verified: false, drafts: 0, contact_status: 'pending_contact', first_login_at: null, email_consent_at: null, email_invited_at: null, created_at: new Date().toISOString() };
    qc.setQueriesData<{ brokers: ContactBroker[] }>({ queryKey: ['broker-contact-queue'] }, previous => previous ? { ...previous, brokers: previous.brokers.some(row => row.user_id === broker.user_id) ? previous.brokers : [broker, ...previous.brokers] } : previous);
    setOpen(false); setDraft(emptyDraft); const url = sourceUrl; setSourceUrl('');
    toast.success('המשרד נוסף לממתינים');
    if (result.licenseSkipped) toast.info('מספר הרישיון כבר שמור בחשבון אחר, ולכן המשרד נשמר ללא רישיון');
    if (result.invite === 'ok') toast.success('ההזמנה נשלחה בWhatsApp הרשמי ותופיע בלשונית נשלחו'); else if (result.invite) toast.error(result.invite);
    void qc.invalidateQueries({ queryKey: ['broker-contact-history'] });
    // Card creation never fails on import: lookup by license/page runs after the account is saved.
    void startTargetBrokerImport(result.userId, INITIAL_BROKER_IMPORT_CAP, url).then(outcome => {
      if (outcome.kind === 'started') toast.success(outcome.message); else toast.info(outcome.message);
      void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); void qc.invalidateQueries({ queryKey: ['admin-broker-import-jobs'] });
    });
    void Promise.all(['broker-contact-queue', 'broker-gender-remaining', 'admin-profiles', 'workspaces'].map(key => qc.invalidateQueries({ queryKey: [key] })));
  }, onError: (error: Error) => toast.error(error.message) });
  return <>
    <Button size="icon" variant="ghost" className="h-8 w-7 shrink-0" aria-label="הוספת משרד לממתינים" title="הוספת משרד לממתינים" onClick={() => { setRequestId(crypto.randomUUID()); setSendRequestId(crypto.randomUUID()); setOpen(true); }}><Plus className="h-4 w-4" /></Button>
    <Dialog open={open} onOpenChange={value => { if (!save.isPending) setOpen(value); }}>
      <DialogContent dir="rtl" className="max-h-[85dvh] max-w-md overflow-y-auto text-right">
        <DialogHeader><DialogTitle>הוספת משרד לממתינים</DialogTitle><DialogDescription>המשרד יישמר ללא אימות וללא שליחת הודעות, ונכסיו ייובאו כטיוטות.</DialogDescription></DialogHeader>
        <form onSubmit={event => { event.preventDefault(); const invite = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-invite') === '1'; const result = manualPendingOfficeSchema.safeParse({ ...draft, requestId }); if (!result.success) { toast.error(result.error.issues[0]?.message ?? 'בדקו את הפרטים'); return; } save.mutate(invite); }} className="space-y-4">
          {save.error && <p role="alert" className="break-words text-sm text-destructive">{save.error.message}</p>}
          {([['office', 'שם משרד התיווך', true], ['name', 'שם איש הקשר', false], ['city', 'עיר', false], ['license', 'מספר רישיון תיווך', false]] as const).map(([key, label, required]) => <label key={key} className="block space-y-1 text-base"><span>{label}</span><Input aria-label={label} required={required} maxLength={key === 'license' ? 10 : 120} minLength={required ? 2 : undefined} dir={key === 'license' ? 'ltr' : 'rtl'} value={draft[key]} onChange={event => setDraft(previous => ({ ...previous, [key]: key === 'license' ? event.target.value.replace(/\D/g, '') : event.target.value }))} /></label>)}
          {([['phone', 'מספר טלפון', 'tel'], ['whatsapp', 'מספר וואטסאפ', 'tel'], ['email', 'כתובת אימייל', 'email']] as const).map(([key, label, type]) => <label key={key} className="block space-y-1 text-base"><span>{label}</span><Input aria-label={label} dir="ltr" type={type} maxLength={type === 'tel' ? 30 : 254} value={draft[key]} onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} /></label>)}
          <label className="block space-y-1 text-base"><span>קישור לעמוד המשרד ביד2 (לא חובה)</span><Input aria-label="קישור לעמוד המשרד ביד2" dir="ltr" type="url" maxLength={500} placeholder="https://www.yad2.co.il/realestate/agency/..." value={sourceUrl} onChange={event => setSourceUrl(cleanYad2Paste(event.target.value))} /><span className="block text-sm text-muted-foreground">אחרי השמירה יובאו עד {INITIAL_BROKER_IMPORT_CAP} נכסים לפי הרישיון או הקישור.</span></label>
          <fieldset className="space-y-2"><legend className="text-base">זכר / נקבה</legend><div role="radiogroup" aria-label="זכר / נקבה" className="flex gap-2">{([['male', 'זכר'], ['female', 'נקבה']] as const).map(([gender, label]) => <Button key={gender} type="button" role="radio" aria-checked={draft.gender === gender} variant={draft.gender === gender ? 'default' : 'outline'} onClick={() => setDraft(previous => ({ ...previous, gender }))}>{label}</Button>)}</div></fieldset>
          <DialogFooter className="flex-row justify-between sm:justify-between"><Button type="button" variant="outline" disabled={save.isPending} onClick={() => setOpen(false)}>ביטול</Button><div className="flex gap-2"><Button type="submit" data-invite="1" variant="secondary" disabled={save.isPending || draft.office.trim().length < 2 || !invitationPhone} title={invitationPhone ? 'שמירה ושליחת הזמנה בWhatsApp' : 'יש להזין מספר וואטסאפ או נייד תקין כדי לשלוח הזמנה'}>שלח הזמנה</Button><Button type="submit" disabled={save.isPending || draft.office.trim().length < 2}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}הוספה</Button></div></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}