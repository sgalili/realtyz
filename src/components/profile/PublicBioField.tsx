import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Check, Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { publicProfileBio } from '@/lib/publicProfileBio';

export function PublicBioField({ ownerId }: { ownerId: string | null }) {
  const qc = useQueryClient();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const visibleBio = publicProfileBio(draft);
  const bio = useQuery({ queryKey: ['profile-bio', ownerId], enabled: !!ownerId, queryFn: async () => {
    if (!ownerId) return null;
    const { data, error } = await supabase.from('profiles').select('id,public_bio').eq('id', ownerId).single();
    if (error) throw error;
    return data.public_bio;
  } });
  const save = async () => {
    if (!ownerId || saving) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.from('profiles').update({ public_bio: draft.trim() || null }).eq('id', ownerId).select('id,public_bio').single();
      if (error) throw error;
      if (!data || data.id !== ownerId) throw new Error('הביו לא נשמר');
      if (!alive.current) return;
      qc.setQueryData(['profile-bio', ownerId], data.public_bio);
      void qc.invalidateQueries({ queryKey: ['community-profile-page'] });
      setEditing(false);
      toast.success('הביו נשמר');
    } catch { if (alive.current) toast.error('שמירת הביו נכשלה'); }
    finally { if (alive.current) setSaving(false); }
  };
  const dirty = editing && draft.trim() !== (bio.data ?? '').trim();
  const startEdit = () => { setDraft(bio.data ?? ''); setEditing(true); };
  // Label and controls sit inside the box. While editing: X leaves, a green V appears once the text changed (FieldEditActions rule).
  return <div className="space-y-1" dir="rtl">
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor="public-bio" className="text-base font-semibold">ביו</label>
        {editing ? <span className="flex items-center gap-1">
          {dirty && <button type="button" aria-label="שמירת השינוי" title="שמירה" disabled={saving} onClick={() => void save()} className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#16a34a] text-white hover:bg-[#15803d]">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" strokeWidth={2.5} />}</button>}
          <button type="button" aria-label="יציאה מעריכה" title="ביטול" disabled={saving} onClick={() => setEditing(false)} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
        </span> : <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="עריכת ביו" disabled={bio.isLoading || bio.isError} onClick={startEdit}><Pencil className="h-4 w-4" /></Button>}
      </div>
      {editing
        ? <Textarea id="public-bio" autoFocus value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setEditing(false); }} maxLength={5000} className="min-h-28 border-0 p-0 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
        : <button type="button" id="public-bio" onClick={startEdit} disabled={bio.isLoading || bio.isError} className="block w-full whitespace-pre-line break-words text-right text-base text-muted-foreground">{bio.data || 'הוסיפו ביו קצר: מי אתם, מה האזור שלכם ומה החוזקות שלכם'}</button>}
    </div>
    {editing && <output className="text-sm text-muted-foreground" aria-label="אורך ביו">{draft.trim().length} / {visibleBio ? '50+' : '50'}</output>}
    {bio.isError && <p role="alert" className="text-destructive">טעינת הביו נכשלה</p>}
  </div>;
}