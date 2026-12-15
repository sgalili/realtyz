import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BellRing, Check, Eye, Link2, Loader2, MessageCircle, Send, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useDemoGuard } from '@/hooks/useDemoGuard';
import { BrandIcon } from '@/components/BrandIcon';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import type { BuyerProperty } from '@/lib/buyerMatching';

type LinkKind = 'office' | 'original';

/** Before anything leaves: who gets it, through which channel, the exact message, what the link opens and what happens next. Nothing is sent or imported until "שליחה בוואטסאפ". */
export function SendPropertyToClient({ leadId, property, ensureListing, onClose, onOpenChat }: {
  leadId: string;
  property: BuyerProperty;
  ensureListing: (property: BuyerProperty) => Promise<string>;
  onClose: () => void;
  onOpenChat: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const blockDemoAction = useDemoGuard();
  const leadQuery = useQuery({
    queryKey: ['send-property-lead', leadId],
    queryFn: async () => (await supabase.from('leads').select('full_name, phone_number').eq('id', leadId).maybeSingle()).data as { full_name?: string | null; phone_number?: string | null } | null,
  });
  const lead = leadQuery.data;
  const fullName = lead?.full_name || 'הלקוח';
  const firstName = fullName.split(/\s+/)[0] || fullName;
  const canOffice = property.source === 'crm' || property.source === 'yad2';
  const [linkKind, setLinkKind] = useState<LinkKind>(canOffice ? 'office' : 'original');
  const facts = [property.city, property.neighborhood, property.rooms ? `${property.rooms} חדרים` : '', property.sqm ? `${property.sqm} מ״ר` : '', property.price ? `₪${property.price.toLocaleString('he-IL')}` : ''].filter(Boolean).join(' · ');
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!lead) return;
    setMessage(current => current || `היי ${firstName}, מצאתי נכס שיכול להתאים לך:\n${property.title || property.address || 'נכס'}\n${facts}\nמה דעתך?`);
  }, [lead, firstName, property.title, property.address, facts]);
  const [followUp, setFollowUp] = useState(true);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const linkPlaceholder = linkKind === 'office' ? 'קישור לדף הנכס' : 'קישור למודעה המקורית';

  const send = async () => {
    if (blockDemoAction('send-property')) return;
    if (!lead?.phone_number) { toast.error('ללקוח אין מספר וואטסאפ'); return; }
    setSending(true);
    try {
      let link = property.url ?? '';
      if (linkKind === 'office') {
        // Only now, on the broker's explicit send, a Yad2 property becomes an office property with its own page.
        const id = await ensureListing(property);
        const { data: row } = await supabase.from('listings').select('slug').eq('id', id).maybeSingle();
        link = `${window.location.origin}/p/${(row as { slug?: string } | null)?.slug || id}`;
      }
      const content = `${message.trim()}\n${link}`.trim();
      const { data, error } = await supabase.functions.invoke('send-message', {
        body: { lead_id: leadId, content, channel: 'whatsapp', phone_number: lead.phone_number, whatsapp_approval: { lead_id: leadId, content } },
      });
      if (error || (data as { success?: boolean } | null)?.success === false) throw new Error((data as { error?: string } | null)?.error || 'שליחת הנכס נכשלה. נסו שוב');
      if (followUp && user) {
        const when = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await (supabase as any).from('scheduled_items').insert({
          user_id: user.id, title: `לבדוק תגובה של ${fullName} לנכס שנשלח`, content: `נשלח נכס: ${property.title || property.address || 'נכס'}\n${link}`,
          item_type: 'task', channel: 'internal', status: 'pending', scheduled_for: when.toISOString(),
          metadata: { lead_id: leadId, lead_name: fullName, priority: 'medium', action_type: 'follow_up', property_link: link },
        });
      }
      setSent(true);
      toast.success(`הנכס נשלח אל ${fullName} בוואטסאפ`);
      for (const key of [['chat-messages', leadId], ['smart-timeline'], ['last-messages'], ['command-center-tasks']]) void queryClient.invalidateQueries({ queryKey: key });
    } catch (error) {
      toast.error(error instanceof Error && /[֐-׿]/.test(error.message) ? error.message : 'שליחת הנכס נכשלה. נסו שוב');
    } finally { setSending(false); }
  };

  if (sent) return <div role="status" className="space-y-3 rounded-xl border border-success/30 bg-success/5 p-4">
    <p className="flex items-center gap-2 text-base font-bold text-success"><Check className="h-5 w-5" />הנכס נשלח אל {fullName} בוואטסאפ</p>
    <p className="text-sm text-muted-foreground">ההודעה מופיעה בצ׳אט ובהיסטוריית הפעילות{followUp ? ', ונוספה מטלה לבדוק תגובה מחר' : ''}.</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onOpenChat}><MessageCircle className="h-4 w-4" />פתיחת הצ׳אט</Button>
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>סגירה</Button>
    </div>
  </div>;

  return <section aria-label={`שליחת הנכס אל ${fullName}`} className="space-y-4 rounded-xl border border-border bg-background p-4">
    <div className="flex items-start justify-between gap-2">
      <div>
        <h4 className="text-base font-bold">שליחת הנכס אל {fullName}</h4>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"><BrandIcon name="whatsapp" className="h-4 w-4" />בוואטסאפ המחובר למשרד{lead?.phone_number ? <span dir="ltr">· {lead.phone_number}</span> : null}</p>
      </div>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="ביטול השליחה" title="ביטול" onClick={onClose}><X className="h-4 w-4" /></Button>
    </div>

    {/* The link: the office page keeps every inquiry with the broker; the original ad sends it to the publisher. */}
    {canOffice && property.url && <div role="radiogroup" aria-label="מה יישלח בקישור" className="grid grid-cols-2 gap-2">
      {([['office', 'דף נכס של המשרד'], ['original', 'המודעה המקורית']] as const).map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={linkKind === value} onClick={() => setLinkKind(value)} className={cn('rounded-lg border px-3 py-2 text-sm font-semibold', linkKind === value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground')}>{label}</button>)}
    </div>}

    <div>
      <label htmlFor={`send-property-${property.id}`} className="mb-1.5 block text-sm font-semibold">ההודעה (אפשר לערוך)</label>
      <div className="rounded-xl bg-[#e7ffdb] p-2.5 dark:bg-[#005c4b]/40">
        <textarea id={`send-property-${property.id}`} rows={5} value={message} onChange={event => setMessage(event.target.value)} className="w-full resize-y bg-transparent text-base leading-7 text-foreground outline-none" />
        <p className="flex items-center gap-1.5 border-t border-black/10 pt-2 text-sm text-[#027eb5]"><Link2 className="h-4 w-4" />{linkPlaceholder}</p>
      </div>
    </div>

    <div className="rounded-lg bg-muted/50 p-3 text-sm leading-6">
      <p className="flex items-center gap-1.5 font-semibold"><Eye className="h-4 w-4" />מה {firstName} יראה בקישור</p>
      {linkKind === 'office'
        ? <p className="text-muted-foreground">דף נכס עם התמונות, הפרטים והמפה, וכפתורים: שיחה בוואטסאפ, שיחת טלפון והשארת פרטים. כל פנייה מגיעה אליך.{property.source === 'yad2' ? ' בשליחה הנכס ייובא למאגר שלך כדי ליצור את הדף.' : ''}</p>
        : <p className="text-muted-foreground">המודעה המקורית באתר המפרסם. פנייה משם מגיעה למפרסם, לא אליך.</p>}
    </div>

    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <Checkbox checked={followUp} onCheckedChange={value => setFollowUp(value === true)} />
      <BellRing className="h-4 w-4 text-[#7c3aed]" />מטלה לבדוק תגובה מחר
    </label>

    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="success" className="gap-1.5" disabled={sending || !message.trim() || !lead?.phone_number} onClick={() => void send()}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}שליחה בוואטסאפ</Button>
      <Button type="button" variant="ghost" onClick={onClose}>ביטול</Button>
    </div>
    {leadQuery.isFetched && !lead?.phone_number && <p role="alert" className="text-sm text-destructive">ללקוח אין מספר וואטסאפ. יש להוסיף מספר בכרטיס.</p>}
  </section>;
}
