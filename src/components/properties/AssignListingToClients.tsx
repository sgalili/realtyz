import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@/lib/router-compat';
import { ChevronDown, History, Plus, UserSearch, X } from 'lucide-react';
import NewLeadDialog from '@/components/leads/NewLeadDialog';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { matchesSearch } from '@/lib/searchMatch';
import { ENTITY_ICONS, type EntityIconKey } from '@/lib/entityIcons';

type Client = { id: string; full_name: string | null; phone_number: string | null; profile_picture_url: string | null; lead_category: string | null };
const phone = (p: string | null) => { const d = String(p ?? '').replace(/\D/g, ''); const l = d.startsWith('972') ? `0${d.slice(3)}` : d; return l.length === 10 ? `${l.slice(0, 3)}-${l.slice(3)}` : (p ?? ''); };
const kindLabel: Record<string, string> = { buyer: 'קונה', renter: 'שוכר', seller: 'מוכר', landlord: 'משכיר' };
const pluralLabel: Record<string, string> = { seller: 'מוכרים', buyer: 'קונים', landlord: 'משכירים', renter: 'שוכרים' };
/** The last searches per client type, kept on this device. */
const RECENT_MAX = 5;
const recentKey = (ws: string | null | undefined, kind: string) => `assign-client-recent:${ws ?? ''}:${kind}`;
const readRecent = (ws: string | null | undefined, kind: string): string[] => { try { const v = JSON.parse(localStorage.getItem(recentKey(ws, kind)) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, RECENT_MAX) : []; } catch { return []; } };
const writeRecent = (ws: string | null | undefined, kind: string, list: string[]) => { try { localStorage.setItem(recentKey(ws, kind), JSON.stringify(list.slice(0, RECENT_MAX))); } catch { /* storage unavailable */ } };
type Kind = 'seller' | 'buyer' | 'landlord' | 'renter';
const KINDS: { kind: Kind; label: string; entity: EntityIconKey }[] = [
  { kind: 'seller', label: 'מוכר', entity: 'sellers' }, { kind: 'buyer', label: 'קונה', entity: 'buyers' },
  { kind: 'landlord', label: 'משכיר', entity: 'landlords' }, { kind: 'renter', label: 'שוכר', entity: 'renters' },
];
/** Opens the assignment box of a found property from its menu: the card expands and the client search opens. */
export const PROPERTY_ASSIGN_EVENT = 'property:assign-client';
/** Every tool a property card's tools row can open from outside (menus, swipe strip). */
export type PropertyToolKey = 'clients' | 'share' | 'edit' | 'campaign' | 'activity' | 'contact';
let pendingAssign: string | null = null;
let pendingTool: PropertyToolKey = 'clients';
/** Asks the property's card to expand and open its client search, even before the card is mounted. */
/** True once, for the property whose assign request is still waiting for its card (the tools row takes it). */
/** The clients a property is assigned to. Two plain reads (no embedded join), so it also works where the join is refused. */
async function loadAssignedClients(listingId: string): Promise<{ id: string; lead: Client }[]> {
  const { data, error } = await (supabase.from('lead_listings') as any).select('id, lead_id').eq('listing_id', listingId);
  if (error) throw error;
  const links = (data ?? []) as { id: string; lead_id: string }[];
  if (!links.length) return [];
  const { data: leads } = await (supabase.from('leads') as any).select('id,full_name,phone_number,profile_picture_url,lead_category').in('id', links.map(l => l.lead_id));
  const byId = new Map(((leads ?? []) as Client[]).map(l => [l.id, l]));
  return links.flatMap(l => { const lead = byId.get(l.lead_id); return lead ? [{ id: l.id, lead }] : []; });
}

export function takePendingAssign(listingId: string): PropertyToolKey | null { if (pendingAssign !== listingId) return null; pendingAssign = null; return pendingTool; }
/** Expands the property's card and opens one of its tools there ("שיוך ללקוח" or "שיתוף הנכס"). */
export function requestPropertyTool(listingId: string, tool: PropertyToolKey) {
  pendingAssign = listingId; pendingTool = tool;
  window.dispatchEvent(new CustomEvent(PROPERTY_ASSIGN_EVENT, { detail: { listingId, tool } }));
}
export function requestAssignToClient(listingId: string) { requestPropertyTool(listingId, 'clients'); }

/**
 * A found property and the office's clients: kept for buyers and renters (it shows on their card),
 * or given to its seller or landlord (it then moves to the office's sale or rent properties).
 */
