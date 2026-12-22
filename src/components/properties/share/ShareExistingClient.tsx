import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Input } from '@/components/ui/input';
import { matchesSearch } from '@/lib/searchMatch';
import { formatPhoneDisplay } from '@/lib/formatPhone';

type Row = { id: string; full_name: string | null; phone_number: string | null; profile_picture_url: string | null };

/** Share with a client already in the office: pick them and their name and number fill the WhatsApp form. */
export function ShareExistingClient({ onPick }: { onPick: (client: { name: string; phone: string }) => void }) {
  const ws = useActiveWorkspaceOwnerId();
  const [q, setQ] = useState('');
  const { data = [], isLoading } = useQuery({
    queryKey: ['share-existing-clients', ws],
    enabled: !!ws,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: rows, error } = await (supabase.from('leads') as any).select('id,full_name,phone_number,profile_picture_url')
        .eq('workspace_owner_id', ws).not('phone_number', 'is', null)
        .order('last_interaction_at', { ascending: false, nullsFirst: false }).limit(1000);
      if (error) throw error;
      return (rows ?? []) as Row[];
    },
  });
  const shown = useMemo(() => data.filter(r => !q.trim() || matchesSearch(q, [r.full_name], [r.phone_number])).slice(0, 30), [data, q]);
  return <div className="space-y-2">
    <div className="relative">
      <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input autoFocus aria-label="חיפוש לקוח" placeholder="חיפוש לקוח לפי שם או טלפון" className="h-11 pr-9 text-base" value={q} onChange={e => setQ(e.target.value)} />
    </div>
    {isLoading ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוענת לקוחות…</p>
      : !shown.length ? <p className="text-sm text-muted-foreground">לא נמצאו לקוחות</p>
      : <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
        {shown.map(r => <li key={r.id}><button type="button" onClick={() => onPick({ name: r.full_name || '', phone: r.phone_number || '' })} className="flex w-full items-center gap-2 px-2.5 py-2 text-start hover:bg-muted/50">
          {r.profile_picture_url ? <img src={r.profile_picture_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="h-8 w-8 shrink-0 rounded-full bg-muted" />}
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{r.full_name || 'לקוח'}</span>
          <span dir="ltr" className="shrink-0 text-xs text-muted-foreground">{formatPhoneDisplay(r.phone_number)}</span>
        </button></li>)}
      </ul>}
  </div>;
}
