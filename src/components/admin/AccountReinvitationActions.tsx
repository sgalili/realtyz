import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Mail, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { OfficialBrokerInvitationDialog } from './OfficialBrokerInvitationDialog';
import { reinviteAccountByEmail } from '@/lib/adminEmailReinvitation.functions';

export function AccountReinvitationActions({ account, compact = false }: { account: { id: string; full_name?: string | null; email?: string | null }; compact?: boolean }) {
  const gate = useSuperAdminGate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(crypto.randomUUID());
  const inFlight = useRef(false);
  const send = useServerFn(reinviteAccountByEmail);
  const qc = useQueryClient();
  if (!gate.enabled || gate.uid === account.id) return null;
  const submit = async () => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      const result = await send({ data: { brokerId: account.id, requestId: request.current, confirmed: true } });
      if (!result.accepted || !result.messageId) throw new Error('לא התקבל אישור שליחה.');
      setOpen(false); toast.success('שירות האימייל קיבל את ההזמנה. מסירה לנמען טרם אומתה.');
      for (const key of ['broker-onboarding', 'broker-email-states', 'broker-contact-history', 'broker-contact-queue']) void qc.invalidateQueries({ queryKey: [key] });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'האיפוס או השליחה נכשלו.'); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return <div className="flex flex-wrap items-center gap-2" dir="rtl">
    <OfficialBrokerInvitationDialog key={account.id} broker={account} restartOnOpen {...(!compact ? { triggerLabel: 'הזמנה מחדש ב־WhatsApp' } : {})} />
    <Button variant="outline" size={compact ? 'icon' : 'default'} aria-label="הזמנה מחדש באימייל" title="הזמנה מחדש באימייל" onClick={() => { request.current = crypto.randomUUID(); setError(''); setOpen(true); }}><Mail className="h-4 w-4" />{!compact && 'הזמנה מחדש באימייל'}</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}><DialogContent dir="rtl" className="max-w-lg text-right">
      <DialogHeader><DialogTitle>הזמנה מחדש ל־{account.full_name || 'החשבון'}</DialogTitle><DialogDescription>החשבון, הנכסים, הפרטים המאומתים והיסטוריית השיחות יישמרו. הפנייה מפנה לוואטסאפ לקבלת הסכמה חדשה לפני ההקלטה וקישור הכניסה.</DialogDescription></DialogHeader>
      <p dir="ltr" className="break-all text-base">{account.email || 'אין כתובת אימייל שמורה'}</p>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex justify-between gap-2"><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>ביטול</Button><Button disabled={busy || !account.email} onClick={() => void submit()}><RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />{busy ? 'מאפס ושולח…' : 'איפוס ושליחה באימייל'}</Button></div>
    </DialogContent></Dialog>
  </div>;
}