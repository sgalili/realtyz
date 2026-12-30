import { useState } from 'react';
import { authenticatedBrokerInvoke } from '@/lib/brokerWhatsAppRequest';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { Mail, MailCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { hasNewAdminItems } from '@/lib/adminUserFilters';

async function invoke(body: Record<string, unknown>) {
  const { data, error } = await authenticatedBrokerInvoke('admin-broker-email-invitation', body);
  if (error) {
    const d = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
    throw new Error(typeof d?.error === 'string' ? d.error : 'הפעולה נכשלה');
  }
  return data;
}

export type BrokerEmailState = { email_consent_at: string | null; email_unsubscribed_at: string | null; email_invited_at: string | null };

export function useBrokerEmailStates(enabled: boolean) {
  const gate = useSuperAdminGate();
  return useQuery({ queryKey: ['broker-email-states', gate.uid], enabled: enabled && gate.enabled, queryFn: async () => {
    const { data, error } = await supabase.from('admin_broker_onboarding').select('user_id,email_consent_at,email_unsubscribed_at,email_invited_at');
    if (error) throw error;
    return Object.fromEntries((data ?? []).map(r => [r.user_id, r as BrokerEmailState]));
  } });
}

export function BrokerEmailConsentButton({ broker, state }: { broker: { id: string; full_name?: string | null; email?: string | null }; state?: BrokerEmailState }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: (revoke: boolean) => invoke({ action: 'consent', broker_id: broker.id, note: revoke ? 'revoked' : note, revoke }), onSuccess: (_d, revoke) => { setOpen(false); toast.success(revoke ? 'ההסכמה בוטלה' : 'ההסכמה נשמרה'); invalidateConsent(qc); }, onError: e => toast.error(e.message) });
  if (!state) return null;
  const label = state.email_unsubscribed_at ? 'הוסר מדיוור' : state.email_invited_at ? 'אימייל נשלח' : state.email_consent_at ? 'הסכים לאימייל' : 'רישום הסכמה לאימייל';
  return <>
    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={label} title={label} disabled={!!state.email_unsubscribed_at || !!state.email_invited_at} onClick={() => { setNote(''); setOpen(true); }}>{state.email_consent_at ? <MailCheck className="h-4 w-4" /> : <Mail className="h-4 w-4" />}</Button>
    <Dialog open={open} onOpenChange={v => !m.isPending && setOpen(v)}><DialogContent dir="rtl" className="max-w-md text-right">
      <DialogHeader><DialogTitle>הסכמה לקבלת אימייל · {broker.full_name || 'מתווך'}</DialogTitle><DialogDescription>תיעוד הסכמה הוא רשות ואינו חוסם שליחה ידנית. רישום ההסכמה מאפשר שליחה במנות. {broker.email ? `כתובת: ${broker.email}` : 'אין כתובת אימייל במערכת.'}</DialogDescription></DialogHeader>
      {state.email_consent_at ? <p className="text-sm">ההסכמה נרשמה ב{new Date(state.email_consent_at).toLocaleString('he-IL')}.</p> : <div className="space-y-2"><Label htmlFor={`consent-${broker.id}`}>איך התקבלה ההסכמה?</Label><Input id={`consent-${broker.id}`} value={note} maxLength={300} placeholder="השיב כן בWhatsApp ב10.11" onChange={e => setNote(e.target.value)} /></div>}
      <DialogFooter className="flex-row justify-between gap-2 sm:justify-between"><Button variant="outline" onClick={() => setOpen(false)}>ביטול</Button>{state.email_consent_at ? <Button variant="destructive" disabled={m.isPending} onClick={() => m.mutate(true)}>ביטול ההסכמה</Button> : <Button disabled={m.isPending || !note.trim()} onClick={() => m.mutate(false)}>אישור הסכמה</Button>}</DialogFooter>
    </DialogContent></Dialog>
  </>;
}

function invalidateConsent(qc: ReturnType<typeof useQueryClient>) {
  for (const key of ['broker-email-states', 'broker-email-summary', 'broker-contact-queue']) void qc.invalidateQueries({ queryKey: [key] });
}

/** Optional consent note inline in the email invite dialog (no nested dialog), saved on the onboarding record. */
export function InlineEmailConsent({ brokerId, consentAt, onSaved }: { brokerId: string; consentAt: string | null; onSaved: (at: string) => void }) {
  const [note, setNote] = useState('');
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => invoke({ action: 'consent', broker_id: brokerId, note: note.trim() }), onSuccess: () => { onSaved(new Date().toISOString()); setNote(''); toast.success('ההסכמה נשמרה'); invalidateConsent(qc); }, onError: e => toast.error(e.message) });
  if (consentAt) return <p className="flex items-center gap-1 text-sm text-muted-foreground"><MailCheck className="h-4 w-4 shrink-0" />הסכמה תועדה ב{new Date(consentAt).toLocaleString('he-IL')}</p>;
  return <div className="space-y-1">
    <Label htmlFor={`inline-consent-${brokerId}`} className="text-sm">תיעוד הסכמה (רשות)</Label>
    <div className="flex gap-2"><Input id={`inline-consent-${brokerId}`} className="h-10 min-w-0 flex-1" value={note} maxLength={300} placeholder="השיב כן בWhatsApp" onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && note.trim() && !m.isPending) { e.preventDefault(); m.mutate(); } }} />
    <Button type="button" variant="outline" className="h-10 shrink-0" disabled={m.isPending || !note.trim()} onClick={() => m.mutate()}>אישור הסכמה</Button></div>
  </div>;
}

export function BrokerEmailBatchCard() {
  const qc = useQueryClient();
  const gate = useSuperAdminGate();
  const summary = useQuery({ queryKey: ['broker-email-summary', gate.uid], enabled: gate.enabled, refetchInterval: 30000, queryFn: () => invoke({ action: 'summary' }) as Promise<{ eligible: number; batch_max: number }> });
  const send = useMutation({ mutationFn: () => invoke({ action: 'send_batch' }) as Promise<{ sent: number; failed: number; remaining: number }>, onSuccess: d => {
    toast[d.failed ? 'warning' : 'success'](`נשלחו ${d.sent} אימיילים${d.failed ? `, ${d.failed} נכשלו` : ''}. נותרו ${d.remaining}.`);
    for (const key of ['broker-email-summary', 'broker-email-states', 'broker-contact-queue', 'broker-contact-history', 'broker-sent-brokers', 'rita-live-sessions']) void qc.invalidateQueries({ queryKey: [key] });
  }, onError: e => toast.error(e.message) });
  const n = summary.data?.eligible ?? 0;
  if (summary.isError) return <p role="alert" className="text-destructive">לא ניתן לבדוק הזמנות באימייל</p>;
  if (!hasNewAdminItems(n)) return null;
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-right">
    <div><p className="font-medium">הזמנות באימייל למתווכים שהסכימו</p><p className="text-sm text-muted-foreground">{summary.isLoading ? 'בודק…' : summary.isError ? 'לא ניתן לבדוק כרגע' : `${n} מתווכים ממתינים · נשלח עד ${summary.data?.batch_max ?? 25} בכל מנה`}</p></div>
    <Button disabled={!n || send.isPending} onClick={() => send.mutate()}><Mail className="h-4 w-4" />{send.isPending ? 'שולח…' : `שליחת מנה (${Math.min(n, summary.data?.batch_max ?? 25)})`}</Button>
  </div>;
}
