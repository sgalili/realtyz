import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, UserSearch, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { matchesSearch } from '@/lib/searchMatch';
import { ENTITY_ICONS, type EntityIconKey } from '@/lib/entityIcons';

type Client = { id: string; full_name: string | null; phone_number: string | null; profile_picture_url: string | null; lead_category: string | null };
const phone = (p: string | null) => { const d = String(p ?? '').replace(/\D/g, ''); const l = d.startsWith('972') ? `0${d.slice(3)}` : d; return l.length === 10 ? `${l.slice(0, 3)}-${l.slice(3)}` : (p ?? ''); };
const kindLabel: Record<string, string> = { buyer: 'קונה', renter: 'שוכר', seller: 'מוכר', landlord: 'משכיר' };
type Kind = 'seller' | 'buyer' | 'landlord' | 'renter';
const KINDS: { kind: Kind; label: string; entity: EntityIconKey }[] = [
  { kind: 'seller', label: 'מוכר', entity: 'sellers' }, { kind: 'buyer', label: 'קונה', entity: 'buyers' },
  { kind: 'landlord', label: 'משכיר', entity: 'landlords' }, { kind: 'renter', label: 'שוכר', entity: 'renters' },
];
/** Opens the assignment box of a found property from its menu: the card expands and the client search opens. */
export const PROPERTY_ASSIGN_EVENT = 'property:assign-client';
let pendingAssign: string | null = null;
/** Asks the property's card to expand and open its client search, even before the card is mounted. */
export function requestAssignToClient(listingId: string) {
  pendingAssign = listingId;
  window.dispatchEvent(new CustomEvent(PROPERTY_ASSIGN_EVENT, { detail: { listingId } }));
}

/**
 * A found property and the office's clients: kept for buyers and renters (it shows on their card),
 * or given to its seller or landlord (it then moves to the office's sale or rent properties).
 */
