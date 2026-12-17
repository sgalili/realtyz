import { useState } from 'react';
import { Bot } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { supabase } from '@/integrations/supabase/client';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { RitaKickoffDialog } from '@/components/inbox/RitaKickoffDialog';
import { ritaIdentityFor } from '@/lib/ritaIdentity';
import { leadModePatch, resolveRitaMode, workspaceRitaMode, type RitaMode } from '@/lib/ritaMode';

/**
 * Who handles this client, next to the card's actions: a grey robot for notify only, otherwise the broker's
 * photo ("בשמי") or Rita's photo ("בשם ריטה") with an orange (semi) or green (auto) robot. A tap opens the mode window.
 */
export function LeadRitaModeBadge({ leadId, leadName, leadMode, leadAutopilot, className }: { leadId: string; leadName?: string | null; leadMode?: string | null; leadAutopilot?: boolean | null; className?: string }) {
  const { settings } = usePlatformSettings();
  const mode = resolveRitaMode(leadMode, leadAutopilot, workspaceRitaMode(settings));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<RitaMode | null>(null);
  // Moving from notify only to semi or full auto starts with Rita's look at the client and an opening message to approve.
  const [kickoff, setKickoff] = useState<Exclude<RitaMode, 'off'> | null>(null);
  const shown = current ?? mode;
  const client = useQueryClient();
  async function change(next: RitaMode) {
    setBusy(true);
    try {
      const { error } = await supabase.from('leads').update(leadModePatch(next) as never).eq('id', leadId);
      if (error) throw error;
      if (shown === 'off' && next !== 'off') { setOpen(false); setKickoff(next); }
      setCurrent(next);
      await client.invalidateQueries();
    } catch { toast.error('שמירת אופן הפעילות נכשלה'); }
    finally { setBusy(false); }
  }
  return <>
    {/* Inline, no background or frame. Notify only: a grey robot. Semi or full auto: the chosen face (mine or Rita's) with a robot on its corner, orange for semi and green for auto. */}
    <button type="button" onClick={(event) => { event.stopPropagation(); setOpen(true); }} aria-label="אופן הפעילות של ריטה מול הלקוח" title="מי מטפל בלקוח"
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-muted ${className ?? ''}`}>
      {shown === 'off'
        ? <Bot className="h-6 w-6 text-muted-foreground" strokeWidth={1.8} aria-hidden />
        : <RitaAutomationIcon mode={shown} scopes={[`lead:${leadId}`]} showPlus />}
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="max-w-md" onClick={(event) => event.stopPropagation()}>
        <DialogHeader><DialogTitle>אופן הפעילות מול הלקוח</DialogTitle><DialogDescription>התראה בלבד, חצי אוטומט עם אישור שלך, או אוטומטי. בחצי אוטומט ובאוטומטי בוחרים אם התשובות בשמך או בשם ריטה.</DialogDescription></DialogHeader>
        <RitaModeSelector label="אופן הפעילות מול הלקוח" value={shown} disabled={busy} identityScopes={[`lead:${leadId}`]} onChange={next => void change(next)} />
      </DialogContent>
    </Dialog>
    {kickoff && <RitaKickoffDialog leadId={leadId} leadName={leadName} mode={kickoff} identity={ritaIdentityFor(settings.extra as Record<string, unknown> | undefined, [`lead:${leadId}`])} open={!!kickoff} onOpenChange={o => { if (!o) setKickoff(null); }} />}
  </>;
}