export function AssignListingToClients({ listingId, inline = false }: { listingId: string; inline?: boolean }) {
  const ws = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  // Inside the property's tools row the search is open from the start.
  const [adding, setAdding] = useState(inline);
  const [kind, setKind] = useState<Kind>('buyer');
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inline) return;
    const open = (e: Event) => {
      const detail = (e as CustomEvent<{ listingId?: string; tool?: string }>).detail;
      if (detail?.listingId !== listingId || (detail.tool && detail.tool !== 'clients')) return;
      pendingAssign = null;
      setAdding(true);
      // After the card has finished opening, bring the client search right under the pinned title and tools.
      window.setTimeout(() => boxRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 700);
    };
    window.addEventListener(PROPERTY_ASSIGN_EVENT, open);
    if (pendingAssign === listingId && pendingTool === 'clients') { pendingAssign = null; open(new CustomEvent(PROPERTY_ASSIGN_EVENT, { detail: { listingId } })); }
    return () => window.removeEventListener(PROPERTY_ASSIGN_EVENT, open);
  }, [listingId, inline]);
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [creating, setCreating] = useState(false);
  // Clients picked from the list wait as chips in the search field until the green confirm assigns them all.
  const [picked, setPicked] = useState<Client[]>([]);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setPicked([]); setFocused(false); }, [kind]);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(readRecent(ws, kind)); }, [ws, kind]);
  const remember = (term: string) => {
    const t = term.trim(); if (t.length < 2) return;
    const next = [t, ...readRecent(ws, kind).filter(x => x !== t)].slice(0, RECENT_MAX);
    writeRecent(ws, kind, next); setRecent(next);
  };
  const forget = (term: string) => { const next = readRecent(ws, kind).filter(x => x !== term); writeRecent(ws, kind, next); setRecent(next); };
  const key = ['listing-assigned-clients', listingId];
  const { data: assigned = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      return loadAssignedClients(listingId);
    },
  });
  const { data: clients = [], isPending: clientsLoading } = useQuery({
    queryKey: ['assign-client-options', ws, kind],
    enabled: adding && !!ws,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.from('leads') as any)
        .select('id,full_name,phone_number,profile_picture_url,lead_category').eq('workspace_owner_id', ws)
        .eq('lead_category', kind).order('last_interaction_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      return (data ?? []) as Client[];
    },
  });
  const assignedIds = new Set(assigned.map(a => a.lead!.id));
  const options = useMemo(() => {
    const t = q.trim().toLowerCase();
    return clients.filter(c => !assignedIds.has(c.id) && !picked.some(p => p.id === c.id) && (!t || matchesSearch(t, [c.full_name, c.phone_number], [c.phone_number])));
  }, [clients, q, assigned, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = (leadId: string) => {
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: ['property-tool-badges', listingId] });
    void queryClient.invalidateQueries({ queryKey: ['client-saved-listings', leadId] });
    void queryClient.invalidateQueries({ queryKey: ['client-linked-properties', leadId] });
  };
  const add = async (c: Client) => {
    // A seller or landlord owns the property; buyers and renters keep it as a match.
    const owner = kind === 'seller' || kind === 'landlord';
    await (supabase.from('lead_listings') as any).upsert({ lead_id: c.id, listing_id: listingId, relation: owner ? 'interested' : 'matched' }, { onConflict: 'lead_id,listing_id', ignoreDuplicates: true });
    if (owner) {
      await (supabase.from('listings') as any).update({ deal_type: kind === 'landlord' ? 'rent' : 'sale' }).eq('id', listingId);
      ['found-listings', 'sidebar-counts', 'owner-properties', 'lead-owned-listings'].forEach(k => void queryClient.invalidateQueries({ queryKey: [k] }));
    }
    if (q.trim()) remember(q);
    setQ(''); refresh(c.id);
  };
  const pick = (c: Client) => {
    if (q.trim()) remember(q);
    setPicked(list => [...list, c]); setQ(''); setFocused(false); inputRef.current?.blur();
  };
  const confirmPicked = async () => {
    if (!picked.length || saving) return;
    setSaving(true);
    try { for (const c of picked) await add(c); setPicked([]); } finally { setSaving(false); }
  };
  // A tap on the field toggles the list (open, then closed); the cursor stays in the field, so typing always works and opens it.
  const openAtPress = useRef(false);
  const toggleList = () => { setFocused(!openAtPress.current); inputRef.current?.focus(); };
  const remove = async (id: string, leadId: string) => {
    await (supabase.from('lead_listings') as any).delete().eq('id', id);
    refresh(leadId);
  };
  return (
    <div ref={boxRef} dir="rtl" className={inline ? 'space-y-2 p-3' : 'space-y-2 rounded-lg border border-border bg-muted/30 p-3'}>
      {!inline && <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold"><UserSearch className="h-4 w-4 text-deal-blue" />{assigned.length ? `משויך ללקוחות (${assigned.length.toLocaleString('he-IL')})` : 'עדיין לא משויך ללקוחות'}</p>
        {!adding && <Button type="button" size="sm" variant="success" className="h-8 gap-1" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />שיוך ללקוח</Button>}
      </div>}
      {!inline && assigned.length > 0 && <ul className="flex flex-wrap gap-1.5">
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
        {creating ? <div className="rounded-md border border-border bg-background">
          <NewLeadDialog inline open lockedKind={kind} defaultDealType={kind === 'landlord' || kind === 'renter' ? 'rent' : 'sale'} onOpenChange={v => { if (!v) setCreating(false); }}
            onCreated={lead => { setCreating(false); void queryClient.invalidateQueries({ queryKey: ['assign-client-options', ws, kind] }); void add({ id: lead.id, full_name: lead.full_name, phone_number: lead.phone_number, profile_picture_url: null, lead_category: kind }); }} />
        </div> : <>
        <div className="flex items-center gap-2">
          {/* The field holds the picked clients; a tap on its empty part opens the list again. */}
          <div onPointerDown={() => { openAtPress.current = focused; }} onClick={toggleList} className="relative flex min-h-10 min-w-0 flex-1 cursor-text flex-wrap items-center gap-1 rounded-md border border-input bg-background py-1 ps-1.5 pe-8 focus-within:ring-2 focus-within:ring-ring">
            {/* The list's triangle sits inside the field, at its left end. */}
            <ChevronDown aria-hidden className={`pointer-events-none absolute end-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-transform ${focused ? 'rotate-180' : ''}`} />
            {picked.map(c => <span key={c.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pe-0.5 ps-0.5 text-sm" onClick={e => e.stopPropagation()}>
              {c.profile_picture_url ? <img src={c.profile_picture_url} alt="" className="h-6 w-6 rounded-full object-cover" /> : <span className="h-6 w-6 rounded-full bg-background" />}
              <span className="truncate font-semibold">{c.full_name || phone(c.phone_number) || 'לקוח'}</span>
              <button type="button" aria-label={`הסרת ${c.full_name || 'הלקוח'} מהבחירה`} onClick={() => setPicked(list => list.filter(x => x.id !== c.id))} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-background"><X className="h-3.5 w-3.5" /></button>
            </span>)}
            <input ref={inputRef} value={q} onChange={e => { setQ(e.target.value); setFocused(true); }} onBlur={() => { if (q.trim()) remember(q); }} placeholder={picked.length ? '' : `חיפוש ${kindLabel[kind]} לפי שם או טלפון`} aria-label="חיפוש לקוח לשיוך" className="h-8 min-w-[6rem] flex-1 bg-transparent px-1.5 text-[16px] outline-none placeholder:text-muted-foreground" />
          </div>
          {picked.length > 0 && <Button type="button" variant="success" disabled={saving} onClick={() => void confirmPicked()} className="h-10 shrink-0 gap-1 px-3 font-bold">ביצוע שיוך ({picked.length.toLocaleString('he-IL')})</Button>}
          {!inline && <button type="button" aria-label="סגירה" onClick={() => { setAdding(false); setFocused(false); setQ(''); setPicked([]); }} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>}
        </div>
        {focused && <div className="max-h-80 overflow-y-auto rounded-md bg-background shadow-sm">
          {/* The last searches of this client type, each removable. */}
          {!q.trim() && recent.length > 0 && <ul aria-label="חיפושים אחרונים" className="border-b border-border">
            {recent.map(term => <li key={term} className="flex items-center gap-2 px-2 py-1.5">
              <button type="button" onClick={() => setQ(term)} className="flex min-w-0 flex-1 items-center gap-2 text-start text-sm"><History className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /><span className="truncate">{term}</span></button>
              <button type="button" aria-label={`מחיקת ${term} מההיסטוריה`} onClick={() => forget(term)} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
            </li>)}
          </ul>}
          <ul aria-label={pluralLabel[kind]} className="divide-y divide-border">
          {options.map(c => <li key={c.id}><button type="button" onClick={() => pick(c)} className="flex w-full items-center gap-2 px-2 py-2 text-start hover:bg-muted/50">
            {c.profile_picture_url ? <img src={c.profile_picture_url} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="h-8 w-8 rounded-full bg-muted" />}
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{c.full_name || 'ללא שם'}</span><span className="block text-xs text-muted-foreground" dir="ltr">{phone(c.phone_number)}</span></span>
            <Plus className="h-4 w-4 shrink-0 text-success" />
          </button></li>)}
          {!options.length && <li className="px-2 py-3 text-center text-sm text-muted-foreground">{clientsLoading ? 'טוען…' : q.trim() ? 'לא נמצאו לקוחות תואמים' : `אין עדיין ${pluralLabel[kind]} במשרד`}</li>}
          {/* Always last: add a new client of this type here and assign it right away. */}
          <li><button type="button" onClick={() => { remember(q); setCreating(true); }} className="flex w-full items-center justify-center gap-1.5 px-2 py-2.5 text-sm font-bold text-success hover:bg-muted/50"><Plus className="h-4 w-4" />הוסף {kindLabel[kind]}</button></li>
          </ul>
        </div>}
        </>}
      </div>}
    </div>
  );
}

