import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { addManualPendingOffice } from '@/lib/manualPendingOffice.functions';

export function ManualPendingOffice() {
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState('');
  const [draft, setDraft] = useState({ office: '', name: '', city: '', license: '' });
  const qc = useQueryClient();
  const add = useServerFn(addManualPendingOffice);
  const save = useMutation({ mutationFn: () => add({ data: { ...draft, requestId } }), onSuccess: async () => {
    await Promise.all(['broker-contact-queue', 'broker-gender-remaining', 'admin-profiles', 'workspaces'].map(key => qc.invalidateQueries({ queryKey: [key] })));
    setOpen(false); setDraft({ office: '', name: '', city: '', license: '' });
    toast.success('המשרד נוסף לממתינים');
  }, onError: (error: Error) => toast.error(error.message) });
  return <>
    <Button size="icon" variant="ghost" className="h-8 w-7 shrink-0" aria-label="הוספת משרד לממתינים" title="הוספת משרד לממתינים" onClick={() => { setRequestId(crypto.randomUUID()); setOpen(true); }}><Plus className="h-4 w-4" /></Button>
    <Dialog open={open} onOpenChange={value => { if (!save.isPending) setOpen(value); }}>
      <DialogContent dir="rtl" className="max-h-[85dvh] max-w-md overflow-y-auto text-right">
        <DialogHeader><DialogTitle>הוספת משרד לממתינים</DialogTitle><DialogDescription>המשרד יישמר ללא אימות וללא שליחת הודעות.</DialogDescription></DialogHeader>
        <form onSubmit={event => { event.preventDefault(); save.mutate(); }} className="space-y-4">
          {([['office', 'שם משרד התיווך', true], ['name', 'שם איש הקשר', false], ['city', 'עיר', false], ['license', 'מספר רישיון תיווך', false]] as const).map(([key, label, required]) => <label key={key} className="block space-y-1 text-base"><span>{label}</span><Input aria-label={label} required={required} maxLength={key === 'license' ? 10 : 120} minLength={required ? 2 : undefined} dir={key === 'license' ? 'ltr' : 'rtl'} value={draft[key]} onChange={event => setDraft(previous => ({ ...previous, [key]: key === 'license' ? event.target.value.replace(/\D/g, '') : event.target.value }))} /></label>)}
          <DialogFooter className="flex-row justify-between sm:justify-between"><Button type="button" variant="outline" disabled={save.isPending} onClick={() => setOpen(false)}>ביטול</Button><Button type="submit" disabled={save.isPending || draft.office.trim().length < 2}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}הוספה</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}