export function AssignListingToClients({ listingId }: { listingId: string }) {
  const ws = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Kind>('buyer');
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = (e: Event) => {
      if ((e as CustomEvent<{ listingId?: string }>).detail?.listingId !== listingId) return;
      pendingAssign = null;
      setAdding(true);
      window.setTimeout(() => boxRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
    };
    window.addEventListener(PROPERTY_ASSIGN_EVENT, open);
    if (pendingAssign === listingId) { pendingAssign = null; open(new CustomEvent(PROPERTY_ASSIGN_EVENT, { detail: { listingId } })); }
    return () => window.removeEventListener(PROPERTY_ASSIGN_EVENT, open);
  }, [listingId]);
  const [q, setQ] = useState('');
  const key = ['listing-assigned-clients', listingId];
  const { data: assigned = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await (supabase.from('lead_listings') as any)
        .select('id, lead:leads(id,full_name,phone_number,profile_picture_url,lead_category)').eq('listing_id', listingId);
      if (error) throw error;
      return ((data ?? []) as { id: string; lead: Client | null }[]).filter(r => r.lead);
    },
  });
  const { data: clients = [] } = useQuery({
    queryKey: ['assign-client-options', ws, kind],
    enabled: adding && !!ws,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.from('leads') as any)
        .select('id,full_name,phone_number,profile_picture_url,lead_category').eq('workspace_owner_id', ws)
        .eq('lead_category', kind).order('updated_at', { ascending: false }).limit(1000);
      if (error) throw error;
      return (data ?? []) as Client[];
    },
  });
  const assignedIds = new Set(assigned.map(a => a.lead!.id));
  const options = useMemo(() => {
    const t = q.trim().toLowerCase();
    return clients.filter(c => !assignedIds.has(c.id) && (!t || matchesSearch(t, [c.full_name, c.phone_number], [c.phone_number]))).slice(0, 8);
  }, [clients, q, assigned]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = (leadId: string) => {
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: ['client-saved-listings', leadId] });
  };
  const add = async (c: Client) => {
    // A seller or landlord owns the property; buyers and renters keep it as a match.
    const owner = kind === 'seller' || kind === 'landlord';
    await (supabase.from('lead_listings') as any).upsert({ lead_id: c.id, listing_id: listingId, relation: owner ? 'interested' : 'matched' }, { onConflict: 'lead_id,listing_id', ignoreDuplicates: true });
    if (owner) {
      await (supabase.from('listings') as any).update({ deal_type: kind === 'landlord' ? 'rent' : 'sale' }).eq('id', listingId);
      ['found-listings', 'sidebar-counts', 'owner-properties', 'lead-owned-listings'].forEach(k => void queryClient.invalidateQueries({ queryKey: [k] }));
    }
    setQ(''); refresh(c.id);
  };
  const remove = async (id: string, leadId: string) => {
    await (supabase.from('lead_listings') as any).delete().eq('id', id);
    refresh(leadId);
  };
  return (
    <div ref={boxRef} dir="rtl" className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold"><UserSearch className="h-4 w-4 text-deal-blue" />משויך ללקוחות ({assigned.length.toLocaleString('he-IL')})</p>
        {!adding && <Button type="button" size="sm" variant="success" className="h-8 gap-1" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />שיוך ללקוח</Button>}
      </div>
      {assigned.length > 0 && <ul className="flex flex-wrap gap-1.5">
        {assigned.map(({ id, lead }) => <li key={id} className="inline-flex items-center gap-1.5 rounded-full bg-background py-1 pe-1 ps-1 text-sm shadow-sm">
          {lead!.profile_picture_url ? <img src={lead!.profile_picture_url} alt="" className="h-6 w-6 rounded-full object-cover" /> : <span className="h-6 w-6 rounded-full bg-muted" />}
          <span className="font-semibold">{lead!.full_name || phone(lead!.phone_number) || 'לקוח'}</span>
          <button type="button" aria-label="ביטול השיוך" title="ביטול השיוך" onClick={() => void remove(id, lead!.id)} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
        </li>)}
      </ul>}
      {adding && <div className="space-y-1.5">
        <div role="tablist" aria-label="סוג הלקוח" className="grid grid-cols-4 gap-1 rounded-md bg-muted p-1">
          {KINDS.map(k => { const E = ENTITY_ICONS[k.entity]; return <button key={k.kind} type="button" role="tab" aria-selected={kind === k.kind} onClick={() => setKind(k.kind)} className={`flex items-center justify-center gap-1 rounded px-1 py-1.5 text-sm font-semibold ${kind === k.kind ? 'bg-background shadow-xs' : 'text-muted-foreground'}`}><E.icon className={`h-3.5 w-3.5 ${E.color}`} aria-hidden />{k.label}</button>; })}
        </div>
        <div className="flex items-center gap-2">
          <Input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={`חיפוש ${kindLabel[kind]} לפי שם או טלפון`} aria-label="חיפוש לקוח לשיוך" className="h-10 text-[16px]" />
          <button type="button" aria-label="סגירה" onClick={() => { setAdding(false); setQ(''); }} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
        </div>
        <ul className="divide-y divide-border rounded-md bg-background">
          {options.map(c => <li key={c.id}><button type="button" onClick={() => void add(c)} className="flex w-full items-center gap-2 px-2 py-2 text-start hover:bg-muted/50">
            {c.profile_picture_url ? <img src={c.profile_picture_url} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="h-8 w-8 rounded-full bg-muted" />}
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{c.full_name || 'ללא שם'}</span><span className="block text-xs text-muted-foreground" dir="ltr">{phone(c.phone_number)}</span></span>
            <span className="shrink-0 text-xs text-muted-foreground">{kindLabel[c.lead_category ?? ''] ?? ''}</span>
            <Plus className="h-4 w-4 shrink-0 text-success" />
          </button></li>)}
          {!options.length && <li className="px-2 py-2 text-sm text-muted-foreground">{clients.length ? 'לא נמצאו לקוחות תואמים' : `אין עדיין ${({ seller: 'מוכרים', buyer: 'קונים', landlord: 'משכירים', renter: 'שוכרים' } as const)[kind]} במשרד`}</li>}
        </ul>
      </div>}
    </div>
  );
}
