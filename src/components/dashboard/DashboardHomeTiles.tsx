import { useState, type ComponentType } from 'react';
import { TERMINAL_LISTING_STATUSES } from '@/lib/publicationSettings';
import { useQuery } from '@tanstack/react-query';
import { Bell, Building2, ChevronDown, Home, KeyRound, Megaphone, MessageSquare, Search, UserRound, UserSearch, Users, Wallet } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { useNavigate } from '@/lib/router-compat';

type Tile = { key: string; icon: ComponentType<{ className?: string; strokeWidth?: number }>; label: string; hint: string; to: string; color: string; count: number | undefined };

/** Imported ads (Yad2) that no seller or landlord owns: flats the broker found or kept for buyers. */
function useFoundListingsCount() {
  const activeWorkspaceId = useActiveWorkspaceOwnerId();
  return useQuery({
    queryKey: ['dashboard-found-listings', activeWorkspaceId],
    enabled: !!activeWorkspaceId,
    staleTime: 60_000,
    queryFn: async () => {
      const ids: string[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await (supabase.from('listings') as any)
          .select('id')
          .eq('workspace_owner_id', activeWorkspaceId)
          .ilike('source', '%yad2%')
          .is('extracted_from_lead_id', null)
          .is('canonical_duplicate_of', null)
          .not('status', 'in', `(${TERMINAL_LISTING_STATUSES.join(',')})`)
          .range(from, from + 999);
        if (error) throw error;
        ids.push(...((data ?? []) as { id: string }[]).map(r => r.id));
        if (!data || data.length < 1000) break;
      }
      const owned = new Set<string>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await (supabase.from('lead_listings') as any).select('listing_id').in('listing_id', ids.slice(i, i + 200)).neq('relation', 'matched');
        ((data ?? []) as { listing_id: string }[]).forEach(r => owned.add(r.listing_id));
      }
      return ids.filter(id => !owned.has(id)).length;
    },
  });
}

const fmt = (n: number | undefined) => (n === undefined ? '·' : n.toLocaleString('he-IL'));

function BigTile({ tile, onOpen }: { tile: Tile; onOpen: (to: string) => void }) {
  const Icon = tile.icon;
  return (
    <button type="button" onClick={() => onOpen(tile.to)} title={tile.hint}
      className="group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl bg-background px-2 pb-3 pt-4 text-foreground shadow-md transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Icon className={`h-8 w-8 ${tile.color}`} strokeWidth={1.8} />
      <span className={`text-2xl font-extrabold leading-none tabular-nums ${tile.color}`}>{fmt(tile.count)}</span>
      <span className="text-sm font-bold">{tile.label}</span>
    </button>
  );
}

/** A quiet group: one small chip instead of a row of zero tiles; a tap opens the group. */
function QuietChip({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="inline-flex h-8 items-center gap-1 rounded-full bg-background/90 px-3 text-xs font-semibold text-foreground shadow-sm transition hover:bg-background">
      {label} <span className="tabular-nums text-muted-foreground">0</span><ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
    </button>
  );
}

function Group({ title, tiles, quiet, onOpen }: { title: string; tiles: Tile[]; quiet: { label: string; tiles: Tile[] }[]; onOpen: (to: string) => void }) {
  const [opened, setOpened] = useState<string[]>([]);
  const shown = [...tiles, ...quiet.filter(q => opened.includes(q.label)).flatMap(q => q.tiles)];
  const chips = quiet.filter(q => !opened.includes(q.label));
  return (
    <section aria-label={title} className="min-w-0 space-y-2">
      <h2 className="text-start text-sm font-bold opacity-90">{title}</h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {shown.map(tile => <BigTile key={tile.key} tile={tile} onOpen={onOpen} />)}
      </div>
      {chips.length > 0 && <div className="flex flex-wrap gap-1.5">{chips.map(q => <QuietChip key={q.label} label={q.label} onOpen={() => setOpened(v => [...v, q.label])} />)}</div>}
    </section>
  );
}

/**
 * The home page's entry tiles: properties (sale, rent, found on Yad2) and clients (buyers, sellers,
 * renters, landlords), each opening its own page. Sale, buyers and sellers always show; a group with
 * nothing in it (rentals, found ads) folds into one small chip until it has its first item.
 */
