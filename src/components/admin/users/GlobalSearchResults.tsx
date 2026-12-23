import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import VoterAvatar from '@/components/VoterAvatar';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { supabase } from '@/integrations/supabase/client';

type Hit = { source: string; id: string; name: string | null; phone: string | null; email: string | null; extra: string | null; owner_id: string | null; owner_name: string | null; photo?: string | null };

/** The contact's kind in plain words: a lead or CRM contact says if it is a seller, buyer, landlord... */
const KIND: Record<string, string> = { seller: 'מוכר', buyer: 'קונה', landlord: 'משכיר', renter: 'שוכר', tenant: 'שוכר', trader: 'סוחר', investor: 'משקיע', broker: 'מתווך', agent: 'מתווך', affiliate: 'שותף' };
const kindOf = (h: Hit) => (h.source === 'lead' || h.source === 'crm') && h.extra && KIND[h.extra.toLowerCase()] ? KIND[h.extra.toLowerCase()] : (SOURCE[h.source] ?? h.source);

const SOURCE: Record<string, string> = {
  crm: 'איש קשר',
  lead: 'לקוח',
  marketing: 'חברת שיווק',
  developer: 'יזם',
  partner: 'מתווך שותף',
  registry: 'מאגר המתווכים',
};

/** Super Admin search beyond the users: everyone's CRM, leads, companies and the broker registry. */
export function GlobalSearchResults({ query, isInternal, onPickOwner }: {
  query: string;
  /** An owner that is a Super Admin account: their contacts are our internal CRM. */
  isInternal: (ownerId: string) => boolean;
  onPickOwner: (name: string) => void;
}) {
  const [q, setQ] = useState(query.trim());
  useEffect(() => { const t = window.setTimeout(() => setQ(query.trim()), 350); return () => clearTimeout(t); }, [query]);
  const hits = useQuery({
    queryKey: ['super-admin-global-search', q],
    enabled: q.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('super_admin_global_search', { _q: q });
      if (error) throw error;
      return (data ?? []) as Hit[];
    },
  });
  const rows = groupByPerson(hits.data ?? []);
  // Only a real find shows: no loading, error or "not found" line.
  if (q.length < 2 || !rows.length) return null;
  return <div className="mt-2 rounded-xl border bg-card p-2" aria-live="polite" aria-label="תוצאות חיפוש נוספות">
    <ul className="mt-1 max-h-64 divide-y overflow-y-auto">
      {rows.map(g => {
        const h = g.main;
        const kinds = [...new Set(g.hits.map(kindOf))];
        const owners = [...new Map(g.hits.filter(x => x.owner_id).map(x => [x.owner_id!, x])).values()];
        return <li key={g.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 py-1.5 text-sm">
          <VoterAvatar fullName={h.name} profilePictureUrl={g.photo} className="h-8 w-8 shrink-0" textClassName="text-[11px]" />
          <span className="font-semibold">{h.name || 'ללא שם'}</span>
          {kinds.map(k => <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{k}</span>)}
          {h.phone && <span dir="ltr" className="text-xs tabular-nums text-muted-foreground">{formatPhoneDisplay(h.phone)}</span>}
          {h.extra && h.extra !== h.name && !KIND[h.extra.toLowerCase()] && <span className="text-xs text-muted-foreground">{h.extra}</span>}
          {owners.length > 0 && <span className="ms-auto flex flex-wrap gap-1">{owners.map(o => isInternal(o.owner_id!)
            ? <span key={o.owner_id} className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary" title="איש קשר ששמור במערכת של TORAFF עצמה, לא אצל אחד המשתמשים">אנשי הקשר של TORAFF</span>
            : <button key={o.owner_id} type="button" className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-700 hover:underline dark:text-sky-300" onClick={() => o.owner_name && onPickOwner(o.owner_name)}>לקוח של {o.owner_name || 'משתמש'}</button>)}</span>}
        </li>;
      })}
    </ul>
  </div>;
}

/** One row per person: every find with the same phone (or, without a phone, the same name) is shown together. */
function groupByPerson(hits: Hit[]) {
  const groups = new Map<string, Hit[]>();
  for (const h of hits) {
    const digits = String(h.phone ?? '').replace(/\D/g, '').slice(-9);
    const key = digits.length === 9 ? `p:${digits}` : `n:${(h.name ?? '').trim()}:${h.source}:${digits || h.id}`;
    groups.set(key, [...(groups.get(key) ?? []), h]);
  }
  return [...groups].map(([key, list]) => ({ key, hits: list, main: list.find(h => h.photo) ?? list[0], photo: list.find(h => h.photo)?.photo ?? null }));
}
