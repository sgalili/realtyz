import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bot } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { supabase } from '@/integrations/supabase/client';
import { leadModePatch, type RitaMode } from '@/lib/ritaMode';

/** One entry in the chat menu for Rita in this chat: the shared cubes and the name choice. */
export function RitaChatModeButton({ leadId, mode }: { leadId: string; mode: RitaMode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  async function change(next: RitaMode) {
    setBusy(true);
    try {
      const { error } = await supabase.from('leads').update(leadModePatch(next) as never).eq('id', leadId);
      if (error) throw error;
      await client.invalidateQueries({ queryKey: ['inbox-leads'] });
    } catch { toast.error('שמירת אופן הפעילות נכשלה'); }
    finally { setBusy(false); }
  }
  return <>
    <Button variant="ghost" onClick={() => setOpen(true)}><Bot className="h-5 w-5" />אופן הפעילות של ריטה בשיחה</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader><DialogTitle>אופן הפעילות בשיחה הזו</DialogTitle><DialogDescription>התראה בלבד, חצי אוטומט עם אישור שלך, או אוטומטי. בחצי אוטומט ובאוטומטי בוחרים אם התשובות בשמך או בשם ריטה.</DialogDescription></DialogHeader>
        <RitaModeSelector label="אופן הפעילות בשיחה" value={mode} disabled={busy} identityScopes={[`lead:${leadId}`]} onChange={mode => void change(mode)} />
      </DialogContent>
    </Dialog>
  </>;
}
