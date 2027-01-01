import { PriceInput } from "@/components/ui/price-input";
import { ClientMatchButton, ClientMatchInlineResults } from '@/components/leads/ClientMatchButton';
import { FullPageLoading } from '@/components/ui/full-page-loading';
import { preserveListingFeatures } from '@/lib/adRecovery';
import { useState, useEffect, useRef } from 'react';
import { useHomelyConnection } from '@/hooks/useHomelyConnection';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { returnState } from "@/lib/returnNav";
import { ensureMetadataImport, isListingMetadataImported } from '@/lib/propertyFullSync';
import { useParams, useNavigate, useLocation, Link } from '@/lib/router-compat';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { sanitizeSqm, sanitizeFloor, floorsInBuildingFromSqm } from '@/lib/propertyMeasures';

import {
  BedDouble, Ruler, MapPin, ArrowRight, Phone, Mail,
  Calendar, Layers, Send, Home, User, Receipt,
  Car, ArrowUpCircle, Wind, Shield, Sun, ExternalLink, Pencil, Save, X,
  Trash2, Plus, Upload, Image as ImageIcon, Images, Loader2, ChevronLeft, ChevronRight, Megaphone, NotebookPen, RefreshCw } from 'lucide-react';
import {
  PROPERTY_TYPE_LABELS_HE,
  type HomelyProperty,
  type PropertyType,
} from '@/lib/homelyMockProperties';
import { ShareWithLeadDialog } from '@/components/properties/ShareWithLeadDialog';
import { PropertyShareMenu } from '@/components/properties/PropertyShareMenu';
import { ProjectAlternativesCard } from '@/components/properties/ProjectAlternativesCard';
import { AreaMarketFactsCard } from '@/components/properties/AreaMarketFactsCard';
import { PropertyRichDetailsCard } from '@/components/properties/PropertyRichDetailsCard';
import WorkspacePropertiesMap from '@/components/properties/WorkspacePropertiesMap';
import PublicAdHeading from '@/components/public/PublicAdHeading';
import PropertyAdvertiserHeader, { readAdvertiserOverride, type AdvertiserOverride } from '@/components/properties/PropertyAdvertiserHeader';
import { addressMapQuery, fullPropertyAddress } from '@/lib/fullAddress';
import { publicAdTitle } from '@/lib/publicAdPresentation';
import { PropertyYad2SectionsCard, type Yad2Sections } from '@/components/properties/PropertyYad2SectionsCard';

import SmartTimelineCard from '@/components/SmartTimelineCard';
import QuickMessageCard from '@/components/messaging/QuickMessageCard';

import PropertyFeatureBadges from '@/components/properties/PropertyFeatureBadges';
import PropertyFeatureMenus from '@/components/properties/PropertyFeatureMenus';
import { BASE_FEATURE_LABELS, EXTRA_FEATURE_OPTIONS, toggleFeature } from '@/lib/propertyFeatureCatalog';
import { Yad2Icon } from '@/components/properties/Yad2Icon';
import { ConfirmNavigationDialog, CAMPAIGN_INTENT_COPY, type NavigationIntent } from '@/components/properties/ConfirmNavigationDialog';
import { uploadMediaToLibrary } from '@/lib/mediaUpload';
import { normalizeImageUrls } from '@/lib/imageHealth';
import { filterBlockedPhotos, nextBlockedKeys } from '@/lib/mediaBlocklist';

import { stripAddressNumbers } from '@/lib/formatAddress';
import { formatInternalListingTitle } from '@/lib/formatListingTitle';
import { sourcePhotoCount } from '@/lib/photoCount';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { BackgroundSyncPill } from '@/components/property/BackgroundSyncPill';
import { PropertyLoadingTemplate } from '@/components/property/PropertyLoadingTemplate';
import { buildDescriptionBlocks, sanitizeDescription } from '@/lib/descriptionBlocks';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import type { UnifiedResult } from '@/lib/propertySearch';
import { formatIsoDate } from '@/lib/listingDates';
import { useYad2AdStatus } from '@/hooks/useYad2AdStatus';
import { sqlNull } from '@/lib/sqlNull';

function formatPrice(n: number) {
  return `₪${n.toLocaleString('he-IL')}`;
}

