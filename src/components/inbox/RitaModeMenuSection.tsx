import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { leadModePatch, RITA_MODE_LABEL, type RitaMode } from '@/lib/ritaMode';
import { Bot } from 'lucide-react';

const TONE: Record<RitaMode, string> = { autopilot: 'text-green-600', semi: 'text-orange-500', off: 'text-muted-foreground' };

/** Rita's answering mode for one chat, chosen inside the menu itself (no popup). */
export function RitaModeMenuSection({ leadId, mode }: { leadId: string; mode: RitaMode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<RitaMode | null>(null);
  const client = useQueryClient();
  const current = shown ?? mode;
  async function change(next: RitaMode) {
    setBusy(true);
    try {
      const { error } = await supabase.from('leads').update(leadModePatch(next) as never).eq('id', leadId);
      if (error) throw error;
      setShown(next);
      toast.success(`המענה בשיחה: ${next === 'off' ? 'התראה בלבד' : `מענה ${RITA_MODE_LABEL[next]}`}`);
      await client.invalidateQueries({ queryKey: ['inbox-leads'] });
    } catch { toast.error('שמירת אופן המענה נכשלה'); }
    finally { setBusy(false); }
  }
  return (
    <div data-keep-open className="rounded-md">
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="flex h-10 w-full items-center gap-2 rounded-md px-3 text-start hover:bg-accent">
        {current === 'off' ? <Bot className="h-[18px] w-[18px] shrink-0 text-muted-foreground" /> : <RitaAutomationIcon mode={current} scopes={[`lead:${leadId}`]} />}
        <span className="min-w-0 flex-1 truncate">מענה של ריטה: <span className={`font-semibold ${TONE[current]}`}>{current === 'off' ? 'התראה בלבד' : RITA_MODE_LABEL[current]}</span></span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-1 pb-2 pt-1"><RitaModeSelector label="אופן המענה בשיחה" value={current} disabled={busy} identityScopes={[`lead:${leadId}`]} onChange={next => change(next)} /></div>}
    </div>
  );
}
