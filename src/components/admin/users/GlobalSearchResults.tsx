import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Globe } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

type Hit = { source: string; id: string; name: string | null; phone: string | null; email: string | null; extra: string | null; owner_id: string | null; owner_name: string | null };

const SOURCE: Record<string, string> = {
  crm: 'איש קשר',
  lead: 'ליד',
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
  if (q.length < 2) return null;
  const rows = hits.data ?? [];
  return <div className="mt-2 rounded-xl border bg-card p-2" aria-live="polite">
    <p className="flex items-center gap-1.5 px-1 text-xs font-semibold text-muted-foreground"><Globe className="h-3.5 w-3.5" aria-hidden />
      {hits.isLoading ? 'מחפשת בכל המערכת…' : hits.isError ? 'החיפוש הכללי לא זמין כרגע' : rows.length ? `נמצא גם ב${rows.length === 1 ? 'מקום אחד' : `${rows.length} מקומות`} במערכת` : 'לא נמצא בשום מקום אחר במערכת'}
    </p>
    {rows.length > 0 && <ul className="mt-1 max-h-64 divide-y overflow-y-auto">
      {rows.map(h => {
        const internal = !!h.owner_id && isInternal(h.owner_id);
        return <li key={`${h.source}:${h.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1 py-1.5 text-sm">
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{SOURCE[h.source] ?? h.source}</span>
          <span className="font-semibold">{h.name || 'ללא שם'}</span>
          {h.phone && <span dir="ltr" className="text-xs text-muted-foreground">{h.phone}</span>}
          {h.extra && h.extra !== h.name && <span className="text-xs text-muted-foreground">{h.extra}</span>}
          {h.owner_id && (internal
            ? <span className="ms-auto rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">CRM פנימי</span>
            : <button type="button" className="ms-auto rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-700 hover:underline dark:text-sky-300" onClick={() => h.owner_name && onPickOwner(h.owner_name)}>לקוח של {h.owner_name || 'משתמש'}</button>)}
        </li>;
      })}
    </ul>}
  </div>;
}
