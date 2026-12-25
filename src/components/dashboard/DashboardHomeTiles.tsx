import { useState, type ComponentType, useEffect } from 'react';
import { Bell, ChevronDown, Megaphone, MessageSquare, Wallet, Activity } from 'lucide-react';
import { ENTITY_ICONS } from '@/lib/entityIcons';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { useNavigate } from '@/lib/router-compat';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';

type Tile = { key: string; icon: ComponentType<{ className?: string; strokeWidth?: number }>; label: string; hint: string; to: string; color: string; count: number | undefined };

const fmt = (n: number | undefined) => (n === undefined ? '·' : n.toLocaleString('he-IL'));

function BigTile({ tile, onOpen }: { tile: Tile; onOpen: (to: string) => void }) {
  const Icon = tile.icon;
  return (
    <button type="button" onClick={() => onOpen(tile.to)} title={tile.hint}
      className="group flex min-w-0 flex-col items-center gap-1 rounded-2xl border border-border/70 bg-background px-1 pb-2.5 pt-3 sm:gap-1.5 sm:px-2 sm:pb-3 sm:pt-4 text-foreground shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Icon className={`h-6 w-6 sm:h-8 sm:w-8 ${tile.color}`} strokeWidth={1.8} />
      <span className={`text-xl font-extrabold leading-none tabular-nums sm:text-2xl ${tile.color}`}>{fmt(tile.count)}</span>
      <span className="max-w-full truncate text-xs font-bold sm:text-sm">{tile.label}</span>
    </button>
  );
}

/** A quiet group: one small chip instead of a row of zero tiles; a tap opens the group. */
function QuietChip({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="inline-flex h-8 items-center gap-1 rounded-full border border-border/70 bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted">
      {label} <span className="tabular-nums text-muted-foreground">0</span><ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
    </button>
  );
}

