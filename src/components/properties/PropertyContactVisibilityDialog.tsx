import { useEffect, useState } from 'react';
import { ClipboardList, Phone } from 'lucide-react';
import WhatsAppIcon from '@/components/properties/WhatsAppIcon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import type { ContactOptions } from '@/components/public/PropertyContactActions';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { AutomationAvatar } from '@/components/AutomationAvatar';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { automationKey, propertyAutomation, PROPERTY_CONTACT_KEYS, type PropertyAutomation, type PropertyContactKey } from '@/lib/propertyAutomation';

const TO_CUBE = { off: 'alert', semi: 'semi', autopilot: 'auto' } as const;
const FROM_CUBE = { alert: 'off', semi: 'semi', auto: 'autopilot' } as const;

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
  // Rita per contact button: mode, the WhatsApp it answers from, and in whose name.
  const [auto, setAuto] = useState<Record<PropertyContactKey, PropertyAutomation>>(() => Object.fromEntries(PROPERTY_CONTACT_KEYS.map(k => [k, propertyAutomation(options, k)])) as Record<PropertyContactKey, PropertyAutomation>);
  const [editing, setEditing] = useState<PropertyContactKey | null>(null);
  useEffect(() => { if (open) setAuto(Object.fromEntries(PROPERTY_CONTACT_KEYS.map(k => [k, propertyAutomation(options, k)])) as Record<PropertyContactKey, PropertyAutomation>); }, [open, options]);
  // All three buttons are on unless the owner turned one off here; older automatic flags do not count.
  useEffect(() => { if (open) setDraft(options?.manual_visibility ? options : {}); }, [open, options]);
  async function save() {
    setSaving(true);
    const next: ContactOptions = { ...(options ?? {}), phone: draft.phone !== false, whatsapp: draft.whatsapp !== false, digital: draft.digital !== false, manual_visibility: true, automation: auto };
    const { error } = await supabase.from('listings').update({ contact_options: next }).eq('id', listingId).eq('workspace_owner_id', workspaceOwnerId);
    setSaving(false);
    if (error) { toast.error('שמירת כפתורי הפנייה נכשלה'); return; }
    onSaved(next); setEditing(null); if (!inline) onOpenChange(false); toast.success('כפתורי הפנייה עודכנו');
  }
  const baseline: ContactOptions = options?.manual_visibility ? options : {};
  const visibilityChanges = rows.filter(row => (draft[row.key] !== false) !== (baseline[row.key] !== false)).length;
  const autoChanges = PROPERTY_CONTACT_KEYS.filter(k => automationKey(auto[k]) !== automationKey(propertyAutomation(options, k))).length;
  const dirty = visibilityChanges + autoChanges > 0;
  const face = (a: PropertyAutomation) => a.mode === 'off' ? <RitaAutomationIcon mode="off" size={30} /> : <AutomationAvatar mode={a.mode} who={a.identity} size={30} />;
  const checks = <div className="space-y-3">{rows.map(row => <div key={row.key} className="space-y-2">
    <div className="flex items-center gap-3">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-base"><Checkbox checked={draft[row.key] !== false} onCheckedChange={checked => setDraft(current => ({ ...current, [row.key]: checked === true }))} /><row.icon className={`h-5 w-5 ${row.tone}`} /><span className={row.tone}>{row.label}</span></label>
      {inline && <button type="button" aria-expanded={editing === row.key} aria-label={`מענה אוטומטי: ${row.label}`} title="מענה אוטומטי" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-muted" onClick={() => setEditing(current => current === row.key ? null : row.key)}>{face(auto[row.key])}</button>}
    </div>
    {inline && editing === row.key && <div className="rounded-xl border border-border bg-muted/20 p-2"><ActivityModeCubes compact label={`אוטומציה עבור ${row.label}`} value={{ mode: TO_CUBE[auto[row.key].mode], identity: auto[row.key].identity }} onChange={next => setAuto(current => ({ ...current, [row.key]: { ...current[row.key], mode: FROM_CUBE[next.mode], identity: next.identity ?? current[row.key].identity } }))} account={auto[row.key].account} onAccountChange={account => setAuto(current => ({ ...current, [row.key]: { ...current[row.key], account } }))} /></div>}
  </div>)}</div>;
  if (inline) return open ? <section dir="rtl" className="space-y-3 p-3" onClick={e => e.stopPropagation()}>
    <p className="text-sm text-muted-foreground">כל שלושת הכפתורים מוצגים כברירת מחדל. ליד כל כפתור אפשר לבחור מי עונה לפונה (הוואטסאפ האישי שלך או של ריטה), באיזה אופן ובשם מי.</p>
    {checks}
    {dirty && <div className="flex items-center justify-between gap-2"><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={saving} onClick={() => void save()}>שמירת השינויים ({visibilityChanges + autoChanges})</Button><Button variant="outline" disabled={saving} onClick={() => { setDraft(baseline); setAuto(Object.fromEntries(PROPERTY_CONTACT_KEYS.map(k => [k, propertyAutomation(options, k)])) as Record<PropertyContactKey, PropertyAutomation>); setEditing(null); }}>ביטול</Button></div>}
  </section> : null;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>כפתורי פנייה בנכס</DialogTitle><DialogDescription>כל שלושת הכפתורים מוצגים כברירת מחדל. אפשר להסתיר כפתור ספציפי בנכס הזה בלבד.</DialogDescription></DialogHeader>
    {checks}
    <DialogFooter className="flex-row justify-between"><Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>ביטול</Button><Button disabled={saving} onClick={() => void save()}>שמירת הכפתורים</Button></DialogFooter>
  </DialogContent></Dialog>;
}
