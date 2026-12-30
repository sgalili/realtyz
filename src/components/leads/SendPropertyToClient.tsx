import { formatPhoneDisplay } from '@/lib/formatPhone';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BellRing, Check, Link2, Loader2, MessageCircle, Send, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useDemoGuard } from '@/hooks/useDemoGuard';
import { BrandIcon } from '@/components/BrandIcon';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { sendRecord } from '@/lib/propertySendHistory';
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
    queryFn: async () => (await supabase.from('leads').select('full_name, phone_number, workspace_owner_id').eq('id', leadId).maybeSingle()).data as { full_name?: string | null; phone_number?: string | null; workspace_owner_id?: string | null } | null,
  });
  const lead = leadQuery.data;
  const fullName = lead?.full_name || 'הלקוח';
  const firstName = fullName.split(/\s+/)[0] || fullName;
  const canOffice = property.source === 'crm' || property.source === 'yad2';
  // Always the office page (every inquiry stays with the broker); the original ad only when no office page can exist.
  const linkKind: LinkKind = canOffice ? 'office' : 'original';
  const facts = [property.city, property.neighborhood, property.rooms ? `${property.rooms} חדרים` : '', property.sqm ? `${property.sqm} מ״ר` : '', property.price ? `₪${property.price.toLocaleString('he-IL')}` : ''].filter(Boolean).join(' · ');
  const [message, setMessage] = useState('');
  const [drafting, setDrafting] = useState(false);
  // A personal draft for this buyer: the property's real details and current price, an honest line and a viewing question. The broker edits it before sending.
  useEffect(() => {
    if (!lead) return;
    let cancelled = false;
    const fallback = `היי ${firstName}, מצאתי נכס שנראה לי מתאים למה שאת/ה מחפש/ת:\n${property.title || property.address || 'נכס'}\n${facts}\nמה דעתך שנקבע ביקור?`;
    setDrafting(true);
    void supabase.functions.invoke('draft-property-share', { body: { lead_id: leadId, style: 'buyer_match', listing_id: property.source === 'crm' ? property.id : undefined,
      property: { title: property.title, price: property.price, city: property.city, neighborhood: property.neighborhood, rooms: property.rooms, sqm: property.sqm, attributes: property.attributes, description: property.description } } })
      .then(({ data }) => { if (!cancelled) setMessage(current => current || (typeof data?.draft === 'string' && data.draft.trim() ? data.draft.trim() : fallback)); })
      .catch(() => { if (!cancelled) setMessage(current => current || fallback); })
      .finally(() => { if (!cancelled) setDrafting(false); });
    return () => { cancelled = true; };
  }, [lead, leadId, firstName, property.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [followUp, setFollowUp] = useState(true);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const linkPlaceholder = 'קישור לדף הנכס';
  // The preview link opens what the client will get: the office page of a CRM property, otherwise the ad itself.
  const previewHref = property.source === 'crm' ? `/p/${property.id}` : canOffice ? property.url ?? '' : '';

  const send = async () => {
    if (blockDemoAction('send-property')) return;
    if (!lead?.phone_number) { toast.error('ללקוח אין מספר וואטסאפ'); return; }
    setSending(true);
    try {
      // Never a link to another broker's ad: only the office's own page.
      let link = '';
      let listingId: string | null = null;
      if (linkKind === 'office') {
        // Only now, on the broker's explicit send, a Yad2 property becomes an office property with its own page.
        const id = await ensureListing(property);
        listingId = id;
        const { data: row } = await supabase.from('listings').select('slug').eq('id', id).maybeSingle();
        link = `${window.location.origin}/p/${(row as { slug?: string } | null)?.slug || id}`;
      }
      const content = `${message.trim()}\n${link}`.trim();
      const { data, error } = await supabase.functions.invoke('send-message', {
        body: { lead_id: leadId, content, channel: 'whatsapp', phone_number: lead.phone_number, whatsapp_approval: { lead_id: leadId, content } },
      });
      if (error || (data as { success?: boolean } | null)?.success === false) throw new Error((data as { error?: string } | null)?.error || 'שליחת הנכס נכשלה. נסו שוב');
      // Every send is kept on the client card: when, what it looked like and later the client's answer, so the next search skips it.
      if (lead.workspace_owner_id) await (supabase as any).from('lead_property_sends').insert({ workspace_owner_id: lead.workspace_owner_id, lead_id: leadId, ...sendRecord(property, listingId) });
      void queryClient.invalidateQueries({ queryKey: ['lead-property-sends', leadId] });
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
    <p className="text-sm text-muted-foreground">ההודעה מופיעה בצ׳אט ובהיסטוריית הפעילות{followUp ? ', ונוספה תזכורת לבדוק תגובה מחר' : ''}.</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onOpenChat}><MessageCircle className="h-4 w-4" />פתיחת הצ׳אט</Button>
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>סגירה</Button>
    </div>
  </div>;

  return <section aria-label={`שליחת הנכס אל ${fullName}`} className="space-y-4 rounded-xl border border-border bg-background p-4">
    <div className="flex items-start justify-between gap-2">
      <div>
        <h4 className="text-base font-bold">שליחת הנכס אל {fullName}</h4>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"><BrandIcon name="whatsapp" className="h-4 w-4" />בוואטסאפ המחובר למשרד{lead?.phone_number ? <span dir="ltr">· {formatPhoneDisplay(lead.phone_number)}</span> : null}</p>
      </div>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="ביטול השליחה" title="ביטול" onClick={onClose}><X className="h-4 w-4" /></Button>
    </div>


    <div>
      <label htmlFor={`send-property-${property.id}`} className="mb-1.5 block text-sm font-semibold">ההודעה (אפשר לערוך)</label>
      <div className="rounded-xl bg-[#e7ffdb] p-2.5 dark:bg-[#005c4b]/40">
        {drafting && !message && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />מנסחת הודעה אישית…</p>}
        <textarea id={`send-property-${property.id}`} rows={10} value={message} onChange={event => setMessage(event.target.value)} className="w-full resize-y bg-transparent text-base leading-7 text-foreground outline-none" />
        {previewHref ? <a href={previewHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 border-t border-black/10 pt-2 text-sm text-[#027eb5] hover:underline"><Link2 className="h-4 w-4" />{linkPlaceholder}</a> : <p className="flex items-center gap-1.5 border-t border-black/10 pt-2 text-sm text-[#027eb5]"><Link2 className="h-4 w-4" />{linkPlaceholder}</p>}
      </div>
    </div>


    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <Checkbox checked={followUp} onCheckedChange={value => setFollowUp(value === true)} />
      <BellRing className="h-4 w-4 text-[#7c3aed]" />תזכורת לבדוק תגובה מחר
    </label>

    <div className="flex items-center justify-between gap-2">
      <Button type="button" variant="ghost" onClick={onClose}>ביטול</Button>
      <Button type="button" variant="success" className="gap-1.5" disabled={sending || drafting || !message.trim() || !lead?.phone_number} onClick={() => void send()}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}שליחה בוואטסאפ</Button>
    </div>
    {leadQuery.isFetched && !lead?.phone_number && <p role="alert" className="text-sm text-destructive">ללקוח אין מספר וואטסאפ. יש להוסיף מספר בכרטיס.</p>}
  </section>;
}
