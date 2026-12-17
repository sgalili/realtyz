import { useEffect, useState } from 'react';
import { ClipboardList, MessageCircle, Phone, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import type { ContactOptions } from '@/components/public/PropertyContactActions';

const rows = [
  { key: 'phone', label: 'שיחת טלפון', icon: Phone },
  { key: 'whatsapp', label: 'שיחה בוואטסאפ', icon: MessageCircle },
  { key: 'digital', label: 'השארת פרטים', icon: ClipboardList },
] as const;

export function PropertyContactVisibilityDialog({ listingId, workspaceOwnerId, options, open, onOpenChange, onSaved, inline = false }: {
  /** Shown inside the open card, below its header, instead of a window. */
  inline?: boolean;
  listingId: string;
  workspaceOwnerId: string;
  options: ContactOptions | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (options: ContactOptions) => void;
}) {
  const [draft, setDraft] = useState<ContactOptions>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setDraft(options ?? {}); }, [open, options]);
  async function save() {
    setSaving(true);
    const next: ContactOptions = { ...(options ?? {}), phone: draft.phone !== false, whatsapp: draft.whatsapp !== false, digital: draft.digital !== false, manual_visibility: true };
    const { error } = await supabase.from('listings').update({ contact_options: next }).eq('id', listingId).eq('workspace_owner_id', workspaceOwnerId);
    setSaving(false);
    if (error) { toast.error('שמירת כפתורי הפנייה נכשלה'); return; }
    onSaved(next); onOpenChange(false); toast.success('כפתורי הפנייה עודכנו');
  }
  const checks = <div className="space-y-3">{rows.map(row => <label key={row.key} className="flex cursor-pointer items-center gap-3 text-base"><Checkbox checked={draft[row.key] !== false} onCheckedChange={checked => setDraft(current => ({ ...current, [row.key]: checked === true }))} /><row.icon className="h-5 w-5 text-primary" /><span>{row.label}</span></label>)}</div>;
  if (inline) return open ? <section dir="rtl" className="space-y-3 rounded-lg border bg-card p-3" onClick={e => e.stopPropagation()}>
    <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><h3 className="text-lg font-bold leading-snug">כפתורי פנייה בנכס</h3><p className="text-sm text-muted-foreground">כל שלושת הכפתורים מוצגים כברירת מחדל. אפשר להסתיר כפתור ספציפי בנכס הזה בלבד.</p></div><Button type="button" variant="ghost" size="icon" className="-my-1 h-8 w-8 shrink-0" aria-label="סגירת כפתורי הפנייה" onClick={() => onOpenChange(false)}><X className="h-5 w-5" /></Button></div>
    {checks}
    <div className="flex justify-end"><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={saving} onClick={() => void save()}>שמירת הכפתורים</Button></div>
  </section> : null;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>כפתורי פנייה בנכס</DialogTitle><DialogDescription>כל שלושת הכפתורים מוצגים כברירת מחדל. אפשר להסתיר כפתור ספציפי בנכס הזה בלבד.</DialogDescription></DialogHeader>
    {checks}
    <DialogFooter className="flex-row justify-between"><Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>ביטול</Button><Button disabled={saving} onClick={() => void save()}>שמירת הכפתורים</Button></DialogFooter>
  </DialogContent></Dialog>;
}
