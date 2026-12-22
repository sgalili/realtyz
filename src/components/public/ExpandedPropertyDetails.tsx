import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';
import { cloneElement, isValidElement, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { fmtILS } from '@/lib/formatCurrency';
import type { LucideIcon } from 'lucide-react';
import {
  X, Accessibility, Armchair, BadgeCheck, Banknote, Bath, Building, Building2, Bus, CalendarDays, Car, CarFront,
  CheckCircle2, Compass, DoorOpen, Dog, Fence, Flame, GraduationCap, Home, Layers, Loader2, MapPin, Maximize2,
  Navigation, Package, Receipt, Ruler, School, ShieldCheck, Snowflake, Sparkles, Store, Trees, Utensils, Wallet, Wrench,
  ChevronUp,
} from 'lucide-react';
import { normalizeListing } from '@/pages/PublicListingPage';
import BrokerAttribution from '@/components/properties/BrokerAttribution';
import PropertyCommissionIcons, { type RewardFacts } from './PropertyCommissionIcons';
import { useListingFavorites } from '@/hooks/useListingFavorites';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from '@/lib/router-compat';
import { useWorkspace } from '@/hooks/useWorkspace';
import { isUnavailableListingError } from '@/lib/publicListingLookup';
import PropertyGallerySlider from './PropertyGallerySlider';
import PropertyContactActions from './PropertyContactActions';
import { ProfileAssetMenu } from '@/components/community/ProfileAssetActions';
import { ritaPropertyPremsg } from '@/lib/ritaPremsg';
import type { LeadContactOptions } from '@/lib/leadTiers';

type Raw = Record<string, unknown>;
type Spec = { icon: LucideIcon; label: string; value: string };

const asObj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const hebrew = (v: unknown) => (typeof v === 'string' && /[\u0590-\u05FF]/.test(v) ? v.trim() : '');
const dateHe = (v: unknown) => {
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};
const ils = (n: number) => fmtILS(n);

const AMENITIES: Array<[string, string, LucideIcon]> = [
  ['includeElevator', 'מעלית', Building],
  ['includeParking', 'חניה', Car],
  ['includeSecurityRoom', 'ממ״ד', ShieldCheck],
  ['includeFloorShelter', 'מקלט קומתי', ShieldCheck],
  ['includeBuildingShelter', 'מקלט בבניין', ShieldCheck],
  ['includeBalcony', 'מרפסת', DoorOpen],
  ['includeWarehouse', 'מחסן', Package],
  ['includeAirconditioner', 'מיזוג אוויר', Snowflake],
  ['includeBoiler', 'דוד שמש', Flame],
  ['includeFurniture', 'מרוהט', Armchair],
  ['includeBars', 'סורגים', Fence],
  ['includeRavBariach', 'דלת רב בריח', ShieldCheck],
  ['includeTornado', 'מזגן טורנדו', Snowflake],
  ['isHandicapped', 'גישה לנכים', Accessibility],
  ['isRenovated', 'משופץ', Wrench],
  ['isKitchenKosher', 'מטבח כשר', Utensils],
  ['isPetsAllowed', 'מותר בעלי חיים', Dog],
  ['isPillarBuilding', 'בניין על עמודים', Building2],
];

function perkIcon(text: string): LucideIcon {
  if (/גן|גני|ילדים/.test(text)) return Sparkles;
  if (/ספר|חינוך|תיכון|אוניברסיט|מכלל/.test(text)) return GraduationCap;
  if (/אוטובוס|רכבת|תחבור|כביש|קו |נתיב/.test(text)) return Bus;
  if (/פארק|גינ|ים|חוף|טבע|שביל/.test(text)) return Trees;
  if (/קניון|מסחר|חנו|מרכז/.test(text)) return Store;
  if (/חני/.test(text)) return CarFront;
  return MapPin;
}

function perkGroup(text: string): 'edu' | 'transport' | 'other' {
  if (/גן|גני|ספר|חינוך|תיכון|אוניברסיט|מכלל/.test(text)) return 'edu';
  if (/אוטובוס|רכבת|תחבור|כביש|נתיב/.test(text)) return 'transport';
  return 'other';
}

export default function ExpandedPropertyDetails({ idOrSlug, isFav = false, onFavorite, onClose, onContactContext, actions, gallery, hideRewards = false, rewardFacts, headline, onCollapse, collapseInTitle = false, toolbar, titlePrice, underToolbar }: { /** Shown right under the tools row, above the gallery (assigning a found property to clients). */ underToolbar?: ReactNode; /** The price at the end of the title's last line. */ titlePrice?: ReactNode; idOrSlug: string; /** The owner's frozen tools row (like the client card): it opens panels below itself and the card dims meanwhile. */ toolbar?: (control: { onPanelChange: (open: boolean) => void; closeSignal: number }) => ReactNode; /** The row title above already holds the X, so the headline takes its place at the end. */ collapseInTitle?: boolean; /** Replaces the title when the row above already shows it (the price, for example). */ headline?: ReactNode; /** A clear collapse button at the top of the open card. */ onCollapse?: () => void; hideRewards?: boolean; isFav?: boolean; onFavorite?: () => void; onClose?: () => void; onContactContext?: (context: { options: LeadContactOptions | null; premsg: string }) => void; actions?: ReactNode; gallery?: ReactNode; rewardFacts?: RewardFacts }) {
  const { user } = useAuth();
  const { activeWorkspaceId, loading: workspaceLoading } = useWorkspace();
  const navigate = useNavigate();
  const favorites = useListingFavorites();
  const [toolOpen, setToolOpen] = useState(false);
  const [closeSignal, setCloseSignal] = useState(0);
  useEffect(() => { void (supabase as any).rpc('track_listing_view', { _id_or_slug: idOrSlug }); }, [idOrSlug]);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['public-listing-expanded', idOrSlug, user?.id, activeWorkspaceId],
    enabled: (!user || !workspaceLoading) && !idOrSlug.includes(':'),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: payload, error } = await supabase.functions.invoke(`public-listing-view?id=${encodeURIComponent(idOrSlug)}`, { method: 'GET' });
      if (isUnavailableListingError(error)) return null;
      if (error) throw error;
      if (!payload?.property) return null;
      return { listing: normalizeListing(payload.property, payload.attribution), raw: payload.property as Raw };
    },
  });

  useEffect(() => {
    if (!data || !onContactContext) return;
    const rawOptions = data.raw['contact_options'];
    onContactContext({
      options: rawOptions && typeof rawOptions === 'object' && !Array.isArray(rawOptions) ? rawOptions as LeadContactOptions : null,
      premsg: ritaPropertyPremsg(data.raw),
    });
  }, [data, onContactContext]);

  const listingId = (data?.raw?.id as string | undefined) ?? null;
  const favorite = onFavorite ? isFav : !!listingId && favorites.isFavorite(listingId);
  const toggleFavorite = () => {
    if (onFavorite) { onFavorite(); return; }
    if (!user) { navigate('/auth'); return; }
    if (listingId) void favorites.toggleFavorite(listingId);
  };
  const hasPerks = Array.isArray(asObj(data?.raw?.area_perks).perks) && (asObj(data?.raw?.area_perks).perks as unknown[]).length > 0;
  useEffect(() => {
    if (!listingId || hasPerks) return;
    const key = `realtyz:perks-req:${listingId}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    void supabase.functions.invoke('neighborhood-perks', { body: { listing_id: listingId } }).then(({ data: r }) => {
      if ((r as any)?.area_perks) void refetch();
    });
  }, [listingId, hasPerks]);
  if (isLoading) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!data) return <div role="status" className="space-y-3 py-6 text-center"><p className="font-semibold">לא ניתן להציג את פרטי הנכס</p><p className="text-sm text-muted-foreground">המודעה אינה זמינה כרגע או שהקישור אינו עדכני.</p><div className="flex justify-center gap-2"><Button type="button" variant="outline" onClick={() => void refetch()}>ניסיון נוסף</Button>{onClose && <Button type="button" variant="ghost" size="icon" aria-label="סגירת פרטי הנכס" onClick={onClose}><X className="h-4 w-4" /></Button>}</div></div>;
  const { listing, raw } = data;
  const f0 = asObj(raw.features);
  // Map the publisher's own fields (manual ads) onto the same display keys Yad2 imports use.
  const own: Raw = {};
  const put = (k: string, v: unknown) => { if (v !== undefined && v !== null && v !== '') own[k] = v; };
  put('text', f0.property_type); put('buildingTopFloor', f0.total_floors); put('propertyCondition', f0.condition);
  put('arnona', f0.arnona); put('vaadBayit', f0.vaad_bayit); put('squareMeterBuild', f0.built_sqm); put('squareMeterGarden', f0.garden_sqm);
  put('entranceDate', f0.entry_date); put('airDirections', f0.air_directions);
  if (f0.elevator === true || raw.elevator === true) own.includeElevator = true;
  if (f0.parking === true || raw.parking === true) own.includeParking = true;
  if (f0.balcony === true) own.includeBalcony = true;
  if (f0.open_view === true) own.openView = true;
  const a: Raw = { ...own, ...asObj(raw.additional_details), ...asObj(raw.attributes) };

  const rooms = num(a.roomsCount) ?? num(raw.rooms);
  const total = num(a.squareMeter) ?? num(raw.sqm);
  const built = num(a.squareMeterBuild);
  const garden = num(a.squareMeterGarden);
  const floorRaw = a.floor ?? raw.floor;
  const floorN = Number(floorRaw);
  const topFloor = num(a.buildingTopFloor) ?? num(a.totalFloors) ?? num(a.floors_in_building);
  const floor = floorRaw !== undefined && floorRaw !== null && floorRaw !== '' && Number.isFinite(floorN)
    ? `${floorN === 0 ? 'קרקע' : floorN}${topFloor ? ` מתוך ${topFloor}` : ''}` : '';
  const parkingCount = num(a.parkingSpacesCount);
  const payments = num(a.paymentsCount);
  const arnona = num(a.arnona);
  const vaad = num(a.vaadBayit);
  const entrance = a.isImmediateEntrance === true ? 'מיידית' : dateHe(a.entranceDate ?? raw.available_from);

  const specs = ([
    { icon: Home, label: 'סוג נכס', value: hebrew(a.text) || hebrew(raw.property_type) },
    rooms && { icon: DoorOpen, label: 'חדרים', value: String(rooms) },
    total && { icon: Maximize2, label: 'שטח כולל', value: `${total} מ״ר` },
    built && { icon: Ruler, label: 'שטח בנוי', value: `${built} מ״ר` },
    garden && { icon: Trees, label: 'שטח גינה', value: `${garden} מ״ר` },
    floor && { icon: Layers, label: 'קומה', value: floor },
    entrance && { icon: CalendarDays, label: 'כניסה', value: a.isEnterDateFlexible === true ? `${entrance} (גמיש)` : entrance },
    parkingCount && { icon: Car, label: 'מקומות חניה', value: String(parkingCount) },
    a.includeParking !== undefined && { icon: CarFront, label: 'חניה כלולה', value: a.includeParking ? 'כן' : 'לא' },
    num(a.balconiesCount) && { icon: DoorOpen, label: 'מרפסות', value: String(num(a.balconiesCount)) },
    arnona && { icon: Receipt, label: 'ארנונה', value: `${ils(arnona)} לחודשיים` },
    vaad && { icon: Wallet, label: 'ועד בית', value: `${ils(vaad)} לחודש` },
    payments && { icon: Banknote, label: 'תשלומים', value: String(payments) },
    hebrew(a.airDirections) && { icon: Compass, label: 'כיווני אוויר', value: hebrew(a.airDirections) },
    a.openView === true && { icon: Sparkles, label: 'נוף', value: 'נוף פתוח' },
    hebrew(a.propertyCondition) && { icon: BadgeCheck, label: 'מצב הנכס', value: hebrew(a.propertyCondition) },
    num(a.shelterDistance) && { icon: ShieldCheck, label: 'מרחק למקלט', value: `${num(a.shelterDistance)} מ׳` },
  ].filter((s) => s && (s as Spec).value && !['חדרים', 'שטח כולל', 'קומה'].includes((s as Spec).label)) as Spec[]);

  const amenities = AMENITIES.filter(([key]) => a[key] === true).map(([, label, icon]) => ({ label, icon }));
  const features = asObj(raw.features);
  const tags = Array.from(new Set([
    ...Object.entries(features).filter(([k, v]) => /[\u0590-\u05FF]/.test(k) && v !== false && !/^\d/.test(k)).map(([k]) => k.trim()),
    ...(Array.isArray(a.tags) ? (a.tags as unknown[]).map(hebrew).filter(Boolean) : []),
  ])).filter((t) => !amenities.some((am) => am.label === t));

  const perksObj = asObj(raw.area_perks);
  const oneLiner = hebrew(perksObj.one_liner_he);
  const perks = (Array.isArray(perksObj.perks) ? perksObj.perks : []).map(hebrew).filter(Boolean) as string[];
  const perkSections = [
    { title: 'חינוך', icon: School, items: perks.filter((p) => perkGroup(p) === 'edu') },
    { title: 'תחבורה', icon: Bus, items: perks.filter((p) => perkGroup(p) === 'transport') },
    { title: 'יתרונות הסביבה', icon: Compass, items: perks.filter((p) => perkGroup(p) === 'other') },
  ].filter((s) => s.items.length);

  // Once the broker edited the description, it wins over the longer text the import brought.
  const editedDesc = !!asObj(raw.source_metadata).description_edited_at;
  const rawDesc = !editedDesc && hebrew(a.description) && hebrew(a.description).length > listing.description.length ? hebrew(a.description) : listing.description;
  const titleStr = typeof raw.property_title === 'string' ? raw.property_title.trim() : '';
  const descTrim = (rawDesc || '').trim();
  const isStub = !descTrim || descTrim.length < 40 && /^[^\n]*\s·\s[^\n]*$/.test(descTrim);
  const description = !isStub && descTrim !== titleStr && descTrim !== listing.title ? descTrim : '';
  const hasCoords = listing.latitude !== null && listing.longitude !== null;
  const mapQuery = hasCoords ? `${listing.latitude},${listing.longitude}` : listing.addressForMap;
  const wazeUrl = hasCoords
    ? `https://waze.com/ul?ll=${listing.latitude},${listing.longitude}&navigate=yes`
    : `https://waze.com/ul?q=${encodeURIComponent(mapQuery)}&navigate=yes`;
  const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery)}`;
  const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&hl=iw&z=16&output=embed`;

  const galleryEl = isValidElement(gallery) ? cloneElement(gallery as ReactElement<{ overlay?: ReactNode; share?: ReactNode }>, { overlay: undefined, share: undefined }) : gallery ?? <PropertyGallerySlider key={listing.id} photos={listing.photos} alt={listing.title} />;

  return (
    <div dir="rtl" className="min-w-0 max-w-full space-y-5 text-base [container-type:inline-size]">
      {!(collapseInTitle && headline === null) && <div className={`transition-opacity duration-500 ${toolOpen ? 'opacity-35' : ''}`}>
        <div data-expanded-title-row className="flex min-w-0 items-start gap-2">
    {/* With a collapse control: the menu on the start side, the price, and a plain X at the end. */}
    {onCollapse && !toolbar && <div className="-ms-1 flex shrink-0 items-center" onClick={event => event.stopPropagation()}>{actions ?? (listing.id && <ProfileAssetMenu card={{ id: listing.id }} title={listing.title} isOwner={false} isFav={favorite} onFavorite={toggleFavorite} />)}</div>}
    {headline !== undefined ? <div className={collapseInTitle ? 'flex min-w-0 flex-1 justify-end' : 'min-w-0 flex-1'}>{headline}</div> : <div className="flex min-w-0 flex-1 items-end gap-2"><h2 className="min-w-0 flex-1 break-words text-base font-bold">{listing.title}</h2>{titlePrice && !onClose && <span className="shrink-0">{titlePrice}</span>}</div>}
    <div className="flex shrink-0 items-center gap-1" onClick={event => event.stopPropagation()}>
      {onCollapse && !collapseInTitle && <Button type="button" variant="ghost" size="icon" onClick={onCollapse} aria-label="סגירת הכרטיסייה" title="סגירה" className="h-9 w-9 [&_svg]:!size-6"><X /></Button>}
      {onClose && <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="סגירת פרטי הנכס" title="סגירה"><X className="h-5 w-5" /></Button>}
      {!onCollapse && !toolbar && (actions ?? (listing.id && <ProfileAssetMenu card={{ id: listing.id }} title={listing.title} isOwner={false} isFav={favorite} onFavorite={toggleFavorite} />))}
    </div>
  </div>
  {/* With an X at the end, the price sits on its own line, at the card's far (left) edge. */}
  {headline === undefined && titlePrice && onClose && <div className="-mt-1 flex justify-end">{titlePrice}</div>}
      </div>}
      {toolbar?.({ onPanelChange: setToolOpen, closeSignal })}
      {underToolbar}
      <div className={`min-w-0 space-y-5 transition-opacity duration-500 ${toolOpen ? 'cursor-pointer opacity-[0.12]' : 'opacity-100'}`} onClickCapture={event => { if (!toolOpen) return; event.preventDefault(); event.stopPropagation(); setCloseSignal(value => value + 1); }} aria-hidden={toolOpen ? true : undefined}>
      <header className="min-w-0 space-y-3 pb-1 [&>[data-publisher-attribution]]:border-t-0">
        {/* In the broker's own workspace (the tools row is shown) an imported ad carries no trace of the original advertiser. */}
        {toolbar ? (listing.id && (!hideRewards || !user) ? <div className="flex justify-end empty:hidden"><PropertyCommissionIcons listingId={listing.id} raw={raw} facts={rewardFacts} /></div> : null)
          : <BrokerAttribution listingId={listing.id} compact brokerName={listing.brokerName} officeName={listing.officeName} licenceNumber={listing.brokerLicenceNumber} logoUrl={listing.agencyLogoUrl} brokerAvatarUrl={listing.brokerAvatarUrl} publisherKind={listing.publisherKind} dealType={listing.dealType} exclusive={listing.brokerExclusive === true} guestStack={!user} trailing={listing.id && (!hideRewards || !user) ? <PropertyCommissionIcons listingId={listing.id} raw={raw} facts={rewardFacts} /> : undefined} />}
        {galleryEl}
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 empty:hidden">
              {a.isImmediateEntrance === true && <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-foreground"><CalendarDays className="h-3.5 w-3.5 text-primary" />כניסה מיידית</span>}
            </div>
            {oneLiner && <p className="break-words text-muted-foreground">{oneLiner}</p>}
          </div>
        </div>
      </header>
      {/* The card menu's activity and contact buttons panels open here, inside the card. */}
      {listing.id && <div id={`listing-inline-panel-${listing.id}`} className="scroll-mt-4 space-y-3 empty:hidden" />}

      <div className="grid min-w-0 gap-5 [@container(min-width:900px)]:grid-cols-[minmax(0,1fr)_minmax(260px,340px)]">
      <div className="min-w-0 space-y-5">
      {(specs.length > 0 || rooms || total || floor) && (
        <section>
          <h3 className="mb-2 text-xs font-bold text-muted-foreground">נתוני הנכס</h3>
        {(rooms || total || floor) && (
          <div className="mb-3 flex flex-wrap gap-2">
            {rooms && <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-semibold text-foreground"><DoorOpen className="h-4 w-4 text-primary" />{rooms} חדרים</span>}
            {total && <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-semibold text-foreground"><Maximize2 className="h-4 w-4 text-primary" />{total} מ״ר</span>}
            {floor && <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-semibold text-foreground"><Layers className="h-4 w-4 text-primary" />קומה {floor}</span>}
          </div>
        )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-2">
            {specs.map((s) => (
              <div key={s.label} className="flex min-w-0 items-center gap-2.5 rounded-lg border bg-background p-2.5">
                <s.icon className="h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">{s.label}</p>
                  <p className="break-words font-semibold text-foreground">{s.value}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {(amenities.length > 0 || tags.length > 0) && (
        <section>
          <h3 className="mb-2 text-xs font-bold text-muted-foreground">מאפיינים</h3>
          <div className="flex flex-wrap gap-1.5">
            {amenities.map((am) => (
              <span key={am.label} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs text-foreground"><am.icon className="h-3.5 w-3.5 text-primary" />{am.label}</span>
            ))}
            {tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-success" />{t}</span>
            ))}
          </div>
        </section>
      )}

      {description && (
        <section>
          <h3 className="mb-1.5 text-xs font-bold text-muted-foreground">תיאור הנכס</h3>
          <p className="whitespace-pre-line break-words leading-relaxed text-foreground">{description}</p>
        </section>
      )}

      {perkSections.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-bold text-muted-foreground">הסביבה</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {perkSections.map((sec) => (
              <div key={sec.title} className="min-w-0 rounded-lg border bg-background p-3">
                <p className="mb-2 flex items-center gap-1.5 font-semibold text-foreground"><sec.icon className="h-4 w-4 text-primary" />{sec.title}</p>
                <ul className="space-y-1.5">
                  {sec.items.map((p) => { const Icon = perkIcon(p); return (
                    <li key={p} className="flex items-start gap-1.5 break-words text-foreground"><Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />{p}</li>
                  ); })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      </div>
      <aside className="min-w-0 space-y-5 [@container(min-width:900px)]:sticky [@container(min-width:900px)]:top-4 [@container(min-width:900px)]:self-start">
      {mapQuery && (
        <section>
          <div className="relative overflow-hidden rounded-xl border">
            <iframe title="מפת הנכס" src={embedUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="block h-56 w-full border-0" />
            <div className="absolute left-2 top-2 flex flex-col gap-1">
              <a href={wazeUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 rounded-md border bg-card px-2 py-0.5 text-xs font-semibold text-foreground shadow-xs transition-colors hover:bg-muted">
                <Navigation className="h-3.5 w-3.5 text-primary" />ניווט בוויז
              </a>
              <a href={gmapsUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 rounded-md border bg-card px-2 py-0.5 text-xs font-semibold text-foreground shadow-xs transition-colors hover:bg-muted">
                <MapPin className="h-3.5 w-3.5 text-success" />גוגל מפות
              </a>
            </div>
          </div>
          {listing.location && <p className="mt-2 text-sm font-medium text-foreground">{listing.location}</p>}
        </section>
      )}

      </aside>
      </div>
      </div>
    </div>
  );
}