function Group({ title, entity, tiles, quiet, onOpen }: { title: string; entity: 'clients' | 'properties'; tiles: Tile[]; quiet: { label: string; tiles: Tile[] }[]; onOpen: (to: string) => void }) {
  const [opened, setOpened] = useState<string[]>([]);
  const shown = [...tiles, ...quiet.filter(q => opened.includes(q.label)).flatMap(q => q.tiles)];
  const chips = quiet.filter(q => !opened.includes(q.label));
  return (
    <section aria-label={title} className="min-w-0 space-y-2">
      {/* Centred on the screen, in the side menu's colours: properties green, clients orange. */}
      <h2 className={`flex items-center justify-center gap-1.5 text-center text-base font-bold ${entity === 'properties' ? 'text-[hsl(var(--success))]' : 'text-[hsl(var(--sale))]'}`}>{(() => { const E = ENTITY_ICONS[entity].icon; return <E className="h-5 w-5" aria-hidden />; })()}{title}</h2>
      <div className={`grid gap-1.5 sm:gap-2 ${shown.length >= 4 ? 'grid-cols-4' : shown.length === 3 ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-4'}`}>
        {shown.map(tile => <BigTile key={tile.key} tile={tile} onOpen={onOpen} />)}
      </div>
      {chips.length > 0 && <div className="flex flex-wrap justify-center gap-1.5">{chips.map(q => <QuietChip key={q.label} label={q.label} onOpen={() => setOpened(v => [...v, q.label])} />)}</div>}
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
  const found = c?.foundListings;
  const open = (to: string) => navigate(to);

  const saleProps: Tile = { key: 'sale', icon: ENTITY_ICONS.saleProperties.icon, label: 'נכסים למכירה', hint: 'כל הנכסים למכירה במשרד', to: '/clients/sellers?view=properties', color: ENTITY_ICONS.saleProperties.color, count: c?.sellers };
  const rentProps: Tile = { key: 'rent', icon: ENTITY_ICONS.rentProperties.icon, label: 'נכסים להשכרה', hint: 'כל הנכסים להשכרה במשרד', to: '/clients/landlords?view=properties', color: ENTITY_ICONS.rentProperties.color, count: c?.landlords };
  const foundProps: Tile = { key: 'found', icon: ENTITY_ICONS.foundProperties.icon, label: 'נכסים שמצאתי', hint: 'מודעות שייבאת מיד2 בלי בעלים: דירות שראית או ששמרת עבור קונים', to: '/properties/found', color: ENTITY_ICONS.foundProperties.color, count: found };
  const buyers: Tile = { key: 'buyers', icon: ENTITY_ICONS.buyers.icon, label: 'קונים', hint: 'לקוחות שמחפשים לקנות', to: '/clients/buyers', color: ENTITY_ICONS.buyers.color, count: c?.buyers };
  const sellers: Tile = { key: 'sellers', icon: ENTITY_ICONS.sellers.icon, label: 'מוכרים', hint: 'בעלי נכסים למכירה', to: '/clients/sellers?view=clients', color: ENTITY_ICONS.sellers.color, count: c?.sellerClients };
  const renters: Tile = { key: 'renters', icon: ENTITY_ICONS.renters.icon, label: 'שוכרים', hint: 'לקוחות שמחפשים לשכור', to: '/clients/renters', color: ENTITY_ICONS.renters.color, count: c?.renters };
  const landlords: Tile = { key: 'landlords', icon: ENTITY_ICONS.landlords.icon, label: 'משכירים', hint: 'בעלי נכסים להשכרה', to: '/clients/landlords?view=clients', color: ENTITY_ICONS.landlords.color, count: c?.landlordClients };

  // Until the counts arrive every tile shows, so nothing jumps in later.
  const loaded = !!c;
  // Rent properties, renters and landlords always show as full tiles, even at zero (no folded labels).
  const rentQuiet = false;
  // Found listings appear only when there are some, and never in the demo workspace.
  const inDemo = !!usePublicWorkspace() || (typeof window !== 'undefined' && window.location.pathname.startsWith('/demo'));
  const foundQuiet = inDemo || (loaded && found === 0);

  const propertyTiles = [saleProps, ...(rentQuiet ? [] : [rentProps]), ...(foundQuiet ? [] : [foundProps])];
  const propertyQuiet = [...(rentQuiet ? [{ label: 'נכסים להשכרה', tiles: [rentProps] }] : []), ];
  const clientTiles = [buyers, sellers, ...(rentQuiet ? [] : [renters, landlords])];
  const clientQuiet = rentQuiet ? [{ label: 'שוכרים ומשכירים', tiles: [renters, landlords] }] : [];

  const small: Tile[] = [
    { key: 'tasks', icon: Bell, label: 'מטלות', hint: 'מטלות פתוחות', to: '/command-center?tab=tasks&filter=open', color: 'text-[hsl(var(--tasks-purple))]', count: tasks },
    { key: 'chats', icon: MessageSquare, label: 'צ׳אטים', hint: 'שיחות', to: '/inbox', color: 'text-[hsl(var(--nav-chats))]', count: c?.chats },
    { key: 'campaigns', icon: Megaphone, label: 'קמפיינים', hint: 'קמפיינים', to: '/campaigns', color: 'text-[hsl(var(--nav-posts))]', count: c?.campaigns },
    { key: 'credits', icon: Wallet, label: 'קרדיטים', hint: 'יתרת קרדיטים', to: '/wallet', color: 'text-success', count: credits },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Group title="נכסים" entity="properties" tiles={propertyTiles} quiet={propertyQuiet} onOpen={open} />
        <Group title="לקוחות" entity="clients" tiles={clientTiles} quiet={clientQuiet} onOpen={open} />
      </div>
      <section aria-label="פעילות" className="space-y-2">
      <h2 className="flex items-center justify-center gap-1.5 text-center text-base font-bold text-destructive"><Activity className="h-5 w-5" aria-hidden />פעילות</h2>
      <div className="grid grid-cols-4 gap-2">
        {small.map(({ key, icon: Icon, label, hint, to, color, count }) => (
          <button key={key} type="button" onClick={() => open(to)} title={hint} className="flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-border/70 bg-background px-1 pb-1.5 pt-2 text-foreground shadow-sm transition hover:bg-background">
            {/* Icon and number on one line, the name under them on every screen. */}
            <span className="flex items-center justify-center gap-1.5">
              <Icon className={`h-5 w-5 shrink-0 ${color}`} strokeWidth={1.8} />
              <span className={`text-base font-extrabold tabular-nums ${color}`}>{fmt(count)}</span>
            </span>
            <span className="max-w-full truncate text-xs font-bold">{label}</span>
          </button>
        ))}
      </div>
      </section>
      <ScrollHint />
    </div>
  );
}

/** A thin down chevron at the bottom centre while the page sits at its top: there is more below. */
function ScrollHint() {
  const [top, setTop] = useState(true);
  useEffect(() => {
    const check = () => setTop(window.scrollY < 8 && document.documentElement.scrollHeight > window.innerHeight + 40);
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => { window.removeEventListener('scroll', check); window.removeEventListener('resize', check); };
  }, []);
  if (!top) return null;
  return (
    <button type="button" aria-label="גלילה למטה" onClick={() => window.scrollBy({ top: Math.round(window.innerHeight * 0.7), behavior: 'smooth' })}
      className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full p-1 text-muted-foreground/80">
      <ChevronDown className="dashboard-scroll-hint h-8 w-8" strokeWidth={1.75} aria-hidden />
    </button>
  );
}
