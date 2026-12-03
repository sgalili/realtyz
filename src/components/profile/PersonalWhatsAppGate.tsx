import { useState } from 'react';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PersonalWhatsAppSubscriptionCard, usePersonalWhatsAppSetup } from './PersonalWhatsAppSubscriptionCard';

/**
 * Entry point for sending from the user's personal WhatsApp (contacts, Excel
 * lists, Rita). Opens the same paid-first setup until the number is connected.
 */
export function PersonalWhatsAppGate({ source, compact = false }: { source: string; compact?: boolean }) {
  const setup = usePersonalWhatsAppSetup();
  const [open, setOpen] = useState(false);
  const connected = setup.data?.stage === 'connected';
  return (
    <>
      <Button type="button" variant={compact ? 'ghost' : 'outline'} size={compact ? 'icon' : 'sm'} className={compact ? 'h-8 w-8 text-muted-foreground' : 'min-h-9 gap-1.5'} onClick={() => setOpen(true)} aria-label={`וואטסאפ אישי · ${source}`} title={connected ? 'וואטסאפ אישי מחובר' : 'שליחה מהוואטסאפ האישי'}>
        {connected ? <CheckCircle2 className="h-4 w-4 text-[hsl(142_70%_40%)]" /> : <MessageCircle className="h-4 w-4" />}
        {!compact && (connected ? 'וואטסאפ אישי מחובר' : 'שליחה מהוואטסאפ האישי')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-h-[85dvh] max-w-md overflow-y-auto text-right">
          <DialogHeader className="text-right"><DialogTitle>וואטסאפ אישי</DialogTitle><DialogDescription className="text-right">{source}: הודעות רגילות ייצאו מהמספר שלך. הודעות רשמיות וקודי אימות נשארים במספר הרשמי.</DialogDescription></DialogHeader>
          <PersonalWhatsAppSubscriptionCard />
        </DialogContent>
      </Dialog>
    </>
  );
}
