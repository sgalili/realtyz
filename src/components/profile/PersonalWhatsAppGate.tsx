import { useState } from 'react';
import { usePersonalWaTrialDays } from '@/hooks/usePersonalWaTrialDays';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PersonalWhatsAppSubscriptionCard, usePersonalWhatsAppSetup } from './PersonalWhatsAppSubscriptionCard';

export function PersonalWhatsAppConnectionDialog({ source, open, onOpenChange, onConnected }: {
  source: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnected?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[85dvh] max-w-md overflow-y-auto text-right">
        <DialogHeader className="text-right">
          <DialogTitle>הוואטסאפ שלי</DialogTitle>
          <DialogDescription className="text-right">{source}: הודעות רגילות ייצאו מהמספר שלך. הודעות רשמיות וקודי אימות נשארים במספר הרשמי.</DialogDescription>
        </DialogHeader>
        <PersonalWhatsAppSubscriptionCard onConnected={() => { onConnected?.(); onOpenChange(false); }} />
      </DialogContent>
    </Dialog>
  );
}

/** Every personal sending entry opens the same account-bound setup and pairing flow. */
export function PersonalWhatsAppGate({ source, compact = false }: { source: string; compact?: boolean }) {
  const trialDays = usePersonalWaTrialDays().data ?? 7;
  const setup = usePersonalWhatsAppSetup();
  const [open, setOpen] = useState(false);
  const connected = setup.data?.stage === 'connected';
  // Not connected: a free trial while it is still available, otherwise the paid plan.
  const offer = setup.data?.stage === 'trial_offer' ? `התחל ${trialDays} ימי ניסיון חינם בוואטסאפ האישי` : setup.data?.stage === 'link' ? 'חיבור הוואטסאפ האישי' : 'הוואטסאפ שלי ב 59 ₪ לחודש';
  return (
    <>
      <Button type="button" variant={compact ? 'ghost' : 'outline'} size={compact ? 'icon' : 'sm'} className={compact ? 'h-8 w-8 text-muted-foreground' : 'min-h-9 gap-1.5'} onClick={() => setOpen(true)} aria-label={`הוואטסאפ שלי · ${source}`} title={connected ? 'הוואטסאפ האישי מחובר' : offer}>
        {connected ? <CheckCircle2 className="h-4 w-4 text-success" /> : <MessageCircle className="h-4 w-4" />}
        {!compact && (connected ? 'הוואטסאפ האישי מחובר' : offer)}
      </Button>
      <PersonalWhatsAppConnectionDialog source={source} open={open} onOpenChange={setOpen} />
    </>
  );
}
