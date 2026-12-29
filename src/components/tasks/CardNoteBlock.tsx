import { useState } from 'react';
import { Ban, StickyNote } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { FieldEditActions } from '@/components/ui/field-edit-actions';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateLiveData } from '@/lib/liveSync';

type Target = { leadId?: string | null; userId?: string | null; name?: string | null };

/** Two small icons for any task or client card: a written note, and a block so Rita never contacts this person again. */
export function CardNoteBlock({ leadId, userId, name, className = '', showNote = true }: Target & { className?: string; showNote?: boolean }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [reason, setReason] = useState('');
  const qc = useQueryClient();
  if (!leadId && !userId) return null;
  const who = name?.trim() || 'הלקוח';
  const args = { _lead: leadId ?? null, _user: leadId ? null : userId ?? null };

  const save = async () => {
    const text = note.trim();
    if (!text || busy) return;
    setBusy(true);
    const { error } = await (supabase.rpc as any)('add_card_note', { ...args, _note: text });
    setBusy(false);
    if (error) { toast.error('שמירת ההערה נכשלה'); return; }
    setNote(''); setOpen(false); toast.success('ההערה נשמרה בכרטיס');
    invalidateLiveData(qc);
  };

  const block = async () => {
    setBusy(true);
    const { error } = await (supabase.rpc as any)('block_card_contact', { ...args, _reason: reason.trim() || null });
    setBusy(false);
    if (error) { toast.error('החסימה נכשלה'); return; }
    setBlocking(false); setReason('');
    toast.success(`${who} נחסם. ריטה לא תפנה אליו יותר`);
    invalidateLiveData(qc);
  };

  return (
    <span className={`relative inline-flex items-center ${className}`} onClick={e => e.stopPropagation()}>
      {showNote && <button type="button" aria-label="הוספת הערה" title="הערה" onClick={() => setOpen(v => !v)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted">
        <StickyNote className="h-[18px] w-[18px]" style={{ color: '#d97706' }} />
      </button>}
      <button type="button" aria-label="חסימה מפניות" title="חסימה" onClick={() => setBlocking(true)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted">
        <Ban className="h-[18px] w-[18px]" style={{ color: '#dc2626' }} />
      </button>
      {open && (
        <span className="absolute end-0 top-9 z-40 block w-72 rounded-xl border bg-background p-2 shadow-lg" dir="rtl">
          <FieldEditActions dirty={!!note.trim()} onSave={() => void save()} onCancel={() => { setNote(''); setOpen(false); }}>
            <textarea autoFocus value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={1000} placeholder={`הערה על ${who}`}
              className="w-full resize-none rounded-lg border bg-background px-2 py-1.5 text-[15px] outline-none focus:ring-1 focus:ring-primary" />
          </FieldEditActions>
        </span>
      )}
      <AlertDialog open={blocking} onOpenChange={setBlocking}>
        <AlertDialogContent dir="rtl" className="max-w-sm text-right">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>לחסום את {who}?</AlertDialogTitle>
            <AlertDialogDescription>ריטה והמערכת לא ישלחו לו הודעות ולא יתקשרו אליו יותר.</AlertDialogDescription>
          </AlertDialogHeader>
          <input value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="סיבה (לא חובה)" className="h-10 w-full rounded-lg border bg-background px-3 text-[15px]" />
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <button type="button" disabled={busy} onClick={() => void block()} className="h-10 rounded-lg px-4 font-medium text-white disabled:opacity-60" style={{ backgroundColor: '#16a34a' }}>חסימה</button>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </span>
  );
}