export function DashboardHomeTiles({ tasks, credits }: { tasks: number | undefined; credits: number | undefined }) {
  const navigate = useNavigate();
  const { data: c } = useSidebarCounts();
  const { data: found } = useFoundListingsCount();
  const open = (to: string) => navigate(to);

  const saleProps: Tile = { key: 'sale', icon: Building2, label: 'נכסים למכירה', hint: 'כל הנכסים למכירה במשרד', to: '/clients/sellers?view=properties', color: 'text-success', count: c?.sellers };
  const rentProps: Tile = { key: 'rent', icon: KeyRound, label: 'נכסים להשכרה', hint: 'כל הנכסים להשכרה במשרד', to: '/clients/landlords?view=properties', color: 'text-sale', count: c?.landlords };
  const foundProps: Tile = { key: 'found', icon: Search, label: 'נכסים שמצאתי', hint: 'מודעות שייבאת מיד2 בלי בעלים: דירות שראית או ששמרת עבור קונים', to: '/properties', color: 'text-primary', count: found };
  const buyers: Tile = { key: 'buyers', icon: UserSearch, label: 'קונים', hint: 'לקוחות שמחפשים לקנות', to: '/clients/buyers', color: 'text-deal-blue', count: c?.buyers };
  const sellers: Tile = { key: 'sellers', icon: Home, label: 'מוכרים', hint: 'בעלי נכסים למכירה', to: '/clients/sellers?view=clients', color: 'text-success', count: c?.sellerClients };
  const renters: Tile = { key: 'renters', icon: Users, label: 'שוכרים', hint: 'לקוחות שמחפשים לשכור', to: '/clients/renters', color: 'text-sale', count: c?.renters };
  const landlords: Tile = { key: 'landlords', icon: UserRound, label: 'משכירים', hint: 'בעלי נכסים להשכרה', to: '/clients/landlords?view=clients', color: 'text-warning', count: c?.landlordClients };

  // Until the counts arrive every tile shows, so nothing jumps in later.
  const loaded = !!c;
  const rentQuiet = loaded && !c.landlords && !c.renters && !c.landlordClients;
  const foundQuiet = loaded && found === 0;

  const propertyTiles = [saleProps, ...(rentQuiet ? [] : [rentProps]), ...(foundQuiet ? [] : [foundProps])];
  const propertyQuiet = [...(rentQuiet ? [{ label: 'נכסים להשכרה', tiles: [rentProps] }] : []), ...(foundQuiet ? [{ label: 'נכסים שמצאתי', tiles: [foundProps] }] : [])];
  const clientTiles = [buyers, sellers, ...(rentQuiet ? [] : [renters, landlords])];
  const clientQuiet = rentQuiet ? [{ label: 'שוכרים ומשכירים', tiles: [renters, landlords] }] : [];

  const small: Tile[] = [
    { key: 'tasks', icon: Bell, label: 'מטלות', hint: 'מטלות פתוחות', to: '/command-center?tab=tasks&filter=open', color: 'text-[hsl(var(--tasks-purple))]', count: tasks },
    { key: 'chats', icon: MessageSquare, label: 'צ׳אטים', hint: 'שיחות', to: '/inbox', color: 'text-[hsl(var(--nav-chats))]', count: c?.chats },
    { key: 'campaigns', icon: Megaphone, label: 'קמפיינים', hint: 'קמפיינים', to: '/campaigns', color: 'text-[hsl(var(--nav-posts))]', count: c?.campaigns },
    { key: 'credits', icon: Wallet, label: 'קרדיטים', hint: 'יתרת קרדיטים', to: '/wallet', color: 'text-success', count: credits },
  ];

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Group title="נכסים" tiles={propertyTiles} quiet={propertyQuiet} onOpen={open} />
        <Group title="לקוחות" tiles={clientTiles} quiet={clientQuiet} onOpen={open} />
      </div>
      <div className="grid grid-cols-4 gap-2">
        {small.map(({ key, icon: Icon, label, hint, to, color, count }) => (
          <button key={key} type="button" onClick={() => open(to)} title={hint} className="flex min-w-0 items-center justify-center gap-1.5 rounded-xl bg-background/90 px-2 py-2 text-foreground shadow-sm transition hover:bg-background">
            <Icon className={`h-5 w-5 shrink-0 ${color}`} strokeWidth={1.8} />
            <span className={`text-base font-extrabold tabular-nums ${color}`}>{fmt(count)}</span>
            <span className="hidden truncate text-xs font-bold sm:inline">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
