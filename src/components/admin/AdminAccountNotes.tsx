import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, NotebookPen, Check, RotateCcw, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { useServerFn } from '@tanstack/react-start';
import { saveAdminAccountNote } from '@/lib/adminAccountNotes.functions';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { accountNotesKey, useAdminAccountNotes, type AccountNote } from '@/hooks/useAdminAccountNotes';
import { notePreview } from '@/lib/accountNoteState';

/** Super Admin internal note per account; RLS limits rows to super_admin. */
export function AdminAccountNotes({ userId, name }: { userId: string; name: string }) {
  const qc = useQueryClient();
  const saveNote = useServerFn(saveAdminAccountNote);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const notes = useAdminAccountNotes();
  const note = notes.data?.get(userId);
  useEffect(() => { if (open) setText(note?.note ?? ''); }, [open, note?.note]);
  const save = useMutation({
    mutationFn: async () => {
      return saveNote({ data: { action: 'save', userId, note: text.trim() } });
    },
    onSuccess: saved => { qc.setQueriesData<Map<string, AccountNote>>({ queryKey: accountNotesKey }, previous => new Map(previous).set(saved.user_id, saved)); toast.success('ההערה נשמרה'); setOpen(false); },
    onError: (e: Error) => toast.error(e.message),
  });
  const has = !!note?.note.trim();
  return <>
    <Button size="icon" variant="ghost" className={`h-8 w-8 shrink-0 ${has ? 'text-primary' : 'text-muted-foreground'}`} aria-label={`הערות פנימיות על ${name || 'החשבון'}`} title={has ? note?.note ?? '' : 'הוספת הערה פנימית'} disabled={notes.isLoading || notes.isError} onClick={() => setOpen(true)}><NotebookPen className="h-4 w-4" /></Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="w-[calc(100%-2rem)] max-w-md text-right">
        <DialogHeader><DialogTitle>הערות פנימיות · {name || 'ללא שם'}</DialogTitle></DialogHeader>
        <DialogDescription>גלוי רק לסופר אדמין.</DialogDescription>
        <Textarea rows={6} value={text} onChange={e => setText(e.target.value)} placeholder="כתבו כאן הערה" />
        <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
          <Button variant="outline" onClick={() => setOpen(false)}>ביטול</Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}שמירה</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

export function AdminAccountNotePreview({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const saveNote = useServerFn(saveAdminAccountNote);
  const notes = useAdminAccountNotes();
  const note = notes.data?.get(userId);
  const [expanded, setExpanded] = useState(false);
  const toggle = useMutation({ mutationFn: async () => {
    if (!note) return;
    return saveNote({ data: { action: 'complete', userId, completed: !note.completed } });
  }, onSuccess: saved => { if (saved) qc.setQueriesData<Map<string, AccountNote>>({ queryKey: accountNotesKey }, previous => new Map(previous).set(saved.user_id, saved)); }, onError: (error: Error) => toast.error(error.message) });
  if (!note?.note.trim()) return null;
  const { first, rest } = notePreview(note.note);
  return <div className="w-full min-w-0 space-y-1" data-account-note={userId}>
    <div className="flex w-full min-w-0 items-center gap-1">
      <Button type="button" variant="ghost" className={`h-7 min-w-0 flex-1 justify-start gap-1 whitespace-nowrap px-0 text-right text-sm text-destructive hover:text-destructive disabled:opacity-100 ${note.completed ? 'line-through' : ''}`} aria-expanded={expanded} aria-label={`הערה: ${first}`} title={first} disabled={!rest} onClick={() => setExpanded(value => !value)}><span className="min-w-0 flex-1 truncate text-right">{first}</span>{rest && <ChevronDown className={`h-3 w-3 shrink-0 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} />}</Button>
      <Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label={note.completed ? 'סימון כלא בוצע' : 'סימון כבוצע'} title={note.completed ? 'בוצע · סימון כלא בוצע' : 'לא בוצע · סימון כבוצע'} aria-pressed={note.completed} disabled={toggle.isPending} onClick={() => toggle.mutate()}>{toggle.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : note.completed ? <RotateCcw className="h-4 w-4" /> : <Check className="h-4 w-4" />}</Button>
    </div>
    {expanded && rest && <p className="whitespace-pre-wrap break-words text-sm text-destructive [overflow-wrap:anywhere]">{rest}</p>}
  </div>;
}
