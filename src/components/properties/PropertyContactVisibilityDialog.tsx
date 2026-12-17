import { useEffect, useState } from 'react';
import { ClipboardList, Phone } from 'lucide-react';
import WhatsAppIcon from '@/components/properties/WhatsAppIcon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import type { ContactOptions } from '@/components/public/PropertyContactActions';

// Same order, icons and colors as the buttons at the bottom of the open card.
const rows = [
  { key: 'digital', label: 'השארת פרטים', icon: ClipboardList, tone: 'text-destructive' },
  { key: 'whatsapp', label: 'שיחה בוואטסאפ', icon: WhatsAppIcon, tone: 'text-lead-whatsapp' },
  { key: 'phone', label: 'שיחת טלפון', icon: Phone, tone: 'text-lead-phone' },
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
  // All three buttons are on unless the owner turned one off here; older automatic flags do not count.
  useEffect(() => { if (open) setDraft(options?.manual_visibility ? options : {}); }, [open, options]);
  async function save() {
    setSaving(true);
    const next: ContactOptions = { ...(options ?? {}), phone: draft.phone !== false, whatsapp: draft.whatsapp !== false, digital: draft.digital !== false, manual_visibility: true };
    const { error } = await supabase.from('listings').update({ contact_options: next }).eq('id', listingId).eq('workspace_owner_id', workspaceOwnerId);
    setSaving(false);
    if (error) { toast.error('שמירת כפתורי הפנייה נכשלה'); return; }
    onSaved(next); onOpenChange(false); toast.success('כפתורי הפנייה עודכנו');
  }
  const baseline: ContactOptions = options?.manual_visibility ? options : {};
  const dirty = rows.some(row => (draft[row.key] !== false) !== (baseline[row.key] !== false));
  const checks = <div className="space-y-3">{rows.map(row => <label key={row.key} className="flex cursor-pointer items-center gap-3 text-base"><Checkbox checked={draft[row.key] !== false} onCheckedChange={checked => setDraft(current => ({ ...current, [row.key]: checked === true }))} /><row.icon className={`h-5 w-5 ${row.tone}`} /><span className={row.tone}>{row.label}</span></label>)}</div>;
  if (inline) return open ? <section dir="rtl" className="space-y-3 p-3" onClick={e => e.stopPropagation()}>
    <p className="text-sm text-muted-foreground">כל שלושת הכפתורים מוצגים כברירת מחדל. אפשר להסתיר כפתור ספציפי בנכס הזה בלבד.</p>
    {checks}
    {dirty && <div className="flex items-center justify-between gap-2"><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={saving} onClick={() => void save()}>שמירת הכפתורים</Button><Button variant="outline" disabled={saving} onClick={() => setDraft(baseline)}>ביטול</Button></div>}
  </section> : null;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>כפתורי פנייה בנכס</DialogTitle><DialogDescription>כל שלושת הכפתורים מוצגים כברירת מחדל. אפשר להסתיר כפתור ספציפי בנכס הזה בלבד.</DialogDescription></DialogHeader>
    {checks}
    <DialogFooter className="flex-row justify-between"><Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>ביטול</Button><Button disabled={saving} onClick={() => void save()}>שמירת הכפתורים</Button></DialogFooter>
  </DialogContent></Dialog>;
}
