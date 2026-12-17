import { useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RitaThread } from '@/hooks/useRitaThreads';

const when = (iso: string) => {
  const d = new Date(iso); const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days < 1 && d.getDate() === new Date().getDate()) return d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  if (days < 7) return d.toLocaleDateString('he-IL', { weekday: 'short' });
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
};

/** Inline list of Rita conversations (no popup): open, rename and delete, icons only. */
export function RitaThreadsPanel({ threads, activeId, onOpen, onRename, onDelete }: {
  threads: RitaThread[];
  activeId: string | null;
  onOpen: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  if (!threads.length) return <p className="px-4 py-3 text-xs text-muted-foreground">עוד אין שיחות קודמות</p>;
  return <ul role="list" aria-label="שיחות עם ריטה" className="max-h-[50dvh] overflow-y-auto border-b bg-background py-1">
    {threads.map(t => {
      const title = t.title || 'שיחה חדשה';
      if (editing?.id === t.id) {
        const dirty = editing.title.trim() !== (t.title ?? '');
        const save = () => { if (dirty) onRename(t.id, editing.title); setEditing(null); };
        return <li key={t.id} className="flex items-center gap-1 px-3 py-1.5">
          <input autoFocus dir="rtl" aria-label="שם השיחה" className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-primary" value={editing.title} maxLength={60}
            onChange={e => setEditing({ id: t.id, title: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(null); }} />
          <button type="button" aria-label="ביטול" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => setEditing(null)}><X className="h-4 w-4" /></button>
          {dirty && <button type="button" aria-label="שמירה" className="flex h-8 w-8 items-center justify-center rounded-full bg-green-600 text-white hover:bg-green-700" onClick={save}><Check className="h-4 w-4" /></button>}
        </li>;
      }
      if (deleting === t.id) return <li key={t.id} className="flex items-center gap-1 bg-destructive/5 px-3 py-1.5">
        <Trash2 className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
        <button type="button" aria-label="ביטול המחיקה" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => setDeleting(null)}><X className="h-4 w-4" /></button>
        <button type="button" aria-label={`אישור מחיקת השיחה ${title}`} className="flex h-8 w-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { setDeleting(null); onDelete(t.id); }}><Check className="h-4 w-4" /></button>
      </li>;
      return <li key={t.id} className={cn('group flex items-center gap-1 px-3 py-0.5', t.id === activeId && 'bg-muted')}>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-start" aria-current={t.id === activeId ? 'true' : undefined} onClick={() => onOpen(t.id)}>
          <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground">{when(t.last_message_at)}</span>
        </button>
        <button type="button" aria-label={`שינוי שם השיחה ${title}`} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-background" onClick={() => setEditing({ id: t.id, title: t.title ?? '' })}><Pencil className="h-3.5 w-3.5" /></button>
        <button type="button" aria-label={`מחיקת השיחה ${title}`} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-destructive" onClick={() => setDeleting(t.id)}><Trash2 className="h-3.5 w-3.5" /></button>
      </li>;
    })}
  </ul>;
}
