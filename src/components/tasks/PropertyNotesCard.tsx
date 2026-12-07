/**
 * Aggregated property notes for the Today's Tasks page.
 * Shows every note attached to a property in FULL, with edit and delete.
 */
import { ScheduleMonthGrid, type ScheduleView } from '@/components/dashboard/ScheduleViews';
import { useEffect, useState } from 'react';
import { Link } from '@/lib/router-compat';
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Building2, ChevronLeft, Pencil, StickyNote, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
  deletePropertyNote,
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

  const renderNote = (n: PropertyNote) => (
            <li key={n.id} className="w-full rounded-lg border border-border bg-card p-3">
              <div className="flex items-start gap-3">
                {n.listingThumb ? (
                  <img
                    src={n.listingThumb}
                    alt={n.listingLabel ?? 'נכס'}
                    loading="lazy"
                    className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-border"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                  </span>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  {access.properties ? <Link
                    to={`/properties/${n.listingId}`}
                    className="inline-flex items-center gap-1 text-base font-semibold hover:underline"
                  >
                    {n.listingLabel ?? 'נכס'}
                    <ChevronLeft className="h-4 w-4" />
                  </Link> : <span className="text-base font-semibold">{n.listingLabel ?? 'נכס'}</span>}
                  <p className="w-full whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">
                    <span className="font-bold">{propertyNoteKindLabel(n.kind)}: </span>
                    {n.content}
                  </p>
                  {n.createdAt && (
                    <p className="text-[13px] text-muted-foreground">
                      {new Date(n.createdAt).toLocaleString('he-IL', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="עריכה"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                    onClick={() => setEditing(n)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="מחיקה"
                    className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => remove(n)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </li>
  );

  return (
    <div dir="rtl">
      <div className="mb-4 flex items-center gap-2">
        <StickyNote className="h-5 w-5 text-amber-600" />
        <h2 className="text-lg font-semibold">הערות על נכסים</h2>
        {notes.length > 0 && <Badge variant="secondary" className="text-[13px]">{notes.length}</Badge>}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : notes.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">אין הערות על נכסים.</p>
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