const META_LABELS: Record<string, string> = {
  monthly_rent: 'שכר דירה חודשי',
  arnona_bimonthly: 'ארנונה (לחודשיים)',
  arnona: 'ארנונה',
  vaad_bayit: 'ועד בית',
  deposit: 'פיקדון',
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function photoUrlFrom(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return /^https?:\/\//.test(value) ? value : null;
  if (isRecord(value)) {
    const candidate = value.url || value.src || value.photo || value.image_url || value.image;
    return typeof candidate === 'string' && /^https?:\/\//.test(candidate) ? candidate : null;
  }
  return null;
}

function formatMetaValue(key: string, value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'כן' : 'לא';
  if (typeof value === 'number') {
    if (/(rent|arnona|vaad|deposit|price)/i.test(key)) return `₪${value.toLocaleString('he-IL')}`;
    return value.toLocaleString('he-IL');
  }
  return String(value);
}

function snapshotToDetail(snapshot: UnifiedResult | undefined) {
  if (!snapshot) return undefined;
  const raw = isRecord(snapshot.raw) ? snapshot.raw : {};
  const meta = isRecord(raw.source_metadata) ? raw.source_metadata : {};
  const featureValues = Array.isArray(raw.features)
    ? raw.features.filter((item): item is string => typeof item === 'string')
    : [];
  const property: HomelyProperty = {
    id: snapshot.localId || snapshot.key,
    source: 'listings',
    title: snapshot.title || 'נכס',
    description: sanitizeDescription(snapshot.description) || '',
    price: Number(snapshot.price) || 0,
    currency: '₪',
    city: snapshot.city || '',
    address: snapshot.address || snapshot.neighborhood || '',
    rooms: Number(snapshot.rooms) || 0,
    size_sqm: Number(snapshot.size_sqm) || 0,
    floor: snapshot.floor == null ? undefined : Number(snapshot.floor),
    property_type: ((meta.property_type as PropertyType) || 'apartment') as PropertyType,
    listing_type: snapshot.listing_type,
    photos: snapshot.photos || [],
    url: snapshot.url,
    features: featureValues,
  };
  return {
    row: raw,
    property,
    meta,
    amenities: {
      parking: Number(raw.parking ?? meta.parking ?? 0) || 0,
      elevator: boolFromMeta(raw.elevator ?? meta.elevator) ?? false,
      balcony: boolFromMeta(meta.balcony),
      ac: boolFromMeta(meta.ac) ?? false,
      shelter: boolFromMeta(meta.shelter ?? meta.mamad) ?? false,
      solar: boolFromMeta(meta.solar ?? meta.solar_heater) ?? false,
    },
    neighborhood: snapshot.neighborhood ?? null,
    projectName: typeof raw.project_name === 'string' ? raw.project_name : null,
    sourceUrl: snapshot.url,
    documents: [],
    rich: {
      aboutBlocks: buildDescriptionBlocks(raw),
      about: sanitizeDescription(snapshot.description) || null,
      furniture: null,
      additional: null,
      amenities: null,
      priceHistory: [],
      latitude: null,
      longitude: null,
    },
  };
}

function boolFromMeta(value: unknown): boolean | null {
  if (value == null || value === '') return null;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim();
  if (/^(1|true|yes|כן|יש|y)$/i.test(s)) return true;
  if (/^(0|false|no|לא|אין|n)$/i.test(s)) return false;
  const n = Number(s.replace(/[^\d.-]/g, ''));
  if (Number.isFinite(n)) return n > 0;
  if (/מרפסת|balcony/i.test(s)) return true;
  return null;
}

const PROPERTY_TYPE_OPTIONS: PropertyType[] = [
  'apartment', 'penthouse', 'garden_apt', 'duplex', 'house', 'cottage', 'studio', 'commercial', 'land', 'other'
] as PropertyType[];

type EditableFields = {
  title: string;
  city: string;
  neighborhood: string;
  address: string;
  house_number: string;
  apartment_number: string;
  project_name: string;
  rooms: string;
  sqm: string;
  floor: string;
  total_floors: string;
  year_built: string;
  property_type: string;
  deal_type: string;
  status: string;
  price: string;
  vaad_bayit: string;
  arnona_bimonthly: string;
  payments: string;
  entry_date: string;
  available_from: string;
  description: string;
  short_description: string;
  long_description: string;
  features_text: string;
  parking: string;
  elevator: boolean;
  balcony: boolean;
  ac: boolean;
  shelter: boolean;
  solar: boolean;
  extra_features: string[];
  source_url: string;
  photos: string[];
  photo_url_draft: string;
};


// Amenity checkboxes shown in edit mode. Each entry maps a saved feature label
// to the patterns that recognize it in imported labels/attributes.
const AMENITY_LABEL_RE: Record<'elevator' | 'balcony' | 'ac' | 'shelter' | 'solar', RegExp> = {
  elevator: /מעלית|elevator/i,
  balcony: /מרפסת|balcony/i,
  ac: /מיזוג|מזגן|air.?condition/i,
  shelter: /ממ["״']?ד|מקלט|safe.?room|shelter/i,
  solar: /דוד שמש|solar/i,
};
const EXTRA_FEATURES = EXTRA_FEATURE_OPTIONS;
const isTruthyFlag = (v: unknown) => v === true || v === 1 || (typeof v === 'string' && /^(1|true|yes|כן)$/i.test(v.trim()));

// Draft keys are namespaced per workspace as well as per property, so an
// in-progress edit from one office can never be restored inside another.
const draftStorageKey = (id: string | undefined, scope = 'anon') => (id ? `realtyz:property-draft:${scope}:${id}` : null);

async function invokeWithTimeout<T>(
  fnName: string,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ data: T | null; error: unknown | null; timedOut: boolean }> {
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeout = new Promise<{ data: null; error: Error; timedOut: true }>((resolve) => {
      timeoutHandle = setTimeout(() => {
        resolve({ data: null, error: new Error('timeout'), timedOut: true });
      }, timeoutMs);
    });
    const request = supabase.functions
      .invoke(fnName, { body })
      .then((res) => ({ data: (res.data as T | null) ?? null, error: res.error ?? null, timedOut: false as const }))
      .catch((error) => ({ data: null, error, timedOut: false as const }));
    return await Promise.race([request, timeout]);
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

export default function PropertyDetail() {
  const { connected: homelyConnected } = useHomelyConnection();
  const draftScope = useActiveWorkspaceOwnerId() ?? 'anon';
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  // From the first steps: the page opens with its share menu open, one tap to a ready WhatsApp message.
  const [shareMenuOpen, setShareMenuOpen] = useState(() => new URLSearchParams(location.search).get('share') === '1');
  const detailState = location.state as { propertySnapshot?: UnifiedResult; returnTo?: string; openEdit?: boolean } | null;
  const propertySnapshot = detailState?.propertySnapshot;
  const qc = useQueryClient();
  const [activePhoto, setActivePhoto] = useState(0);
  const [navIntent, setNavIntent] = useState<NavigationIntent | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [clientMatchOpen, setClientMatchOpen] = useState(false);
  // Callers (e.g. the affiliate list) can open the page straight in edit mode.
  const [editMode, setEditMode] = useState(Boolean(detailState?.openEdit));
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pullingImages, setPullingImages] = useState(false);
  const [communicationOpenKey, setCommunicationOpenKey] = useState(0);
  const communicationRef = useRef<HTMLDivElement | null>(null);
  // Determinate progress (0-100) for the gallery ring loader.
  const [imageProgress, setImageProgress] = useState(0);
  // Seeded from the local cache: a gallery mirrored once is never re-pulled.
  const galleryPulledRef = useRef(false);
  const thumbStripRef = useRef<HTMLDivElement | null>(null);
  const thumbDragRef = useRef<{ active: boolean; startX: number; startScroll: number; moved: boolean }>(
    { active: false, startX: 0, startScroll: 0, moved: false },
  );
  useEffect(() => {
    setStreamPhotos([]);
    try {
      galleryPulledRef.current = Boolean(
        id && (window.localStorage.getItem(`realtyz:gallery:${id}`) || window.localStorage.getItem(`realtyz:imported:${id}`)),
      );
    } catch { galleryPulledRef.current = false; }
  }, [id]);

  // Images mirrored during the current incremental pull. Rendered immediately,
  // one by one, before the DB query has refetched.
  const [streamPhotos, setStreamPhotos] = useState<string[]>([]);
  const [form, setForm] = useState<EditableFields | null>(null);
  const [advertiserEdit, setAdvertiserEdit] = useState<AdvertiserOverride | null>(null);
  const [initialFormSnapshot, setInitialFormSnapshot] = useState<string>('');

  // Detect unsaved changes by comparing serialized form vs. snapshot taken
  // when edit mode opened (or when a draft was restored).
  const isDirty = editMode && !!form && JSON.stringify(form) !== initialFormSnapshot;

  const { data, isLoading } = useQuery({
    queryKey: ['property-detail', id],
    enabled: !!id,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    // Detail rows are enriched asynchronously by the import workers. Always
    // re-read the local DB on mount so an old, thin React Query snapshot can
    // never hide metadata that has already been persisted.
    staleTime: 0,
    refetchOnMount: 'always',
    // The import snapshot carries the same fields as the database row, as loose JSON.
    initialData: () => snapshotToDetail(propertySnapshot) as never,
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const { data: row } = await supabase
        .from('listings')
        .select('id, property_title, description, asking_price, deal_type, features, slug, source_metadata, city, neighborhood, address, rooms, sqm, floor, parking, elevator, status, source_url, source, project_name, media_photos, media_documents, updated_at, owner_id, short_description, long_description, latitude, longitude, furniture_details, additional_details, price_history, attributes, available_from, house_number, apartment_number')
        .eq('id', id!)
        .maybeSingle();
      if (!row) return null;
      console.log('[PropertyDetail listing]', row);
      console.log('[PropertyDetail listing.media_photos]', (row as any).media_photos);
      console.log('[PropertyDetail listing.source_metadata]', row.source_metadata);
      const features = Array.isArray(row.features) ? row.features : isRecord(row.features) ? [...(Array.isArray(row.features.amenity_labels) ? row.features.amenity_labels : []), row.features] : [];
      const meta = isRecord(row.source_metadata) ? row.source_metadata : {};

      // Render every URL already persisted in either the canonical gallery or
      // source metadata immediately. Older imports sometimes populated the
      // metadata arrays a few seconds before `media_photos`; waiting for a
      // second scrape made those pages appear to have only one image.
      const photoSources: unknown[] = [
        ...(Array.isArray((row as any).media_photos) ? ((row as any).media_photos as unknown[]) : []),
        ...(Array.isArray((meta as any).cached_media_urls) ? ((meta as any).cached_media_urls as unknown[]) : []),
        ...(Array.isArray((meta as any).media_urls) ? ((meta as any).media_urls as unknown[]) : []),
        ...(Array.isArray((meta as any).photos) ? ((meta as any).photos as unknown[]) : []),
        ...(Array.isArray((meta as any).images) ? ((meta as any).images as unknown[]) : []),
      ];
      // Deleted photos are blocklisted forever — never render them again even
      // if a later sync re-imported the same URL.
      const photos = filterBlockedPhotos(
        normalizeImageUrls(photoSources.map(photoUrlFrom).filter((s): s is string => !!s)),
        meta,
      );


      const docsRaw: unknown[] = [
        ...(Array.isArray((row as any).media_documents) ? ((row as any).media_documents as unknown[]) : []),
        ...(Array.isArray((meta as any)?.documents) ? ((meta as any).documents as unknown[]) : []),
      ];
      const documents = Array.from(new Set(
        docsRaw
          .map((d: any) => {
            if (typeof d === 'string') return { url: d, name: d.split('/').pop() || 'מסמך' };
            if (d && typeof d === 'object') {
              const url = d.url || d.Url || d.path || d.href;
              if (typeof url === 'string') return { url, name: String(d.name || d.title || url.split('/').pop() || 'מסמך') };
            }
            return null;
          })
          .filter((x): x is { url: string; name: string } => !!x && /^https?:\/\//.test(x.url))
          .map((x) => JSON.stringify(x))
      )).map((s) => JSON.parse(s) as { url: string; name: string });

      const priceNum = Number(row.asking_price) || 0;
      // The saved column is the single source of truth for sale vs rent; the
      // price heuristic only fills in when nothing was ever saved.
      const savedDealType = String((row as any).deal_type ?? (meta as JsonRecord).deal_type ?? (meta as JsonRecord).listing_type ?? '').toLowerCase();
      let listingType: 'sale' | 'rent';
      if (savedDealType === 'rent' || savedDealType === 'sale') listingType = savedDealType;
      else if (priceNum > 0 && priceNum < 50_000) listingType = 'rent';
      else listingType = 'sale';
      const textFeatures = features.filter((f): f is string => typeof f === 'string');
      const featuresObject = ((features as unknown[]).find(isRecord) ?? {}) as JsonRecord;
      const extras = isRecord(featuresObject.extras) ? featuresObject.extras : {};
      const balconyRaw = meta.balcony ?? meta.mirpeset ?? extras.balcony ?? (isRecord(meta.homely_raw) ? meta.homely_raw.mirpesetShemeshYN ?? meta.homely_raw.balcony : null);
      const balcony = boolFromMeta(balconyRaw) ?? (textFeatures.some((f) => /מרפסת|balcony/i.test(f)) ? true : null);
      const enrichedFeatures = Array.from(new Set([...textFeatures, ...(balcony === true ? ['מרפסת'] : [])]));

      const property = {
        id: String(row.id),
        source: 'listings',
        title: row.property_title || 'נכס',
        description: sanitizeDescription(row.description) || '',
        price: priceNum,
        currency: '₪',
        city: row.city || (meta.city as string) || '',
        address: row.address || (meta.address as string) || (row.neighborhood ? String(row.neighborhood) : ''),
        rooms: Number(row.rooms ?? meta.rooms ?? 0),
        size_sqm: Number(row.sqm ?? meta.size_sqm ?? meta.sqm ?? 0),
        floor: row.floor != null ? Number(row.floor) : (meta.floor != null ? Number(meta.floor) : undefined),
        total_floors: meta.total_floors != null ? Number(meta.total_floors) : undefined,
        year_built: meta.year_built != null ? Number(meta.year_built) : undefined,
        property_type: ((meta.property_type as PropertyType) || 'apartment') as PropertyType,
        listing_type: listingType,
        photos,
        url: row.source_url || (row.slug ? `/listing/${row.slug}` : null),
        features: enrichedFeatures,
      } as HomelyProperty;

      const elevatorVal = row.elevator ?? meta.elevator ?? meta.maalit ?? extras.elevator;
      const elevator = elevatorVal == null || elevatorVal === ''
        ? false
        : typeof elevatorVal === 'boolean'
          ? elevatorVal
          : !/^(0|לא|no|false|אין)$/i.test(String(elevatorVal).trim());
      const amenities = {
        parking: Number(meta.parking ?? row.parking ?? 0) || 0,
        elevator,
        balcony,
        ac: Boolean(meta.ac ?? meta.air_conditioning ?? extras.air_conditioning ?? false),
        shelter: Boolean(meta.shelter ?? meta.mamad ?? extras.safe_room ?? false),
        solar: Boolean(meta.solar_heater ?? meta.solar ?? false),
      };

      const r = row as any;
      return {
        row,
        property,
        meta,
        amenities,
        neighborhood: row.neighborhood,
        projectName: row.project_name,
        sourceUrl: row.source_url,
        documents,
        rich: {
          aboutBlocks: buildDescriptionBlocks(r),
          about:
            sanitizeDescription(r.long_description as string | null) ||
            sanitizeDescription(r.short_description as string | null) ||
            sanitizeDescription(row.description as string | null) ||
            null,
          furniture: (r.furniture_details as Record<string, unknown> | null) ?? null,
          additional: (() => {
            const base = (r.additional_details && typeof r.additional_details === 'object' && !Array.isArray(r.additional_details)
              ? { ...(r.additional_details as Record<string, unknown>) }
              : {}) as Record<string, unknown>;
            // Guarantee the core secondary fields are always populated from the
            // listing columns when the scraped blob is missing them.
            if (base.floor == null && row.floor != null) base.floor = row.floor;
            if (base.parkingSpacesCount == null && (row as any).parking != null) {
              base.parkingSpacesCount = (row as any).parking;
            }
            if (base.squareMeterBuild == null && row.sqm != null) base.squareMeterBuild = row.sqm;
            if (base.rooms == null && row.rooms != null) base.rooms = row.rooms;
            return Object.keys(base).length ? base : null;
          })(),
          amenities: (r.attributes && typeof r.attributes === 'object' && !Array.isArray(r.attributes)
            ? (r.attributes as Record<string, unknown>)
            : null),
          priceHistory: Array.isArray(r.price_history) ? (r.price_history as any[]) : [],
          latitude: r.latitude != null ? Number(r.latitude) : null,
          longitude: r.longitude != null ? Number(r.longitude) : null,
        },
      };
    },
  });
  const [initialLoadProgress, setInitialLoadProgress] = useState(8);
  useEffect(() => {
    if (!isLoading) {
      setInitialLoadProgress(100);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      const elapsed = Date.now() - started;
      // Text import is budgeted at <3s, so the bar tracks that window.
      setInitialLoadProgress(Math.min(94, 8 + Math.round((elapsed / 2600) * 86)));
    }, 60);
    return () => clearInterval(timer);
  }, [isLoading]);

  const property = data?.property;
  const meta: JsonRecord = data?.meta || {};
  const neighborhood = data?.neighborhood;
  const projectName = data?.projectName ?? null;
  const sourceUrl = data?.sourceUrl ?? null;
  const liveYad2Status = useYad2AdStatus(sourceUrl && /yad2\.co\.il/i.test(sourceUrl) ? sourceUrl : null);
  const amenities = data?.amenities;
  const documents = data?.documents ?? [];
  const ownerId = data?.row?.owner_id ? String(data.row.owner_id) : null;
  // Owner enrichment is intentionally separate from the property query. The
  // complete property text can paint immediately without waiting for a second
  // database round trip.
  const { data: owner = null } = useQuery({
    queryKey: ['property-owner', ownerId],
    enabled: !!ownerId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: profile } = await supabase
        .from('crm_profiles')
        .select('id, full_name')
        .eq('id', ownerId as string)
        .maybeSingle();
      return profile?.id
        ? { id: String(profile.id), full_name: String(profile.full_name || '') }
        : null;
    },
  });

  const dbPhotos = property?.photos ?? [];

  // ---- Owner CRM card auto-provisioning -----------------------------------
  // Opening a property guarantees the owner exists in the global CRM using the
  // standard profile card template: name, phone, linked properties, plus the
  // official Meta WhatsApp Business profile picture. Runs once per listing.
  const ownerSyncedRef = useRef<string | null>(null);
  useEffect(() => {
    const listingId = data?.row?.id ? String(data.row.id) : null;
    if (!listingId || owner) return;
    if (ownerSyncedRef.current === listingId) return;
    ownerSyncedRef.current = listingId;
    (async () => {
      try {
        const { data: res } = await supabase.functions.invoke('owner-crm-sync', {
          body: { listing_id: listingId },
        });
        if (res && ((res as any).created > 0 || (res as any).linked > 0)) {
          qc.invalidateQueries({ queryKey: ['property-detail', listingId] });
        }
      } catch {
        /* silent: owner enrichment must never block the detail view */
      }
    })();
  }, [data?.row?.id, owner, qc]);



  // ---- Automatic on-view metadata hydration -------------------------------
  // The page ALWAYS renders instantly from whatever is already in our DB /
  // navigation snapshot. Missing source data (ארנונה, ועד בית, "על הנכס",
  // structure, images) is pulled in the background and streamed into the
  // already-visible layout. Nothing here ever blocks or hides the page.
  const hydratedRef = useRef<string | null>(null);
  const [hydrating, setHydrating] = useState(false);
  const [syncingSource, setSyncingSource] = useState(false);
  // Absolute ceiling for the corner indicator, so a dead scraper can't leave a
  // spinner running forever. The sync itself keeps going server-side.
  const HYDRATION_INDICATOR_MAX_MS = 90_000;
  useEffect(() => {
    if (!hydrating) return;
    const stop = setTimeout(() => setHydrating(false), HYDRATION_INDICATOR_MAX_MS);
    return () => clearTimeout(stop);
  }, [hydrating]);




  // The gallery ring is fully determinate now: progress is driven by the
  // number of images actually mirrored, so it can never hang at 99%.




  useEffect(() => {
    if (!id || !data) return;
    if (hydratedRef.current === id) return;
    const src = data.sourceUrl;
    if (!src) return;

    // A property is only "done" once our DB row is actually complete (real
    // description + structure + date + attribute bag). The old localStorage
    // flag alone let half-scraped rows stay half-empty forever.
    const doneKey = `realtyz:meta:${id}`;

    hydratedRef.current = id;
    let cancelled = false;

    (async () => {
      // DB-side guard: pre-hydrated rows render instantly, no loader at all.
      if (await isListingMetadataImported(id)) {
        if (cancelled) return;
        try { window.localStorage.setItem(doneKey, '1'); } catch { /* ignore */ }
        return;
      }
      try { window.localStorage.removeItem(doneKey); } catch { /* ignore */ }
      if (cancelled) return;


      // The page is already painted from local data. From here on we only
      // stream the missing pieces in and flip the corner indicator off when
      // the real import finishes — never on a timer, never faking 100%.
      setHydrating(true);
      try {
        // Refetch on EVERY reported milestone so freshly-scraped values (features,
        // "על הנכס", ארנונה, structure) appear in the open page as they land.
        let lastRefetch = 0;
        await ensureMetadataImport(id, src, () => {
          if (cancelled) return;
          const now = Date.now();
          if (now - lastRefetch > 1200) {
            lastRefetch = now;
            void qc.refetchQueries({ queryKey: ['property-detail', id] });
          }
        });
        if (cancelled) return;
        await qc.refetchQueries({ queryKey: ['property-detail', id] });
        try { window.localStorage.setItem(doneKey, '1'); } catch { /* ignore */ }
      } catch {
        // Scraper delays/timeouts are non-events: the page already shows
        // everything stored locally and the sync retries on the next visit.
      }
      if (cancelled) return;
      setHydrating(false);


    })();

    return () => { cancelled = true; };
  }, [id, data, qc]);

  // ---- Background gallery hydration ---------------------------------------
  // Text/metadata render instantly (never gated on the image pipeline); the
  // gallery streams in right away, one image at a time, each appended to the
  // carousel the moment it lands. A slow scraper times out silently.
  const bgGalleryRef = useRef<string | null>(null);
  useEffect(() => {
    if (!id || !data) return;
    if (bgGalleryRef.current === id) return;
    bgGalleryRef.current = id;
    // Fresh property → drop any streamed photos from the previous one.
    setStreamPhotos([]);
    const t = setTimeout(() => { void ensureGalleryLoaded({ silent: true }).catch(() => {}); }, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, data]);



  // Initialize edit form when entering edit mode. Prefer a locally-persisted
  // draft (session/localStorage) over the fresh DB row so users never lose
  // in-progress edits after an accidental close/reload.
  useEffect(() => {
    if (editMode && property && !form) {
      const rowAny = (data?.row ?? {}) as any;
      const rawFeatures = Array.isArray(rowAny.features) ? rowAny.features as unknown[] : rowAny.features ? [rowAny.features] : [];
      const importedLabels = Array.from(new Set(rawFeatures.flatMap((f) => typeof f === 'string' ? [f] : f && typeof f === 'object' && Array.isArray((f as any).amenity_labels) ? (f as any).amenity_labels.filter((x: unknown): x is string => typeof x === 'string') : []).map((l) => l.trim()).filter(Boolean)));
      const featureObj = (rawFeatures.find((f) => f && typeof f === 'object') ?? {}) as Record<string, any>;
      const attrBag: Record<string, unknown> = { ...(featureObj.extras ?? {}), ...(rowAny.attributes && typeof rowAny.attributes === 'object' ? rowAny.attributes : {}), ...(meta as Record<string, unknown>) };
      const hasLabel = (re: RegExp) => importedLabels.some((l) => re.test(l));
      const isKnownLabel = (l: string) => Object.values(AMENITY_LABEL_RE).some((re) => re.test(l)) || EXTRA_FEATURES.some(([, re]) => re.test(l));
      const customTitle = typeof (meta as any).custom_title === 'string' ? String((meta as any).custom_title) : '';
      const base: EditableFields = {
        title: customTitle || dynamicHeadline || property.title || '',
        city: property.city || '',
        neighborhood: neighborhood || '',
        address: property.address || '',
        house_number: (data?.row as any)?.house_number != null ? String((data?.row as any).house_number) : '',
        apartment_number: (data?.row as any)?.apartment_number != null ? String((data?.row as any).apartment_number) : '',
        project_name: (data?.row as any)?.project_name ? String((data?.row as any).project_name) : '',
        rooms: property.rooms ? String(property.rooms) : '',
        sqm: property.size_sqm ? String(property.size_sqm) : '',
        floor: property.floor != null ? String(property.floor) : '',
        total_floors: property.total_floors != null ? String(property.total_floors) : '',
        year_built: property.year_built != null ? String(property.year_built) : '',
        property_type: property.property_type || 'apartment',
        deal_type: String((data?.row as any)?.deal_type ?? meta.deal_type ?? meta.listing_type ?? property.listing_type ?? 'sale'),
        status: (data?.row as any)?.status ? String((data?.row as any).status) : '',
        price: String(property.price || ''),
        vaad_bayit: String(meta.vaad_bayit ?? meta.vaad_monthly ?? ''),
        arnona_bimonthly: String(meta.arnona_bimonthly ?? meta.arnona ?? ''),
        payments: String(meta.payments ?? meta.payment_count ?? ''),
        entry_date: String(meta.entry_date ?? meta.delivery_date ?? ''),
        available_from: (data?.row as any)?.available_from ? String((data?.row as any).available_from).slice(0, 10) : '',
        description: property.description || '',
        short_description: (data?.row as any)?.short_description ? String((data?.row as any).short_description) : '',
        long_description: (data?.row as any)?.long_description ? String((data?.row as any).long_description) : '',
        features_text: importedLabels.filter((l) => !isKnownLabel(l)).join(', '),
        parking: String(amenities?.parking ?? meta.parking ?? ''),
        elevator: Boolean(amenities?.elevator) || hasLabel(AMENITY_LABEL_RE.elevator),
        balcony: Boolean(amenities?.balcony) || hasLabel(AMENITY_LABEL_RE.balcony),
        ac: Boolean(amenities?.ac) || hasLabel(AMENITY_LABEL_RE.ac),
        shelter: Boolean(amenities?.shelter) || hasLabel(AMENITY_LABEL_RE.shelter),
        solar: Boolean(amenities?.solar) || hasLabel(AMENITY_LABEL_RE.solar),
        extra_features: EXTRA_FEATURES.filter(([, re, keys]) => hasLabel(re) || keys.some((k) => isTruthyFlag(attrBag[k]))).map(([label]) => label),
        source_url: sourceUrl || (typeof meta.source_url === 'string' ? meta.source_url : ''),
        photos: dbPhotos,
        photo_url_draft: '',
      };
      const key = draftStorageKey(id, draftScope);
      let restored: EditableFields | null = null;
      if (key) {
        try {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<EditableFields>;
            restored = { ...base, ...parsed, photo_url_draft: '' };
            toast.message('טיוטה שנשמרה מקומית שוחזרה');
          }
        } catch { /* ignore malformed drafts */ }
      }

      const next = restored ?? base;
      setForm(next);
      setInitialFormSnapshot(JSON.stringify(base));
    }
    if (!editMode) setForm(null);
  }, [editMode, property, neighborhood, meta, amenities, sourceUrl, form, dbPhotos, id, draftScope]);

  // Persist current draft on every change, keyed to property id.
  useEffect(() => {
    const key = draftStorageKey(id, draftScope);
    if (!key || !editMode || !form) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(form));
    } catch { /* quota / privacy mode — silently skip */ }
  }, [form, editMode, id, draftScope]);

  // Warn on tab close / hard navigation while form is dirty.
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const clearDraft = () => {
    const key = draftStorageKey(id, draftScope);
    if (key) {
      try { window.localStorage.removeItem(key); } catch { /* noop */ }
    }
  };

  const requestExitEditMode = () => {
    if (isDirty) {
      const keep = window.confirm('יש שינויים שלא נשמרו. לשמור לפני יציאה?\n\nאישור = שמור, ביטול = מחק שינויים ויציאה.');
      if (keep) {
        void handleSave();
        return;
      }
      clearDraft();
    }
    setEditMode(false); setAdvertiserEdit(null);
    navigate('/');
  };


  const handleSave = async () => {
    if (!form || !id) return;
    setSaving(true);
    try {
      // Photos the broker removed in this edit join a permanent blocklist so no
      // future sync (Yad2 / Homely / Facebook) can restore them.
      const removedPhotoKeys = nextBlockedKeys(data?.meta, data?.property?.photos ?? [], form.photos);
      const newMeta = {
        ...(data?.meta || {}),
        vaad_bayit: form.vaad_bayit ? Number(form.vaad_bayit) : null,
        arnona_bimonthly: form.arnona_bimonthly ? Number(form.arnona_bimonthly) : null,
        payments: form.payments ? Number(form.payments) : null,
        entry_date: form.entry_date || null,
        total_floors: form.total_floors ? Number(form.total_floors) : null,
        year_built: form.year_built ? Number(form.year_built) : null,
        property_type: form.property_type,
        parking: form.parking ? Number(form.parking) > 0 : false,
        elevator: form.elevator,
        balcony: form.balcony,
        ac: form.ac,
        air_conditioning: form.ac,
        shelter: form.shelter,
        mamad: form.shelter,
        solar: form.solar,
        solar_heater: form.solar,
        photos: form.photos,
        images: form.photos,
        removed_photo_keys: removedPhotoKeys,
        custom_title: form.title.trim() && form.title.trim() !== dynamicHeadline ? form.title.trim() : null,
        deal_type: form.deal_type || null,
        listing_type: form.deal_type || null,
        source_url: form.source_url || null,
        ...(advertiserEdit ? { advertiser_override: { office_name: advertiserEdit.office_name.trim(), broker_name: advertiserEdit.broker_name.trim(), license: advertiserEdit.license.trim(), logo_url: advertiserEdit.logo_url, ...(advertiserEdit.broker_avatar_url !== undefined ? { broker_avatar_url: advertiserEdit.broker_avatar_url } : {}), exclusive: advertiserEdit.exclusive ?? ((data?.meta as any)?.advertiser_override?.exclusive === true) } } : {}),
      };

      const manualFeatures = form.features_text
        .split(/[,\n·]/)
        .map((f) => f.trim())
        .filter(Boolean);
      const featureLabels = [
        form.balcony ? 'מרפסת' : null,
        form.elevator ? 'מעלית' : null,
        form.ac ? 'מיזוג' : null,
        form.shelter ? 'ממ"ד' : null,
        form.solar ? 'דוד שמש' : null,
        ...form.extra_features,
      ].filter((v): v is string => !!v);
      const { error } = await supabase.from('listings').update({
        property_title: sqlNull(form.title || null),
        city: form.city || null,
        neighborhood: form.neighborhood || null,
        address: form.address || null,
        house_number: form.house_number || null,
        apartment_number: form.apartment_number || null,

        project_name: form.project_name || null,
        rooms: form.rooms ? Number(form.rooms) : null,
        sqm: form.sqm ? Number(form.sqm) : null,
        floor: form.floor ? Number(form.floor) : null,
        parking: form.parking ? Number(form.parking) > 0 : false,
        elevator: form.elevator,
        asking_price: form.price ? Number(form.price) : 0,
        // `listings.description` is NOT NULL — never send null.
        description: form.description?.trim() ? form.description : '',
        short_description: form.short_description || null,
        long_description: form.long_description || null,
        available_from: form.available_from || null,
        // The sale/rent choice must land on the column every list reads from,
        // not only inside source_metadata.
        ...(form.deal_type === 'rent' || form.deal_type === 'sale' ? { deal_type: form.deal_type } : {}),
        ...(form.status ? { status: form.status } : {}),
        source_url: form.source_url || null,
        media_photos: form.photos,
        // The cover follows the gallery, so lists never keep showing a removed photo.
        image_url: (form.photos[0] as string | undefined) ?? null,
        features: preserveListingFeatures(data?.row?.features, Array.from(new Set([...manualFeatures, ...featureLabels]))) as never,
        source_metadata: newMeta as never,
      }).eq('id', id);

      if (error) throw error;
      toast.success('הנכס עודכן בהצלחה');
      clearDraft();
      setEditMode(false); setAdvertiserEdit(null);
      await qc.invalidateQueries({ queryKey: ['property-detail', id] });
    } catch (e: any) {
      toast.error(`שגיאה בשמירה: ${e.message ?? e}`);
    } finally {
      setSaving(false);
    }
  };

  // Pre-validation gate: a source-backed row that still has NO photos and no
  // real description is an un-scraped placeholder (the empty "חליל" case).
  // While the mandatory source hydration runs we keep the loading template on
  // screen instead of rendering a hollow property page.
  const isUnscrapedPlaceholder =
    !!property &&
    !!(sourceUrl || (data?.row as any)?.source_url) &&
    (dbPhotos?.length ?? 0) === 0 &&
    !String(property.description ?? '').trim();

  if (isLoading || (isUnscrapedPlaceholder && hydrating)) {
    // A single loading template for BOTH cases: it mirrors the real page
    // structure (header, specs, gallery, features, details, description,
    // contact) so nothing jumps around, and any value we already have from the
    // catalog snapshot is painted immediately instead of a grey block.
    const raw = propertySnapshot && isRecord(propertySnapshot.raw) ? propertySnapshot.raw : {};
    const snapshotFeatures = Array.isArray((raw as any).features)
      ? ((raw as any).features as unknown[]).filter((item): item is string => typeof item === 'string')
      : [];
    const snapPhoto = propertySnapshot?.photos?.[0] ?? null;
    return (
      <><FullPageLoading /><PropertyLoadingTemplate
        snapshot={propertySnapshot ?? null}
        features={snapshotFeatures}
        photo={typeof snapPhoto === 'string' ? snapPhoto : null}
      /></>
    );
  }


  if (!property) {
    return (
      <div className="p-6 space-y-4 text-center" dir="rtl">
        <h1 className="text-3xl font-bold tracking-tight text-primary">הנכס לא נמצא</h1>
        <p className="text-muted-foreground">ייתכן שהקישור פג תוקף או שהנכס הוסר מהקטלוג.</p>
        <Button onClick={() => navigate(detailState?.returnTo || '/properties')} variant="outline" className="gap-2">
          <ArrowRight className="h-4 w-4" /> חזרה לקטלוג
        </Button>
      </div>
    );
  }

  const isRent = property.price < 50_000;
  // Hard-override: render straight from listing.media_photos (dbPhotos). No filtering,
  // no "broken" gating, no live-image fallback. If the DB has photos, they render.
  // Attached videos (media_documents / source_metadata) join the same carousel so
  // they get a real player, arrows and a thumbnail like any other media item.
  const videoMedia = Array.from(new Set(
    [
      ...documents.map((d) => (typeof d === 'string' ? d : (d as any)?.url ?? '')),
      String((meta as any)?.video_url ?? ''),
      String((meta as any)?.video ?? ''),
      ...(Array.isArray((meta as any)?.videos) ? (meta as any).videos.map((v: unknown) => String(v ?? '')) : []),
    ]
      .map((u) => String(u || '').trim())
      .filter((u) => /^https?:\/\//i.test(u) && /\.(mp4|mov|m4v|webm|ogv|3gp)(\?|#|$)/i.test(u)),
  ));
  const photos = Array.from(new Set([
    ...(editMode && form ? form.photos : [...dbPhotos, ...streamPhotos]),
    ...videoMedia,
  ]));
  const main = photos[activePhoto];
  // Total images the SOURCE page advertises — shown even before mirroring.
  const totalSourcePhotos = sourcePhotoCount(
    { raw: { source_metadata: meta, ...(property ?? {}) } },
    photos.length,
  );

  // Prefer the raw source-provided property type verbatim (e.g. "דירה" from
  // Webtiv/Homely). Only fall back to the enum-derived Hebrew label when the
  // source didn't supply anything. NEVER guess from title/description.
  const rawPropertyTypeSource = String(
    ((property as any).features && typeof (property as any).features === 'object' && !Array.isArray((property as any).features)
      ? (property as any).features.property_type
      : null)
    ?? (property as any).property_type_source
    ?? ''
  ).trim();
  const propertyTypeHe = rawPropertyTypeSource || PROPERTY_TYPE_LABELS_HE[property.property_type] || 'דירה';
  const transactionHe = isRent ? 'להשכרה' : 'למכירה';
  // Internal workspace headline keeps full operational address details.
  const computedHeadline = formatInternalListingTitle({
    address: property.address,
    city: property.city,
    neighborhood,
    property_type: property.property_type,
    title: property.title,
    raw: data?.row,
  });
  const customTitle = typeof (meta as any).custom_title === 'string' && (meta as any).custom_title.trim() ? String((meta as any).custom_title).trim() : '';
  // The title is one complete string ("דירה להשכרה ברחוב אלי לנדאו, הרצליה
  // פיתוח, הרצליה"), never a street-only fragment. The heading and the edit
  // field bind to this same value, so an override survives save + reload.
  const rowForTitle = (data?.row ?? {}) as Record<string, unknown>;
  const hasTitleSource = !!fullPropertyAddress(rowForTitle as any) || !!String(rowForTitle.property_title ?? '').trim();
  const completeTitle = hasTitleSource ? publicAdTitle(rowForTitle) : '';
  const dynamicHeadline = customTitle || completeTitle || computedHeadline || `${propertyTypeHe} ${transactionHe}`;

  const pricePerMeter = property.size_sqm ? Math.round(property.price / property.size_sqm).toLocaleString('he-IL') : null;
  const vaadBayit = Number(meta.vaad_bayit ?? meta.vaad_monthly ?? 0) || 0;
  const arnonaBimonthly = Number(meta.arnona_bimonthly ?? meta.arnona ?? 0) || 0;
  const payments = Number(meta.payments ?? meta.payment_count ?? 0) || 0;
  const entryDate = String(meta.entry_date ?? meta.delivery_date ?? 'כניסה גמישה');

  const financialKeys = ['monthly_rent', 'arnona_bimonthly', 'arnona', 'vaad_bayit', 'deposit'];
  const financialEntries = financialKeys
    .filter((k) => meta[k] != null && meta[k] !== '')
    .map((k) => [k, meta[k]] as const);

  const setField = (k: keyof EditableFields, v: string) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));
  const setBoolField = (k: keyof EditableFields, v: boolean) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));
  const setPhotos = (updater: (photos: string[]) => string[]) =>
    setForm((f) => {
      if (!f) return f;
      const nextPhotos = normalizeImageUrls(updater(f.photos));
      setActivePhoto((current) => Math.max(0, Math.min(current, Math.max(nextPhotos.length - 1, 0))));
      return { ...f, photos: nextPhotos };
    });

  const removeBrokenPhoto = (url: string) => {
    if (editMode) setPhotos((list) => list.filter((item) => item !== url));
  };

  const movePhoto = (url: string, offset: number) => {
    setPhotos(list => {
      const from = list.indexOf(url);
      const to = from + offset;
      if (from < 0 || to < 0 || to >= list.length) return list;
      const next = [...list];
      next.splice(from, 1);
      next.splice(to, 0, url);
      return next;
    });
  };

  /**
   * Incremental on-demand gallery import.
   * 1. Discover the source candidate list (single scrape).
   * 2. Mirror each image one by one; every finished image is appended to the
   *    carousel + thumbnail strip immediately, and the ring advances by a real
   *    imported/total fraction, so it always reaches 100%.
   */
  const pullAllImages = async (options: { silent?: boolean } = {}): Promise<boolean> => {
    if (!property?.id || pullingImages) return false;
    setPullingImages(true);
    setImageProgress(2);
    let completed = false;
    // Discovery is a single slow scrape with no measurable sub-steps, so the
    // ring eases towards 25% while it runs instead of freezing on 3%.
    let discoveryTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
      setImageProgress((p) => (p >= 25 ? p : Math.min(25, p + Math.max(0.5, (25 - p) * 0.08))));
    }, 90);
    const stopDiscoveryCreep = () => {
      if (discoveryTimer) { clearInterval(discoveryTimer); discoveryTimer = null; }
    };
    try {
      const { data: disc, error: discErr, timedOut } = await invokeWithTimeout<{ candidates?: string[] }>(
        'fetch-property-all-images',
        { listing_id: property.id, source_url: sourceUrl || undefined, discover: true },
        60000,
      );
      stopDiscoveryCreep();
      if (timedOut) return false;
      if (discErr) throw discErr;
      const known = new Set(photos.map((u) => u.split('?')[0].toLowerCase()));
      const candidates = ((disc as { candidates?: string[] } | null)?.candidates ?? [])
        .filter((u) => !known.has(u.split('?')[0].toLowerCase()));
      if (!candidates.length) {
        completed = true;
        return true;
      }

      setImageProgress(30);
      // Mirror the gallery in one request rather than paying one function
      // round-trip per photo. A bounded progress creep keeps the counter useful
      // while the backend transfers the batch.
      const transferTimer = setInterval(() => {
        setImageProgress((p) => (p >= 92 ? p : Math.min(92, p + Math.max(1, (92 - p) * 0.08))));
      }, 120);
      const { data: batch, timedOut: batchTimedOut, error: batchError } = await invokeWithTimeout<{ photos?: string[] }>(
        'fetch-property-all-images',
        { listing_id: property.id, only: candidates, append: true },
        60000,
      );
      clearInterval(transferTimer);
      if (batchTimedOut) return false;
      if (batchError) throw batchError;
      const added = batch?.photos ?? [];
      if (added.length) setStreamPhotos((prev) => Array.from(new Set([...prev, ...added])));
      setImageProgress(98);

      await qc.refetchQueries({ queryKey: ['property-detail', id] });
      qc.invalidateQueries({ queryKey: ['properties-search'] });
      qc.invalidateQueries({ queryKey: ['listings'] });
      completed = true;
      return true;
    } catch (e: any) {
      if (!options.silent) toast.error('טעינת התמונות נכשלה', { description: e?.message ?? String(e) });
      return false;
    } finally {
      // Counter stops the moment the work is done — no trailing animation.
      stopDiscoveryCreep();
      setImageProgress(100);
      setPullingImages(false);
      // Cache the "gallery already mirrored" flag so re-entering the page
      // never repeats the network work — photos come straight from the DB.
      if (completed) {
        try { window.localStorage.setItem(`realtyz:gallery:${property.id}`, '1'); } catch { /* ignore */ }
      }
    }
  };


  /**
   * Lazy gallery entry point — triggered by the arrows OR by clicking the main
   * image. Nothing is fetched when the page opens; the first interaction pulls
   * the full gallery from the source (ring loader over the main image), and
   * every later interaction just moves between already-loaded photos.
   */
  const ensureGalleryLoaded = async (options: { silent?: boolean } = {}): Promise<boolean> => {
    if (pullingImages) return false;
    // With zero photos on screen we always try (even if a previous run was
    // cached), since the backend can mirror images straight from
    // source_metadata even when no source_url is stored.
    if (photos.length === 0) {
      galleryPulledRef.current = true;
      const first = await pullAllImages(options);
      if (!first) galleryPulledRef.current = false;
      return true;
    }
    if (galleryPulledRef.current) return false;
    if (!sourceUrl || photos.length >= Math.max(2, totalSourcePhotos)) return false;

    galleryPulledRef.current = true;
    const completed = await pullAllImages(options);
    if (!completed) galleryPulledRef.current = false;
    return true;
  };

  const onThumbDragStart = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = thumbStripRef.current;
    if (!el) return;
    thumbDragRef.current = { active: true, startX: e.clientX, startScroll: el.scrollLeft, moved: false };
  };
  const onThumbDragMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = thumbStripRef.current;
    const drag = thumbDragRef.current;
    if (!el || !drag.active) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    el.scrollLeft = drag.startScroll - dx;
  };
  const onThumbDragEnd = () => { thumbDragRef.current.active = false; };

  const isVideoMedia = (url?: string | null) =>
    !!url && /\.(mp4|mov|m4v|webm|ogv|3gp)(\?|#|$)/i.test(url);

  const stepPhoto = async (delta: number) => { 
    if (editMode) {
      if (photos.length > 1) setActivePhoto((i) => (i + delta + photos.length) % photos.length);
      return;
    }
    if (pullingImages) {
      if (photos.length > 1) setActivePhoto((i) => (i + delta + photos.length) % photos.length);
      return;
    }
    if (await ensureGalleryLoaded()) return;
    if (photos.length <= 1) return;
    setActivePhoto((i) => (i + delta + photos.length) % photos.length);

  };






  const mirrorExternalUrl = async (rawUrl: string): Promise<string | null> => {
    const url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) return null;
    try {
      const { data, error } = await supabase.functions.invoke('mirror-external-image', {
        body: { url },
      });
      if (error) throw error;
      const mirrored = (data as { public_url?: string } | null)?.public_url;
      if (mirrored) return mirrored;
    } catch (e: any) {
      console.warn('mirror-external-image failed', e?.message ?? e);
    }
    return null;
  };

  const addPhotoUrl = async () => {
    if (!form?.photo_url_draft.trim()) return;
    const raw = form.photo_url_draft.trim();
    setField('photo_url_draft', '');
    setUploadingPhoto(true);
    try {
      const mirrored = await mirrorExternalUrl(raw);
      const finalUrl = mirrored || raw;
      setPhotos((photos) => Array.from(new Set([...photos, finalUrl])));
      if (mirrored) toast.success('התמונה שוכפלה למאגר');
      else toast.message('לא ניתן היה לשכפל, הקישור נוסף כפי שהוא');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files?.length || !id) return;
    setUploadingPhoto(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) throw new Error('יש להתחבר כדי להעלות תמונות');
      const uploaded: string[] = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        const row = await uploadMediaToLibrary({
          userId,
          fileName: file.name,
          data: file,
          mimeType: file.type,
          source: 'property',
          sourceMetadata: { listing_id: id },
        });
        const url = (row as any)?.public_url;
        if (typeof url === 'string' && url) uploaded.push(url);
      }
      if (uploaded.length) {
        setPhotos((photos) => Array.from(new Set([...photos, ...uploaded])));
        toast.success(`${uploaded.length} תמונות נוספו`);
      }
    } catch (e: any) {
      toast.error(`העלאת תמונה נכשלה: ${e.message ?? e}`);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePhotoDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const dt = e.dataTransfer;
    if (!dt) return;
    // 1. Files dropped from OS
    if (dt.files && dt.files.length > 0) {
      const images = Array.from(dt.files).filter((f) => f.type.startsWith('image/'));
      if (images.length) {
        const list = new DataTransfer();
        images.forEach((f) => list.items.add(f));
        await handlePhotoUpload(list.files);
        return;
      }
    }
    // 2. External image (URLs from browsers)
    const uriList = dt.getData('text/uri-list');
    const html = dt.getData('text/html');
    const plain = dt.getData('text/plain');
    const urls = new Set<string>();
    if (uriList) uriList.split(/\r?\n/).forEach((u) => u && !u.startsWith('#') && urls.add(u.trim()));
    if (html) {
      const matches = html.match(/https?:\/\/[^\s"'<>]+/gi) || [];
      matches.forEach((u) => urls.add(u));
    }
    if (plain && /^https?:\/\//i.test(plain.trim())) urls.add(plain.trim());
    if (urls.size === 0) return;
    setUploadingPhoto(true);
    try {
      const added: string[] = [];
      for (const u of urls) {
        const mirrored = await mirrorExternalUrl(u);
        if (mirrored) added.push(mirrored);
      }
      if (added.length) {
        setPhotos((photos) => Array.from(new Set([...photos, ...added])));
        toast.success(`${added.length} תמונות יובאו`);
      } else {
        toast.error('שכפול התמונה מהאתר החיצוני נכשל');
      }
    } finally {
      setUploadingPhoto(false);
    }
  };


  const resolvedSourceUrl =
    sourceUrl ||
    (typeof (meta as JsonRecord).source_url === 'string' ? (meta as JsonRecord).source_url as string : '') ||
    '';
  const sourceOrigin = String((meta as JsonRecord).source_origin ?? '').toLowerCase();
  const isYad2Listing = /yad2\.co\.il/i.test(resolvedSourceUrl);
  const isHomelyListing = !isYad2Listing && (sourceOrigin === 'homely' || String(data?.row?.source ?? '').toLowerCase() === 'homely');
  // Only a real ad page (/realestate/item/...) is a live Yad2 ad. Some imports
  // store a Yad2 *search* URL, which must never look like a link to an ad.
  const isYad2AdUrl = /yad2\.co\.il\/(realestate\/)?item\//i.test(resolvedSourceUrl);
  const yad2Url = isYad2AdUrl ? resolvedSourceUrl : '';
  const originalDate = formatIsoDate(
    typeof meta.published_at === 'string' ? meta.published_at
      : typeof meta.original_published_at === 'string' ? meta.original_published_at
        : typeof (isRecord(meta.homely_raw) ? meta.homely_raw.startdate : null) === 'string'
          ? String((meta.homely_raw as JsonRecord).startdate)
          : null,
  );
  const sourceUpdatedDate = formatIsoDate(
    typeof meta.updated_at_source === 'string' ? meta.updated_at_source
      : typeof (isRecord(meta.homely_raw) ? meta.homely_raw.lastdate : null) === 'string'
        ? String((meta.homely_raw as JsonRecord).lastdate)
        : null,
  );

  /**
   * Manual "סנכרון מ-Yad2": re-reads the ad data for THIS listing and rewrites
   * every field in the database, then refreshes the page from the DB.
   * It goes through `yad2-unlocker`, which serves the shared market pool
   * outside the twice-daily scrape window, so no extra provider calls are made.
   */
  // One manual Yad2 refresh per property per calendar day. The timestamp lives
  // on the listing itself, so the limit holds across devices and sessions.
  const lastManualYad2Sync =
    typeof meta.last_manual_yad2_sync_at === 'string' ? meta.last_manual_yad2_sync_at : null;
  const yad2SyncUsedToday = !!lastManualYad2Sync
    && new Date(lastManualYad2Sync).toDateString() === new Date().toDateString();

  /**
   * Traces the live Yad2 ad for THIS property inside the shared market pool
   * (filled by the twice-daily Bright Data scrape). Used when the stored source
   * is only a Yad2 *search* URL, or when the previous ad URL is gone.
   * Returns the ad URL when a confident address match exists, else null.
   */
  const traceLiveYad2Ad = async (): Promise<string | null> => {
    const city = String(property?.city ?? '').trim();
    const street = String(property?.address ?? '').replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!city || !street) return null;
    const { data: pool } = await supabase
      .from('market_listings')
      .select('source_url, address, house_number, city, rooms, sqm, price, last_seen_at')
      .eq('source', 'yad2')
      .ilike('city', `%${city}%`)
      .order('last_seen_at', { ascending: false })
      .limit(400);
    const houseNumber = String((data?.row as any)?.house_number ?? '').trim();
    const candidates = (pool ?? []).filter((row) => {
      const addr = String(row.address ?? '');
      if (!addr.includes(street.split(' ').slice(0, 2).join(' ')) && !addr.includes(street)) return false;
      if (houseNumber && String(row.house_number ?? '').trim() && String(row.house_number).trim() !== houseNumber) return false;
      return /yad2\.co\.il\/(realestate\/)?item\//i.test(String(row.source_url ?? ''));
    });
    // Prefer the candidate whose rooms + size match the stored property.
    const scored = candidates
      .map((row) => {
        let score = 0;
        if (property?.rooms && Number(row.rooms) === Number(property.rooms)) score += 2;
        if (property?.size_sqm && Math.abs(Number(row.sqm ?? 0) - Number(property.size_sqm)) <= 5) score += 2;
        if (property?.price && Math.abs(Number(row.price ?? 0) - Number(property.price)) <= Number(property.price) * 0.05) score += 1;
        return { row, score };
      })
      .sort((a, b) => b.score - a.score);
    return scored.length ? String(scored[0].row.source_url) : null;
  };

  const syncFromYad2 = async () => {
    if (!property?.id || syncingSource) return;
    if (yad2SyncUsedToday) {
      toast.info('רענון מיד2 זמין פעם ביום לכל נכס', {
        description: 'נתוני יד2 מתרעננים גם אוטומטית פעמיים ביום.',
      });
      return;
    }
    setSyncingSource(true);
    const toastId = toast.loading('מסנכרן את נתוני הנכס מ-Yad2…');
    try {
      // When no direct ad URL is stored (or it points at a search page), first
      // trace the live ad for this exact property and persist it.
      let adUrl = yad2Url;
      let traced = false;
      if (!adUrl) {
        const found = await traceLiveYad2Ad();
        if (found) {
          adUrl = found;
          traced = true;
          await supabase.from('listings').update({ source_url: found }).eq('id', property.id);
        }
      }
      if (!adUrl) {
        toast.error('לא נמצאה מודעה חיה ביד2 לנכס הזה', {
          id: toastId,
          description: 'המודעה כנראה הוסרה מיד2. הנתונים שמוצגים הם הנתונים השמורים במערכת.',
        });
        return;
      }

      const tasks: Promise<unknown>[] = [
        supabase.functions.invoke('listings-metadata-backfill', {
          body: { listing_ids: [property.id], force: true },
        }),
        supabase.functions.invoke('yad2-unlocker', {
          body: { url: adUrl, limit: 1 },
        }),
      ];
      const results = await Promise.allSettled(tasks);
      const failed = results.find(
        (r) => r.status === 'rejected' || (r.value as { error?: unknown } | null)?.error,
      );
      // Stamp the daily limit regardless of partial failures so a broken source
      // cannot be hammered repeatedly.
      const { data: fresh } = await supabase
        .from('listings')
        .select('source_metadata')
        .eq('id', property.id)
        .maybeSingle();
      const freshMeta = isRecord(fresh?.source_metadata) ? fresh!.source_metadata : {};
      await supabase
        .from('listings')
        .update({
          source_metadata: { ...freshMeta, last_manual_yad2_sync_at: new Date().toISOString() } as never,
        })
        .eq('id', property.id);
      await qc.refetchQueries({ queryKey: ['property-detail', id] });
      qc.invalidateQueries({ queryKey: ['listings'] });
      qc.invalidateQueries({ queryKey: ['properties-search'] });
      if (failed) {
        toast.error('הסנכרון הושלם חלקית', {
          id: toastId,
          description: 'חלק מהשדות לא התעדכנו. נתוני יד2 מתרעננים גם אוטומטית פעמיים ביום.',
        });
      } else {
        toast.success(traced ? 'המודעה החיה ביד2 נמצאה והנתונים סונכרנו' : 'נתוני הנכס סונכרנו', { id: toastId });
      }
    } catch (e: any) {
      toast.error('הסנכרון נכשל', { id: toastId, description: e?.message ?? String(e) });
    } finally {
      setSyncingSource(false);
    }
  };

  const openCommunicationCards = () => {
    setCommunicationOpenKey((value) => value + 1);
    window.requestAnimationFrame(() => {
      communicationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <div className={`px-3 pb-3 ${editMode ? 'pt-6' : 'pt-[10px]'} sm:px-6 sm:pb-6 space-y-6`} dir="rtl">
      {/* Background sync is NEVER blocking: the whole page stays interactive and
          a subtle corner pill reports honest progress (no fake 100%). */}
      {hydrating && <BackgroundSyncPill />}




      {/* The management controls are the single action bar for every internal
          property page. A spacer sits at the start (right in RTL) and the
          action bar is pinned to the top-left corner, 10px below the blue hero
          while the property content scrolls underneath. */}
      <div className={`property-action-bar sticky ${editMode ? 'top-3' : 'top-[-10px]'} z-30 flex min-h-10 items-center justify-between gap-2 pointer-events-none`}>
        <span aria-hidden className="flex-1" />
        <div className={`relative top-[15px] pointer-events-auto flex max-w-full flex-nowrap overflow-x-auto items-center justify-end gap-2 rounded-md border border-border/70 bg-background/95 px-2 pt-1 shadow-xs backdrop-blur supports-[backdrop-filter]:bg-background/85 ${clientMatchOpen ? 'pb-[18px]' : 'pb-1'}`}>
        {!editMode ? (
          <>

            {/* Borderless refresh comes first, the Yad2 mark after it. The
                refresh also traces the live ad when only a search URL exists,
                so it shows for every Yad2-sourced property. Once per day. */}
            {isYad2Listing && (
              <Button
                size="icon"
                variant="ghost"
                onClick={syncFromYad2}
                disabled={syncingSource || yad2SyncUsedToday}
                aria-label="רענון נתונים מיד2"
                title={yad2SyncUsedToday ? 'הרענון מיד2 בוצע היום. זמין שוב מחר' : 'רענון כל פרטי הנכס מיד2 (פעם ביום)'}
                className="h-8 w-8 border-0 text-primary hover:bg-primary/10 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${syncingSource ? 'animate-spin' : ''}`} />
              </Button>
            )}

            {/* Only a real ad page gets the Yad2 mark; the liveness probe hides
                it once the ad is confirmed gone. */}
            {yad2Url && liveYad2Status !== 'gone' && (
              <a href={yad2Url} target="_blank" rel="noopener noreferrer" aria-label="צפייה במודעה המקורית ביד2" title="צפייה במודעה המקורית ביד2" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition hover:bg-muted">
                <Yad2Icon className="h-5 w-5" />
              </a>
            )}

            {homelyConnected && isHomelyListing && resolvedSourceUrl && (
              <a href={resolvedSourceUrl} target="_blank" rel="noopener noreferrer" aria-label="צפייה במודעה המקורית ב-Homely" title="צפייה במודעה המקורית ב-Homely" className="inline-flex h-7 w-7 items-center justify-center rounded border border-primary text-sm font-extrabold text-primary transition hover:bg-primary hover:text-primary-foreground">H</a>
            )}
            {!isYad2Listing && !isHomelyListing && resolvedSourceUrl && (
              <a href={resolvedSourceUrl} target="_blank" rel="noopener noreferrer" aria-label="צפייה במקור" title="צפייה במקור" className="text-muted-foreground transition hover:text-primary"><ExternalLink className="h-5 w-5" /></a>
            )}
            <Button size="icon" variant="ghost" onClick={() => setNavIntent({ ...CAMPAIGN_INTENT_COPY, go: () => navigate(`/campaigns?tab=create&channel=facebook&properties=${property.id}&listing=${property.id}`, { state: returnState() }) })} aria-label="צור קמפיין לנכס" title="צור קמפיין לנכס" className="h-8 w-8 shrink-0 text-primary"><Megaphone className="h-5 w-5" /></Button>
            <ConfirmNavigationDialog intent={navIntent} onClose={() => setNavIntent(null)} />
            <PropertyShareMenu results={[{ key: property.id, localId: property.id, source: 'mine', title: property.title ?? null, address: property.address ?? null, city: property.city ?? null, price: typeof property.price === 'number' ? property.price : null, rooms: property.rooms ?? null, size_sqm: property.size_sqm ?? null, property_type: property.property_type ?? null, listing_type: Number(property.price) < 50_000 ? 'rent' : 'sale', photos } as any]} iconOnly variant="ghost" open={shareMenuOpen} onOpenChange={setShareMenuOpen} />
            {property.id && <ClientMatchButton listingId={property.id} inline open={clientMatchOpen} onOpenChange={setClientMatchOpen} />}
            <Button size="icon" variant="ghost" onClick={openCommunicationCards} aria-label="פתיחת הערות ותקשורת" title="פתיחת הערות ותקשורת" className="h-8 w-8 text-muted-foreground"><NotebookPen className="h-5 w-5" /></Button>
            <Button size="icon" variant="ghost" onClick={() => setEditMode(true)} aria-label="עריכת נכס" title="עריכת נכס" className="h-8 w-8 text-muted-foreground"><Pencil className="h-5 w-5" /></Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={async () => {
                if (!property.id || !window.confirm('למחוק את הנכס לצמיתות מהמאגר?')) return;
                const { data: deleted, error } = await supabase.from('listings').delete().eq('id', property.id).select('id');
                if (error || !deleted?.length) { toast.error('מחיקת הנכס נכשלה'); return; }
                toast.success('הנכס נמחק');
                qc.invalidateQueries({ queryKey: ['listings'] });
                qc.invalidateQueries({ queryKey: ['properties-search'] });
                navigate(detailState?.returnTo || (location.pathname.startsWith('/my-ads/') ? '/my-ads' : '/properties'));
              }}
              aria-label="מחיקת נכס"
              title="מחיקת נכס"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
            ><Trash2 className="h-5 w-5" /></Button>
          </>
        ) : (
          <>
            <Button size="icon" variant="ghost" onClick={requestExitEditMode} disabled={saving} aria-label="ביטול" title="ביטול" className="h-8 w-8 text-muted-foreground hover:text-destructive"><X className="h-5 w-5" /></Button>
            <Button size="icon" variant="ghost" onClick={handleSave} disabled={saving} aria-label="שמירה" title="שמירה" className="h-8 w-8 text-primary"><Save className="h-5 w-5" /></Button>
          </>
        )}
        </div>
      </div>

      {property.id && clientMatchOpen && <ClientMatchInlineResults listingId={property.id} />}

      <PropertyAdvertiserHeader key={property.id} listingId={property.id} override={editMode ? advertiserEdit ?? readAdvertiserOverride(data?.meta) : readAdvertiserOverride(data?.meta)} editing={editMode} onChange={setAdvertiserEdit} />

      {/* Headline · neighborhood · price */}
      <header className="space-y-2">
        {editMode && form ? (
          <Input dir="rtl" aria-label="כותרת הנכס" placeholder="כותרת הנכס" value={form.title} onChange={(e) => setField('title', e.target.value)} className="text-[17px] font-bold leading-snug md:text-[17px]" />
        ) : <PublicAdHeading title={dynamicHeadline} price={!editMode ? property.price > 0 ? formatPrice(property.price) : 'פרטים חסרים' : undefined} dealType={isRent ? 'rent' : 'sale'} />}
        {editMode && form && <PriceInput value={form.price} onChange={(e) => setField('price', e.target.value)} className="max-w-xs" />}
        {pricePerMeter && <p className="text-sm text-muted-foreground">({pricePerMeter} ₪ למ״ר)</p>}


        {(originalDate || sourceUpdatedDate) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {originalDate && <span>פורסם: {originalDate}</span>}
            {sourceUpdatedDate && <span>עודכן: {sourceUpdatedDate}</span>}
          </div>
        )}

      </header>

      {/* Gallery + sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {/* The frame always renders when a source exists, so the arrows are
              available to trigger the lazy gallery pull. */}
          {(main || editMode || sourceUrl) && (

            <Card className="overflow-hidden">
              <div
                className="aspect-[16/10] bg-muted relative"
                onClick={editMode ? undefined : () => { void ensureGalleryLoaded(); }}
                role={editMode ? undefined : 'button'}
                tabIndex={editMode ? undefined : 0}
                onKeyDown={editMode ? undefined : (e) => { if (e.key === 'Enter') void ensureGalleryLoaded(); }}
              >
                {main && isVideoMedia(main) ? (
                  <video
                    src={main}
                    controls
                    playsInline
                    preload="metadata"
                    onClick={(e) => e.stopPropagation()}
                    className="h-full w-full bg-black object-contain"
                  />
                ) : main ? (
                  <ProgressiveImage
                    src={main}
                    alt={dynamicHeadline}
                    eager
                    placeholderSrc={photos[activePhoto - 1] ?? undefined}
                    className="h-full w-full"
                  />
                ) : (meta as any)?.media_status === 'images_unavailable' ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-muted-foreground">
                    <ImageIcon className="h-10 w-10" />
                    <div className="text-xl font-medium text-foreground">תמונות לא זמינות עבור נכס זה</div>
                    <div className="text-lg">צרו קשר עם הסוכן לפרטים נוספים ולתמונות מלאות</div>
                  </div>
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                    <ImageIcon className="h-10 w-10" />
                  </div>
                )}


                {(photos.length > 1 || !editMode) && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); void stepPhoto(-1); }}
                      disabled={!editMode && pullingImages}
                      aria-label="התמונה הקודמת"
                      title="התמונה הקודמת"
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-background/80 text-foreground shadow-sm hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); void stepPhoto(1); }}
                      disabled={!editMode && pullingImages}
                      aria-label="התמונה הבאה"
                      title="התמונה הבאה"
                      className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-background/80 text-foreground shadow-sm hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>

                    {/* Total images available on the SOURCE page, even if not imported yet. */}
                    {!editMode && totalSourcePhotos > 0 && (
                      <span className="absolute top-2 right-2 rounded-full bg-black/70 px-2.5 py-1 text-xs font-bold leading-none text-white tabular-nums">
                        {photos.length > 0 ? `${activePhoto + 1}/${totalSourcePhotos}` : totalSourcePhotos}
                      </span>
                    )}

                    {/* Non-blocking image loader: progress only, no click-blocking scrim. */}
                    {!editMode && pullingImages && (
                      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-background/90 p-1.5 shadow-sm ring-1 ring-border">
                        <ProgressRing value={imageProgress} size={44} strokeWidth={4} />
                      </span>
                    )}
                  </>
                )}
              </div>

            </Card>
          )}
          {(photos.length > 1 || editMode) && (
            <div
              ref={thumbStripRef}
                onMouseDown={editMode ? undefined : onThumbDragStart}
              onMouseMove={onThumbDragMove}
              onMouseUp={onThumbDragEnd}
              onMouseLeave={onThumbDragEnd}
              className="flex cursor-grab gap-2 overflow-x-auto overscroll-x-contain pb-1 select-none active:cursor-grabbing [scrollbar-width:thin]"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {photos.map((p, i) => (
                <div key={p} className="w-32 shrink-0">
                <button
                  key={`${p}-${i}`}
                  type="button"
                  onClick={() => { if (thumbDragRef.current.moved) { thumbDragRef.current.moved = false; return; } setActivePhoto(i); }}
                  className={`relative h-20 w-32 shrink-0 overflow-hidden rounded-md border-2 transition-all ${
                    i === activePhoto ? 'border-primary' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  {isVideoMedia(p) ? (
                    <video src={p} muted preload="metadata" className="h-full w-full bg-black object-cover" />
                  ) : (
                    <img src={p} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" draggable={false} />
                  )}
                  {editMode && (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => { e.stopPropagation(); setPhotos((list) => list.filter((_, index) => index !== i)); }}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); setPhotos((list) => list.filter((_, index) => index !== i)); } }}
                      className="absolute left-1 top-1 inline-flex h-7 w-7 items-center justify-center rounded-full bg-background/90 text-destructive shadow-sm"
                      aria-label="מחק תמונה"
                      title="מחק תמונה"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
                {editMode && form?.photos.includes(p) && (
                  <div className="flex items-center justify-between gap-1 pt-1">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={form.photos.indexOf(p) === 0 || saving} onClick={() => movePhoto(p, -1)} aria-label={`העבר תמונה ${i + 1} ימינה`} title="העבר ימינה"><ChevronRight className="h-4 w-4" /></Button>
                    <span className="text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={form.photos.indexOf(p) === form.photos.length - 1 || saving} onClick={() => movePhoto(p, 1)} aria-label={`העבר תמונה ${i + 1} שמאלה`} title="העבר שמאלה"><ChevronLeft className="h-4 w-4" /></Button>
                  </div>
                )}
                </div>
              ))}
            </div>
          )}
          {editMode && form && (
            <Card className="p-4 sm:p-5 space-y-3">
              <h2 className="text-2xl font-bold text-primary">תמונות הנכס</h2>
              <div
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onDrop={handlePhotoDrop}
                className="rounded-md border-2 border-dashed border-primary/30 bg-primary/5 p-3 flex items-center gap-2"
              >
                <label
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md border border-input bg-background hover:bg-accent hover:text-accent-foreground"
                  aria-label="העלה קבצי תמונה"
                  title="העלה קבצי תמונה"
                >
                  <Upload className={`h-4 w-4 ${uploadingPhoto ? 'animate-pulse' : ''}`} />
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => handlePhotoUpload(e.target.files)}
                    disabled={uploadingPhoto}
                  />
                </label>
                <div className="relative flex-1">
                  <Input
                    value={form.photo_url_draft}
                    onChange={(e) => setField('photo_url_draft', e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPhotoUrl(); } }}
                    placeholder="הדבקת קישור לתמונה או גרירה מדפדפן"
                    className="text-right pl-10"
                  />
                  <button
                    type="button"
                    onClick={addPhotoUrl}
                    disabled={!form.photo_url_draft.trim() || uploadingPhoto}
                    aria-label="הוסף קישור לתמונה"
                    title="הוסף קישור לתמונה"
                    className="absolute left-1 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-primary hover:bg-primary/10 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          )}


          {/* Specs grid — edit mode only */}
          {editMode && form && (
          <Card className="p-4 sm:p-5">
            <h2 className="text-[19px] font-bold text-primary mb-4">מאפייני הנכס</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <Field label="חדרים"><Input type="number" step="0.5" value={form.rooms} onChange={(e) => setField('rooms', e.target.value)} /></Field>
                <Field label='שטח (מ"ר)'><Input type="number" value={form.sqm} onChange={(e) => setField('sqm', e.target.value)} /></Field>
                <Field label="קומה"><Input type="number" value={form.floor} onChange={(e) => setField('floor', e.target.value)} /></Field>
                <Field label='סה"כ קומות'><Input type="number" value={form.total_floors} onChange={(e) => setField('total_floors', e.target.value)} /></Field>
                <Field label="שנת בנייה"><Input type="number" value={form.year_built} onChange={(e) => setField('year_built', e.target.value)} /></Field>
                <Field label="סוג נכס">
                  <select
                    value={form.property_type}
                    onChange={(e) => setField('property_type', e.target.value)}
                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-xl"
                  >
                    {PROPERTY_TYPE_OPTIONS.map((pt) => (
                      <option key={pt} value={pt}>{PROPERTY_TYPE_LABELS_HE[pt] || pt}</option>
                    ))}
                  </select>
                </Field>
                <Field label="עיר"><Input value={form.city} onChange={(e) => setField('city', e.target.value)} /></Field>
                <Field label="שכונה"><Input value={form.neighborhood} onChange={(e) => setField('neighborhood', e.target.value)} /></Field>
                <Field label="כתובת"><Input value={form.address} onChange={(e) => setField('address', e.target.value)} /></Field>
                <Field label="מספר בית"><Input value={form.house_number} onChange={(e) => setField('house_number', e.target.value)} /></Field>
                <Field label="מספר דירה"><Input value={form.apartment_number} onChange={(e) => setField('apartment_number', e.target.value)} /></Field>
                <Field label="שם הפרויקט"><Input value={form.project_name} onChange={(e) => setField('project_name', e.target.value)} /></Field>
                <Field label="סוג עסקה">
                  <select
                    value={form.deal_type}
                    onChange={(e) => setField('deal_type', e.target.value)}
                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-xl"
                  >
                    <option value="sale">מכירה</option>
                    <option value="rent">השכרה</option>
                  </select>
                </Field>
                <Field label="סטטוס">
                  <select
                    value={form.status}
                    onChange={(e) => setField('status', e.target.value)}
                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-xl"
                  >
                    <option value="">—</option>
                    <option value="pending">ממתין לאישור</option>
                    <option value="live">פעיל</option>
                    <option value="discarded">נגנז</option>
                  </select>
                </Field>
                <Field label="ועד בית (לחודש)"><Input type="number" value={form.vaad_bayit} onChange={(e) => setField('vaad_bayit', e.target.value)} /></Field>
                <Field label="ארנונה (לחודשיים)"><Input type="number" value={form.arnona_bimonthly} onChange={(e) => setField('arnona_bimonthly', e.target.value)} /></Field>
                <Field label="מספר תשלומים"><Input type="number" value={form.payments} onChange={(e) => setField('payments', e.target.value)} /></Field>
                <Field label="תאריך כניסה"><Input value={form.entry_date} onChange={(e) => setField('entry_date', e.target.value)} placeholder="מיידי / 01/08/2026" /></Field>
                <Field label="פנוי מתאריך"><Input type="date" value={form.available_from} onChange={(e) => setField('available_from', e.target.value)} /></Field>
                <Field label="חניות"><Input type="number" min={0} value={form.parking} onChange={(e) => setField('parking', e.target.value)} /></Field>
                <Field label="קישור מקור / יד2"><Input value={form.source_url} onChange={(e) => setField('source_url', e.target.value)} dir="ltr" className="text-left" /></Field>
                <div className="col-span-2 sm:col-span-3">
                  <Field label="מאפיינים (מופרדים בפסיק)">
                    <Input value={form.features_text} onChange={(e) => setField('features_text', e.target.value)} placeholder="משופץ, נוף לים, מטבח חדש" />
                  </Field>
                </div>

                <div className="col-span-2 sm:col-span-3 border-t pt-3">
                  <PropertyFeatureMenus
                    selected={[
                      ...(Object.entries(BASE_FEATURE_LABELS) as [keyof typeof BASE_FEATURE_LABELS, string][]).filter(([k]) => form[k]).map(([, l]) => l),
                      ...form.extra_features,
                    ]}
                    onToggle={(label, on) => {
                      const baseKey = (Object.entries(BASE_FEATURE_LABELS) as [keyof typeof BASE_FEATURE_LABELS, string][]).find(([, l]) => l === label)?.[0];
                      if (baseKey) setBoolField(baseKey, on);
                      else setForm((f) => f ? { ...f, extra_features: toggleFeature(f.extra_features, label, on) } : f);
                    }}
                  />
                </div>
              </div>
          </Card>
          )}


          {/* Descriptions — every text field on the listing is editable */}
          {editMode && form && (
            <Card className="space-y-4 p-4 sm:p-5">
              <Field label="תיאור ראשי">
                <Textarea dir="rtl" rows={8} value={form.description} onChange={(e) => setField('description', e.target.value)} />
              </Field>
              <Field label="תיאור קצר">
                <Textarea dir="rtl" rows={3} value={form.short_description} onChange={(e) => setField('short_description', e.target.value)} />
              </Field>
              <Field label="תיאור מלא (מהמקור)">
                <Textarea dir="rtl" rows={10} value={form.long_description} onChange={(e) => setField('long_description', e.target.value)} />
              </Field>
            </Card>
          )}


          {!editMode && documents.length > 0 && (
            <Card className="p-4 sm:p-5">
              <h2 className="text-2xl font-bold text-primary mb-3">מסמכים</h2>
              <ul className="space-y-2">
                {documents.map((d, i) => (
                  <li key={`${d.url}-${i}`} className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-3 py-2 hover:bg-muted/40">
                    <span className="text-xl text-foreground truncate">{d.name}</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={d.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-lg font-semibold text-primary hover:underline"
                      >
                        צפה
                      </a>
                      <a
                        href={d.url}
                        download
                        className="text-lg font-semibold text-primary hover:underline"
                      >
                        הורד
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {!editMode && financialEntries.length > 0 && (
            <Card className="p-4 sm:p-5">
              <h2 className="text-2xl font-bold text-primary mb-3 inline-flex items-center gap-2">
                <Receipt className="h-4 w-4" /> פרטים פיננסיים
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {financialEntries.map(([k, v]) => (
                  <Spec key={k} icon={Receipt} label={META_LABELS[k] || k} value={formatMetaValue(k, v)} />
                ))}
              </div>
            </Card>
          )}

          {!editMode && (
            <PropertyFeatureBadges
              sources={[
                Array.isArray(data?.row?.features)
                  ? Object.fromEntries((data.row.features as unknown[])
                    .filter((value): value is string => typeof value === 'string')
                    .map((value) => [value, true]))
                  : (isRecord(data?.row?.features) ? data.row.features : null),
                isRecord(data?.row?.attributes) ? data.row.attributes : null,
                isRecord(data?.row?.additional_details) ? data.row.additional_details : null,
                isRecord(data?.row?.source_metadata) ? data.row.source_metadata : null,
                data?.rich?.amenities,
                data?.rich?.additional,
              ]}
              flags={{ elevator: data?.row?.elevator, parking: data?.row?.parking }}
            />
          )}

          {!editMode && data?.rich && (
            <PropertyRichDetailsCard
              aboutText={data.rich.about}
              aboutBlocks={data.rich.aboutBlocks}
              furniture={data.rich.furniture}
              additional={data.rich.additional}
              amenities={data.rich.amenities}
              priceHistory={data.rich.priceHistory}
              latitude={data.rich.latitude}
              longitude={data.rich.longitude}
              addressLabel={fullPropertyAddress({ address: property.address, city: property.city, neighborhood, house_number: (data?.row as any)?.house_number, apartment_number: (data?.row as any)?.apartment_number })}
              pending={hydrating}
              listingId={property.id}
              meta={isRecord(data?.row?.source_metadata) ? data.row.source_metadata : {}}
              onSaved={() => qc.invalidateQueries({ queryKey: ['property-detail', id] })}
            />

          )}

          {!editMode && (
            <PropertyYad2SectionsCard
              listingId={property.id}
              sourceUrl={resolvedSourceUrl || sourceUrl || null}
              sections={(isRecord(meta) && isRecord((meta as any).yad2_sections)
                ? ((meta as any).yad2_sections as Yad2Sections)
                : null)}
              propertyAddress={fullPropertyAddress({ address: property.address, city: property.city, neighborhood, house_number: (data?.row as any)?.house_number, apartment_number: (data?.row as any)?.apartment_number })}
            />
          )}

          {/* Interactive map: coordinates when stored, street address otherwise.
              Yad2 listings show it only with real coordinates to keep the view clean. */}
          {(!isYad2Listing || (Number(data?.rich?.latitude) && Number(data?.rich?.longitude))) ? <section className="space-y-2">
            <h2 className="text-sm font-bold text-foreground">מיקום הנכס</h2>
            <WorkspacePropertiesMap
              properties={
                Number.isFinite(Number(data?.rich?.latitude)) && Number(data?.rich?.latitude) !== 0
                  && Number.isFinite(Number(data?.rich?.longitude)) && Number(data?.rich?.longitude) !== 0
                  ? [{
                    id: property.id,
                    title: fullPropertyAddress({ address: property.address, city: property.city, neighborhood, house_number: (data?.row as any)?.house_number, apartment_number: (data?.row as any)?.apartment_number }),
                    latitude: Number(data?.rich?.latitude),
                    longitude: Number(data?.rich?.longitude),
                    dealType: isRent ? 'rent' : 'sale',
                    price: property.price,
                    rooms: property.rooms,
                    imageUrl: photos[0],
                  }]
                  : []
              }
              selectedId={property.id}
              onSelect={() => undefined}
              fallbackAddress={addressMapQuery({ address: property.address, city: property.city, neighborhood, house_number: (data?.row as any)?.house_number, apartment_number: (data?.row as any)?.apartment_number })}
            />
          </section> : null}

          {!editMode && !isYad2Listing && (
            <AreaMarketFactsCard
              city={property.city}
              neighborhood={neighborhood || null}
              dealType={Number(property.price) < 50_000 ? 'rent' : 'sale'}
              listingId={property.id}
            />
          )}

          {!editMode && (
            <div ref={communicationRef} className="scroll-mt-24 space-y-4">
            <QuickMessageCard
              scope="listing"
              listingId={property.id}
              collapsible
              forceOpenKey={communicationOpenKey}
              vars={{
                city: property.city,
                property: (property as any).property_title || (property as any).address || property.city,
                price: property.price ? Number(property.price).toLocaleString('he-IL') : '',
              }}
            />
            <SmartTimelineCard listingId={property.id} title="ציר זמן הנכס" collapsible forceOpenKey={communicationOpenKey} />
            </div>
          )}



          {projectName && !editMode && (
            <ProjectAlternativesCard
              currentListingId={property.id}
              projectName={projectName}
            />
          )}
        </div>

        <aside className="space-y-4">
          {property.agent && (
            <Card className="p-5">
              <h2 className="text-xl font-bold text-muted-foreground uppercase tracking-wider mb-4">הסוכן המטפל</h2>
              <div className="flex items-center gap-3 mb-4">
                <div className="h-14 w-14 rounded-full bg-primary/10 grid place-items-center text-primary font-bold text-2xl">
                  {property.agent.name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-foreground truncate">{property.agent.name}</p>
                  {property.agent.agency && (
                    <p className="text-lg text-muted-foreground truncate">{property.agent.agency}</p>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <a href={`tel:${property.agent.phone}`} className="flex items-center gap-2 text-xl text-foreground hover:text-primary transition-colors">
                  <Phone className="h-4 w-4 text-primary" /> <span dir="ltr">{formatPhoneDisplay(property.agent.phone)}</span>
                </a>
                <a href={`mailto:${property.agent.email}`} className="flex items-center gap-2 text-xl text-foreground hover:text-primary transition-colors">
                  <Mail className="h-4 w-4 text-primary" /> {property.agent.email}
                </a>
              </div>
              <div className="mt-5 grid gap-2">
                <Button className="w-full gap-2" onClick={() => setShareOpen(true)}>
                  <Send className="h-4 w-4" /> שתף עם מתעניין
                </Button>
                <Button variant="outline" className="w-full gap-2" asChild>
                  <a href={`tel:${property.agent.phone}`}>
                    <Phone className="h-4 w-4" /> התקשר לסוכן
                  </a>
                </Button>
              </div>
            </Card>
          )}
        </aside>
      </div>

      <ShareWithLeadDialog
        property={property}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </div>
  );
}

/** Slim, smooth top-of-page progress bar shown while property data streams in. */
function TopProgressBar({ value }: { value: number }) {
  return (
    <div className="fixed inset-x-0 top-0 z-50 h-1 bg-muted">
      <div
        className="h-full bg-primary transition-[width] duration-200 ease-out"
        style={{ width: `${Math.max(4, Math.min(100, value))}%` }}
      />
    </div>
  );
}

function Spec({ icon: Icon, label, value }: { icon: typeof BedDouble; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="h-[18px] w-[18px] text-primary mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="text-[17px] text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className="text-[20px] font-semibold text-foreground truncate">{value}</p>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-[22px] text-muted-foreground uppercase tracking-wide block">{label}</label>
      {children}
    </div>
  );
}
