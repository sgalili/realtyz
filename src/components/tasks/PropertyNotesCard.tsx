/**
 * Aggregated property notes for the Today's Tasks page.
 * Shows every note attached to a property in FULL, with edit and delete.
 */
import { ScheduleMonthGrid, type ScheduleView } from '@/components/dashboard/ScheduleViews';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from '@/lib/router-compat';
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Pencil, StickyNote, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
  deletePropertyNote,
  markUserNoteDone,
  propertyNoteKindLabel,
  updatePropertyNote,
  usePropertyNotes,
  type PropertyNote,
} from '@/hooks/usePropertyNotes';

export function PropertyNotesCard({ view = 'list', month = new Date(), onMonthChange, openDay = null, onOpenDay = () => {} }: {
  view?: ScheduleView; month?: Date; onMonthChange?: (month: Date) => void;
  openDay?: string | null; onOpenDay?: (day: string) => void;
} = {}) {
  const access = usePropertyPageAccess();
  const navigate = useNavigate();
  const { data: notes = [], isLoading } = usePropertyNotes();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<PropertyNote | null>(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setText(editing?.content ?? '');
  }, [editing]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['property-notes'] });

  const remove = async (note: PropertyNote) => {
    try {
      await deletePropertyNote(note);
      toast.success('ההערה נמחקה');
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? 'מחיקת ההערה נכשלה');
    }
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await updatePropertyNote(editing, text);
      toast.success('ההערה עודכנה');
      refresh();
      setEditing(null);
    } catch (e: any) {
      toast.error(e?.message ?? 'עדכון ההערה נכשל');
    } finally {
      setSaving(false);
    }
  };

  const [openId, setOpenId] = useState<string | null>(null);
  // A link from a user card (?focus=<note id>): that note opens and scrolls into view.
  const [searchParams] = useSearchParams();
  const focus = searchParams.get('focus');
  useEffect(() => {
    if (!focus || !notes.some(n => n.id === focus)) return;
    setOpenId(focus);
    const t = window.setTimeout(() => document.getElementById(`note-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
    return () => window.clearTimeout(t);
  }, [focus, notes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const markDone = async (note: PropertyNote) => {
    try { await markUserNoteDone(note); toast.success('ההערה סומנה כבוצעה'); refresh(); void qc.invalidateQueries({ queryKey: ['super-admin-user-notes'] }); }
    catch (e: any) { toast.error(e?.message ?? 'הסימון נכשל'); }
  };
  const openProperty = (n: PropertyNote) => {
    // A user note returns to that user's open card on the users page, to act on it.
    if (n.kind === 'user' && n.userId) { navigate(`/super-admin?section=users&open=${encodeURIComponent(n.userId)}`); return; }
    if (access.properties) navigate(`/properties/${n.listingId}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY } });
  };

  /* The same compact card as the calls page: photo and title (a tap opens or closes the text), three lines when closed, then the date with edit and delete. */
  const renderNote = (n: PropertyNote) => {
    const isOpen = openId === n.id;
    return (
      <li key={n.id} id={`note-${n.id}`} className={`w-full scroll-mt-24 rounded-lg border-2 bg-card p-3 ${focus === n.id ? 'border-primary' : 'border-border'}`}>
        <div className="flex items-start gap-2.5">
          {n.kind === 'user' ? (
            <button type="button" onClick={() => openProperty(n)} aria-label={`פתיחת הכרטיס של ${n.listingLabel ?? 'המשתמש'}`} className="shrink-0">
              {n.listingThumb ? <img src={n.listingThumb} alt="" loading="lazy" className="h-12 w-12 rounded-full border object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-base font-bold text-muted-foreground">{(n.listingLabel ?? 'מ').trim().charAt(0)}</span>}
            </button>
          ) : n.listingThumb ? (
            <button type="button" onClick={() => openProperty(n)} disabled={!access.properties} aria-label={`פתיחת הנכס ${n.listingLabel ?? ''}`} className="shrink-0 disabled:cursor-default">
              <img src={n.listingThumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} className="h-12 w-12 rounded-md border object-cover" />
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <button type="button" onClick={() => setOpenId(isOpen ? null : n.id)} aria-expanded={isOpen} className="block w-full text-right text-[17px] font-bold leading-snug text-foreground hover:text-primary">{n.listingLabel ?? (n.kind === 'user' ? 'משתמש' : 'נכס')}</button>
            <span className="mt-0.5 block text-[15px] font-medium text-foreground/80">{propertyNoteKindLabel(n.kind)}</span>
          </div>
        </div>
        <p className={`mt-1.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground/85 ${isOpen ? '' : 'line-clamp-3'}`}>{n.content}</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span dir="rtl" className="text-[15px] text-muted-foreground">
            {n.createdAt ? new Date(n.createdAt).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'ללא תאריך'}
          </span>
          <div className="flex items-center gap-1">
            {n.kind === 'user' && <Button size="icon" variant="ghost" aria-label="סימון כבוצעה" title="בוצעה" className="h-8 w-8 text-success hover:bg-success/10 hover:text-success" onClick={() => void markDone(n)}>
              <Check className="h-4 w-4" />
            </Button>}
            <Button size="icon" variant="ghost" aria-label="עריכה" title="עריכה" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => setEditing(n)}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" aria-label="מחיקה" title="מחיקה" className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => remove(n)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </li>
    );
  };

  return (
    <div dir="rtl">
      <div className="mb-4 flex items-center gap-2">
        <StickyNote className="h-5 w-5 text-amber-600" />
        <h2 className="text-lg font-semibold">הערות</h2>
        {notes.length > 0 && <Badge variant="secondary" className="text-[13px]">{notes.length}</Badge>}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : notes.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">אין הערות.</p>
      ) : (
        view === 'calendar' ? <div className="space-y-3">
          <ScheduleMonthGrid items={notes.map(n => ({ id: n.id, at: n.createdAt, label: n.listingLabel ?? 'נכס', note: n }))}
            monthCursor={month} onMonthChange={onMonthChange} openDay={openDay} onOpenDay={onOpenDay}
            renderItem={item => <ul key={item.id} className="space-y-2">{renderNote(item.note)}</ul>} />
          {notes.some(n => !n.createdAt) && <section aria-label="הערות ללא תאריך">
            <h3 className="text-sm font-semibold">הערות ללא תאריך</h3>
            <ul className="space-y-2">{notes.filter(n => !n.createdAt).map(renderNote)}</ul>
          </section>}
        </div> : <ul className="space-y-2">{notes.map(renderNote)}</ul>

      )}

      <Dialog open={!!editing} onOpenChange={(v) => { if (!v) setEditing(null); }}>
        <DialogContent dir="rtl" className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>עריכת הערה על נכס</DialogTitle>
          </DialogHeader>
          <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>ביטול</Button>
            <Button onClick={save} disabled={saving}>שמירה</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
