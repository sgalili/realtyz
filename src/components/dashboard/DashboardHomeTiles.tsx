import { useRef, useState, type ComponentType, useEffect, type ReactNode } from 'react';
import { Bell, ChevronDown, Megaphone, MessageSquare } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { ENTITY_ICONS } from '@/lib/entityIcons';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { useNavigate } from '@/lib/router-compat';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useWorkspaceFeatures } from '@/hooks/useWorkspaceFeatures';
import { useUserRole } from '@/hooks/useUserRole';
import { TERMINAL_LISTING_STATUSES } from '@/lib/publicationSettings';

/**
 * In the platform's own workspace (super admin only) the property tiles count every property imported
 * for every broker on the platform, not the workspace's own: that workspace manages brokers, never sellers.
 */
function usePlatformPropertyCounts(enabled: boolean) {
  return useQuery({
    queryKey: ['platform-property-counts'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const count = async (deal: 'sale' | 'rent') => {
        const { count: n } = await (supabase.from('listings') as any).select('id', { count: 'exact', head: true })
          .eq('deal_type', deal).is('canonical_duplicate_of', null).not('status', 'in', `(${TERMINAL_LISTING_STATUSES.join(',')})`);
        return n ?? 0;
      };
      const [sale, rent] = await Promise.all([count('sale'), count('rent')]);
      return { sale, rent };
    },
  });
}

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
      {/* No group titles: the tiles speak for themselves (the name stays for screen readers). */}
      <h2 className="sr-only">{title}</h2>
      <div className={`grid gap-1.5 sm:gap-2 ${shown.length >= 4 ? 'grid-cols-4' : shown.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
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
export function DashboardHomeTiles({ tasks, panels }: { tasks: number | undefined; credits?: number | undefined; panels?: Partial<Record<'tasks' | 'chats' | 'campaigns' | 'credits' | 'signatures', ReactNode>> }) {
  const [active, setActive] = useState<string | null>(null);
  const navigate = useNavigate();
  const { data: c } = useSidebarCounts();
  const { isRitaWorkspace } = useWorkspaceFeatures();
  const { isSuperAdmin } = useUserRole();
  const platformView = isRitaWorkspace && isSuperAdmin;
  const platform = usePlatformPropertyCounts(platformView).data;
  const found = c?.foundListings;
  const open = (to: string) => navigate(to);

  const saleProps: Tile = { key: 'sale', icon: ENTITY_ICONS.saleProperties.icon, label: 'נכסים למכירה', hint: 'כל הנכסים למכירה במשרד', to: '/clients/all?view=properties&deal=sale', color: ENTITY_ICONS.saleProperties.color, count: platformView ? platform?.sale : c?.sellers };
  const rentProps: Tile = { key: 'rent', icon: ENTITY_ICONS.rentProperties.icon, label: 'נכסים להשכרה', hint: 'כל הנכסים להשכרה במשרד', to: '/clients/all?view=properties&deal=rent', color: ENTITY_ICONS.rentProperties.color, count: platformView ? platform?.rent : c?.landlords };
  const foundProps: Tile = { key: 'found', icon: ENTITY_ICONS.foundProperties.icon, label: 'נכסים שמצאתי', hint: 'מודעות שייבאת מיד2 בלי בעלים: דירות שראית או ששמרת עבור קונים', to: '/clients/all?view=properties&deal=found', color: ENTITY_ICONS.foundProperties.color, count: found };
  const buyers: Tile = { key: 'buyers', icon: ENTITY_ICONS.buyers.icon, label: 'קונים', hint: 'לקוחות שמחפשים לקנות', to: '/clients/all?kind=buyer', color: ENTITY_ICONS.buyers.color, count: c?.buyers };
  const sellers: Tile = { key: 'sellers', icon: ENTITY_ICONS.sellers.icon, label: 'מוכרים', hint: 'בעלי נכסים למכירה', to: '/clients/all?kind=seller', color: ENTITY_ICONS.sellers.color, count: c?.sellerClients };
  const renters: Tile = { key: 'renters', icon: ENTITY_ICONS.renters.icon, label: 'שוכרים', hint: 'לקוחות שמחפשים לשכור', to: '/clients/all?kind=renter', color: ENTITY_ICONS.renters.color, count: c?.renters };
  const landlords: Tile = { key: 'landlords', icon: ENTITY_ICONS.landlords.icon, label: 'משכירים', hint: 'בעלי נכסים להשכרה', to: '/clients/all?kind=landlord', color: ENTITY_ICONS.landlords.color, count: c?.landlordClients };

  // Until the counts arrive every tile shows, so nothing jumps in later.
  const loaded = !!c;
  // Rent properties, renters and landlords always show as full tiles, even at zero (no folded labels).
  const rentQuiet = false;
  // Found listings always sit beside the sale and rent tiles.
  const inDemo = !!usePublicWorkspace() || (typeof window !== 'undefined' && window.location.pathname.startsWith('/demo'));
  const foundQuiet = false;

  const propertyTiles = [saleProps, ...(rentQuiet ? [] : [rentProps]), ...(foundQuiet ? [] : [foundProps])];
  const propertyQuiet = [...(rentQuiet ? [{ label: 'נכסים להשכרה', tiles: [rentProps] }] : []), ];
  // Right to left: sellers, buyers, landlords, renters.
  const clientTiles = [sellers, buyers, ...(rentQuiet ? [] : [landlords, renters])];
  const clientQuiet = rentQuiet ? [{ label: 'שוכרים ומשכירים', tiles: [renters, landlords] }] : [];

  const small: (Tile & { stroke: string })[] = [
    { key: 'tasks', icon: Bell, label: 'מטלות', hint: 'מטלות פתוחות', to: '/command-center?tab=tasks&filter=open', color: 'text-[hsl(var(--tasks-purple))]', stroke: 'hsl(var(--tasks-purple))', count: tasks },
    { key: 'chats', icon: MessageSquare, label: 'צ׳אטים', hint: 'שיחות', to: '/inbox', color: 'text-[hsl(var(--nav-chats))]', stroke: 'hsl(var(--nav-chats))', count: c?.chats },
    { key: 'campaigns', icon: Megaphone, label: 'קמפיינים', hint: 'קמפיינים', to: '/campaigns', color: 'text-[hsl(var(--nav-posts))]', stroke: 'hsl(var(--nav-posts))', count: c?.campaigns },
    // Signatures took the credits tile: the balance now sits in the hero beside the title and opens the same panel.
    { key: 'signatures', icon: HandSignature, label: 'חתימות', hint: 'חתימות דיגיטליות', to: '/signatures', color: 'text-[hsl(var(--signature))]', stroke: 'hsl(var(--signature))', count: c?.signatures },
  ];
  // The hero's wallet opens (or closes) the credits panel under the tiles.
  useEffect(() => {
    const toggle = () => setActive(v => (v === 'credits' ? null : 'credits'));
    window.addEventListener('dashboard:toggle-credits', toggle);
    return () => window.removeEventListener('dashboard:toggle-credits', toggle);
  }, []);
  useEffect(() => { window.dispatchEvent(new CustomEvent('dashboard:credits-open', { detail: active === 'credits' })); }, [active]);
  const panel = active ? panels?.[active as keyof typeof panels] : null;
  // An open panel: the page scrolls so the four tiles sit at the top of the screen, and the panel fills the rest, down to Rita's bottom bar.
  const tilesRef = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState<number | null>(null);
  useEffect(() => {
    if (!active || !panel) { setPanelHeight(null); return; }
    const tiles = tilesRef.current;
    if (!tiles) return;
    let scroller: HTMLElement | null = tiles.parentElement;
    while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
    const fit = (move: boolean) => {
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const dock = document.querySelector<HTMLElement>('[data-dashboard-rita-dock]');
      const bottom = dock && dock.offsetParent !== null ? dock.getBoundingClientRect().top : window.innerHeight;
      const tilesBox = tiles.getBoundingClientRect();
      setPanelHeight(Math.max(240, Math.floor(bottom - top - tilesBox.height - 28)));
      if (move) {
        const delta = tilesBox.top - top - 6;
        if (scroller) scroller.scrollBy({ top: delta, behavior: 'smooth' }); else window.scrollBy({ top: delta, behavior: 'smooth' });
      }
    };
    const frame = requestAnimationFrame(() => fit(true));
    const onResize = () => fit(false);
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', onResize); };
  }, [active, !!panel]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeTile = active === 'credits' ? { stroke: 'hsl(var(--success))' } : small.find(t => t.key === active);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Group title="נכסים" entity="properties" tiles={propertyTiles} quiet={propertyQuiet} onOpen={open} />
        <Group title="לקוחות" entity="clients" tiles={clientTiles} quiet={clientQuiet} onOpen={open} />
      </div>
      <section aria-label="פעילות" className="space-y-2">
      <h2 className="sr-only">פעילות</h2>
      <div ref={tilesRef} className="grid grid-cols-4 gap-2">
        {small.map(({ key, icon: Icon, label, hint, to, color, stroke, count }) => {
          const selected = active === key;
          return (
          <div key={key} className="flex min-w-0 flex-col items-center">
          {/* A tile with a panel opens it below; the same thin frame turns the tile's colour and an arrow points down to it. */}
          <button type="button" aria-expanded={panels?.[key as keyof typeof panels] ? selected : undefined}
            onClick={() => panels?.[key as keyof typeof panels] ? setActive(selected ? null : key) : open(to)} title={hint}
            className="flex w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-border/70 bg-background px-1 pb-1.5 pt-2 text-foreground shadow-sm transition hover:bg-background"
            style={selected ? { borderColor: stroke } : undefined}>
            <span className="flex items-center justify-center gap-1.5">
              <Icon className={`h-5 w-5 shrink-0 ${color}`} strokeWidth={1.8} />
              <span className={`text-base font-extrabold tabular-nums ${color}`}>{fmt(count)}</span>
            </span>
            <span className="max-w-full truncate text-xs font-bold">{label}</span>
          </button>
          {selected && <ChevronDown className="-mb-1 mt-0.5 h-5 w-5" style={{ color: stroke }} aria-hidden />}
          </div>
          );
        })}
      </div>
      {panel && activeTile && (
        <div key={active} className="overflow-y-auto overscroll-contain rounded-2xl border bg-background p-3 text-start motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 duration-300"
          style={{ borderColor: activeTile.stroke, ...(panelHeight ? { maxHeight: panelHeight, ['--dashboard-panel-h' as string]: `${panelHeight}px` } : {}) }}>
          {panel}
        </div>
      )}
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
