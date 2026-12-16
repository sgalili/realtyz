import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { supabase } from '@/integrations/supabase/client';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { leadModePatch, resolveRitaMode, workspaceRitaMode, type RitaMode } from '@/lib/ritaMode';

/**
 * Who handles this client, on the corner of their photo: a grey robot with a plus when nobody does,
 * the broker's photo for "בשמי" and Rita's photo for "בשם ריטה". A tap opens the shared mode window.
 */
export function LeadRitaModeBadge({ leadId, leadMode, leadAutopilot }: { leadId: string; leadMode?: string | null; leadAutopilot?: boolean | null }) {
  const { settings } = usePlatformSettings();
  const mode = resolveRitaMode(leadMode, leadAutopilot, workspaceRitaMode(settings));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<RitaMode | null>(null);
  const shown = current ?? mode;
  const client = useQueryClient();
  async function change(next: RitaMode) {
    setBusy(true);
    try {
      const { error } = await supabase.from('leads').update(leadModePatch(next) as never).eq('id', leadId);
      if (error) throw error;
      setCurrent(next);
      await client.invalidateQueries();
    } catch { toast.error('שמירת אופן הפעילות נכשלה'); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" onClick={(event) => { event.stopPropagation(); setOpen(true); }} aria-label="אופן הפעילות של ריטה מול הלקוח" title="מי מטפל בלקוח"
      className="absolute -right-1.5 -top-1.5 z-10 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border">
      <RitaAutomationIcon mode={shown} scopes={[`lead:${leadId}`]} iconClassName="!h-4 !w-4 rounded-full" plusClassName="!h-2.5 !w-2.5 -right-1 -top-1 bg-background" showPlus={shown === 'off'} />
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="max-w-md" onClick={(event) => event.stopPropagation()}>
        <DialogHeader><DialogTitle>אופן הפעילות מול הלקוח</DialogTitle><DialogDescription>התראה בלבד, חצי אוטומט עם אישור שלך, או אוטומטי. בחצי אוטומט ובאוטומטי בוחרים אם התשובות בשמך או בשם ריטה.</DialogDescription></DialogHeader>
        <RitaModeSelector label="אופן הפעילות מול הלקוח" value={shown} disabled={busy} identityScopes={[`lead:${leadId}`]} onChange={next => void change(next)} />
      </DialogContent>
    </Dialog>
  </>;
}