/** The tool panel's title: "שיוך:" and a chip for each assigned client (photo, name, X), or the plain title when none. */
export function AssignedClientsHeading({ listingId }: { listingId: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const key = ['listing-assigned-clients', listingId];
  const { data: assigned = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      return loadAssignedClients(listingId);
    },
  });
  // The X asks first, in place: only the link to this client goes, the property stays under found properties.
  const [confirmId, setConfirmId] = useState<string | null>(null);
  if (!assigned.length) return <>שיוך ללקוח</>;
  const remove = async (id: string, leadId: string) => {
    await (supabase.from('lead_listings') as any).delete().eq('id', id);
    [key, ['property-tool-badges', listingId], ['client-saved-listings', leadId], ['client-linked-properties', leadId]].forEach(k => void queryClient.invalidateQueries({ queryKey: k }));
  };
  const pending = assigned.find(r => r.id === confirmId);
  if (pending) return <span role="alertdialog" aria-label="אישור ביטול השיוך" className="flex min-w-0 flex-1 flex-col gap-2 whitespace-normal rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-sm" onClick={e => e.stopPropagation()}>
    <span className="font-bold">לבטל את השיוך של {pending.lead!.full_name || 'הלקוח'} לנכס?</span>
    <span className="font-normal text-muted-foreground">רק השיוך ללקוח יבוטל. הנכס עצמו נשאר שמור בנכסים שמצאתי.</span>
    <span className="flex justify-end gap-2">
      <button type="button" onClick={() => setConfirmId(null)} className="h-9 rounded-lg border border-border bg-background px-3 font-semibold">חזרה</button>
      <button type="button" onClick={() => { setConfirmId(null); void remove(pending.id, pending.lead!.id); }} className="h-9 rounded-lg bg-destructive px-3 font-semibold text-destructive-foreground">ביטול השיוך</button>
    </span>
  </span>;
  // Up to two rows of chips are seen at once; any more scroll inside the title.
  return <span className="flex min-w-0 flex-wrap items-center gap-1.5 overflow-y-auto whitespace-nowrap py-0.5" style={{ maxHeight: '4.5rem' }}>
    <span className="shrink-0">משויך ל:</span>
    {assigned.map(({ id, lead }) => <span key={id} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted py-0.5 pe-0.5 ps-0.5 text-sm font-semibold">
      {/* A tap on the client opens their own card, where this property shows among the assigned properties. */}
      <button type="button" aria-label={`מעבר לכרטיס של ${lead!.full_name || 'הלקוח'}`} onClick={e => { e.stopPropagation(); navigate(`/lead-crm/${lead!.id}`, { state: { returnTo: window.location.pathname + window.location.search } }); }} className="inline-flex items-center gap-1.5 rounded-full hover:underline">
      {lead!.profile_picture_url ? <img src={lead!.profile_picture_url} alt="" className="h-6 w-6 rounded-full object-cover" /> : <span className="h-6 w-6 rounded-full bg-background" />}
      {lead!.full_name || phone(lead!.phone_number) || 'לקוח'}
      </button>
      <button type="button" aria-label={`ביטול השיוך של ${lead!.full_name || 'הלקוח'}`} title="ביטול השיוך" onClick={e => { e.stopPropagation(); setConfirmId(id); }} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-destructive hover:bg-background"><X className="h-4 w-4" /></button>
    </span>)}
  </span>;
}
