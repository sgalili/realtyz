import { createPortal } from 'react-dom';
import { PropertyAttributeControls } from './PropertyAttributeControls';
import { formattedNumber, normalizePropertyAttributes, propertyTypeOptions } from '@/lib/propertyAttributes';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { nextBlockedKeys } from '@/lib/mediaBlocklist';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Upload, X, Video, ArrowRight, ArrowLeft, Check, ChevronUp, Pencil } from 'lucide-react';
import {
  PROPERTY_TYPE_LABELS_HE,
  type PropertyType,
  type HomelyProperty,
  type ListingType,
} from '@/lib/homelyMockProperties';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { normalizeImageUrls, useVisibleImageUrls } from '@/lib/imageHealth';
import { uploadMediaToLibrary } from '@/lib/mediaUpload';
import WorkspacePropertiesMap from '@/components/properties/WorkspacePropertiesMap';
import PropertyAdvertiserHeader, { readAdvertiserOverride, type AdvertiserOverride } from '@/components/properties/PropertyAdvertiserHeader';
import { addressMapQuery, fullPropertyAddress } from '@/lib/fullAddress';

const CONDITION_OPTIONS: { value: string; label: string }[] = [
  { value: 'new', label: 'חדש מקבלן' },
  { value: 'renovated', label: 'משופץ' },
  { value: 'good', label: 'שמור' },
  { value: 'needs_renovation', label: 'דורש שיפוץ' },
];

interface Props {
  property: HomelyProperty | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSaved?: () => void;
  /** Inside the open property card instead of a window. */
  inline?: boolean;
  /** Inside the property's tools panel: no own head, and the save button goes into the panel's title row (shown only after a change). */
  saveSlot?: string;
}

export function EditPropertyDialog({ property, open, onOpenChange, onSaved, inline = false, saveSlot }: Props) {
  const [slotEl, setSlotEl] = useState<Element | null>(null);
  useEffect(() => { if (saveSlot) setSlotEl(document.querySelector(`[data-edit-save-slot="${saveSlot}"]`)); }, [saveSlot, open]);
  // The fresh row read when editing starts: its saved photos, metadata and features are merged, never dropped.
  const rowRef = useRef<Record<string, any> | null>(null);
  const [listingType, setListingType] = useState<ListingType>('sale');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  /** Inline editing shows the save button only once something was actually changed. */
  const [dirty, setDirty] = useState(false);
  const [price, setPrice] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('apartment');
  const [rooms, setRooms] = useState('');
  const [sqm, setSqm] = useState('');
  const [floor, setFloor] = useState('');
  const [totalFloors, setTotalFloors] = useState('');
  const [yearBuilt, setYearBuilt] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [balconySqm, setBalconySqm] = useState('');
  const [condition, setCondition] = useState<string>('');
  const [directions, setDirections] = useState('');
  const [attributes,setAttributes] = useState<Record<string,unknown>>({});
  const [parking, setParking] = useState(false);
  const [elevator, setElevator] = useState(false);
  // Exclusivity is only what the broker marks here; an imported ad's own flag never counts.
  const [brokerExclusive, setBrokerExclusive] = useState(false);
  // The advertiser shown on the property (office, logo, broker, photo), editable on every property.
  const [advertiserEdit, setAdvertiserEdit] = useState<AdvertiserOverride | null>(null);
  // The advertiser as loaded (or as first filled in from the property), so only a real change is saved.
  const advertiserStart = useRef<string | null>(null);
  const [balcony, setBalcony] = useState(false);
  const [safeRoom, setSafeRoom] = useState(false);
  const [storage, setStorage] = useState(false);
  const [airConditioning, setAirConditioning] = useState(false);
  const [accessible, setAccessible] = useState(false);
  const [renovated, setRenovated] = useState(false);
  const [furnished, setFurnished] = useState(false);
  const [bars, setBars] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [videos, setVideos] = useState<string[]>([]);
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleUpload = async (files: FileList | null, kind: 'photo' | 'video') => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { toast.error('יש להתחבר'); return; }
      const uploaded: string[] = [];
      for (const f of Array.from(files)) {
        const row = await uploadMediaToLibrary({
          userId: auth.user.id,
          fileName: f.name,
          data: f,
          mimeType: f.type,
          source: 'edit_property_upload',
        });
        if (row?.public_url) uploaded.push(row.public_url);
      }
      if (kind === 'photo') setPhotos((prev) => [...prev, ...uploaded]);
      else setVideos((prev) => [...prev, ...uploaded]);
      toast.success(`הועלו ${uploaded.length} קבצים`);
    } catch (e: any) {
      toast.error(`שגיאת העלאה: ${e.message ?? e}`);
    } finally {
      setUploading(false);
    }
  };

  const hydrateFromRow = (p: any) => {
    const meta = p.source_metadata ?? {};
    const featObj = Array.isArray(p.features) ? (p.features[0] ?? {}) : (p.features ?? {});
    const extras = (featObj && typeof featObj === 'object' ? featObj.extras : null) ?? {};
    setAttributes(normalizePropertyAttributes({...featObj,...extras,...(p.attributes ?? {})}));
    setListingType((p.deal_type ?? p.listing_type ?? featObj?.listing_type) === 'rent' ? 'rent' : 'sale');
    setTitle(p.title ?? p.property_title ?? '');
    setDescription(p.description ?? '');
    setPrice((p.price ?? p.asking_price) ? String(p.price ?? p.asking_price) : '');
    setCity(p.city ?? '');
    setAddress(p.address ?? '');
    setPropertyType((p.property_type ?? featObj?.property_type) ?? 'apartment');
    setRooms((p.rooms ?? null) != null ? String(p.rooms) : '');
    setSqm((p.size_sqm ?? p.sqm) != null ? String(p.size_sqm ?? p.sqm) : '');
    setFloor(p.floor != null ? String(p.floor) : '');
    setTotalFloors(p.total_floors != null ? String(p.total_floors) : (extras.total_floors != null ? String(extras.total_floors) : ''));
    const yb = p.year_built ?? featObj?.year_built;
    setYearBuilt(yb != null ? String(yb) : '');
    setNeighborhood(p.neighborhood ?? '');
    setBalconySqm(extras.balcony_sqm != null ? String(extras.balcony_sqm) : '');
    setCondition(extras.condition ?? '');
    setDirections(extras.directions ?? '');
    setParking(Boolean(p.parking ?? extras.parking));
    setElevator(Boolean(p.elevator ?? extras.elevator));
    setBrokerExclusive(meta?.advertiser_override?.exclusive === true);
    const loadedAdvertiser = readAdvertiserOverride(meta);
    setAdvertiserEdit(loadedAdvertiser);
    advertiserStart.current = loadedAdvertiser ? JSON.stringify(loadedAdvertiser) : null;
    setBalcony(Boolean(extras.balcony));
    setSafeRoom(Boolean(extras.safe_room));
    setStorage(Boolean(extras.storage));
    setAirConditioning(Boolean(extras.air_conditioning));
    setAccessible(Boolean(extras.accessible));
    setRenovated(Boolean(extras.renovated));
    setFurnished(Boolean(extras.furnished));
    setBars(Boolean(extras.bars));
    const existingPhotos = (p as any).media_photos ?? p.photos ?? meta.photos;
    setPhotos(Array.isArray(existingPhotos) ? normalizeImageUrls(existingPhotos) : []);
    const rawVideos = meta.videos ?? (p as any).videos ?? [];
    setVideos(Array.isArray(rawVideos) ? rawVideos.filter((u: unknown): u is string => typeof u === 'string') : []);
    const lat = Number((p as any).latitude);
    const lng = Number((p as any).longitude);
    setLatitude(Number.isFinite(lat) && lat !== 0 ? lat : null);
    setLongitude(Number.isFinite(lng) && lng !== 0 ? lng : null);
  };

  const { visible: visiblePhotos, markBroken } = useVisibleImageUrls(photos);

  const movePhoto = (url: string, offset: number) => {
    setPhotos(current => {
      const from = current.indexOf(url);
      const to = from + offset;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      next.splice(from, 1);
      next.splice(to, 0, url);
      return next;
    });
  };

  useEffect(() => {
    if (visiblePhotos.length !== photos.length) setPhotos(visiblePhotos);
  }, [visiblePhotos, photos.length]);

  useEffect(() => {
    if (!property || !open) return;
    setDirty(false);
    hydrateFromRow(property);
    // Fetch fresh full row from DB so extras / parking / elevator / features
    // round-trip correctly even when the list view stripped them.
    (async () => {
      const { data } = await supabase
        .from('listings')
        .select('property_title, description, long_description, short_description, attributes, additional_details, asking_price, deal_type, city, address, neighborhood, rooms, sqm, floor, parking, elevator, features, source_metadata, latitude, longitude, media_photos')
        .eq('id', property.id)
        .maybeSingle();
      rowRef.current = data ?? null;
      // An imported ad shows its long description, so that is the text the broker edits.
      if (data) hydrateFromRow({ ...property, ...data, description: (data as any).long_description || data.description });
    })();
    // Keyed by the property's id: hosts pass a fresh object on every render, and reloading on each
    // render brought removed photos (and any other unsaved edit) back before the broker saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property?.id, open]);

  const mapAddress = addressMapQuery({ address, city, neighborhood });
  const mapTitle = fullPropertyAddress({ address, city, neighborhood }) || title || 'נכס';
  const hasCoordinates = latitude !== null && longitude !== null;

  const handleSubmit = async () => {
    if (!property) return;
    const saved: Record<string, any> = { ...(property as any), ...(rowRef.current ?? {}) };
    if (!city.trim() || !price) {
      toast.error('יש למלא לפחות עיר ומחיר');
      return;
    }
    setSubmitting(true);
    try {
      const numericPrice = Number(price.replace(/,/g,'')) || 0;
      const extras = {
        ...attributes,
        balcony,
        balcony_sqm: balconySqm ? Number(balconySqm) : null,
        safe_room: safeRoom, mamad:safeRoom, accessibility:accessible,
        storage,
        air_conditioning: airConditioning,
        accessible,
        renovated,
        furnished,
        bars,
        parking,
        elevator,
        condition: condition || null,
        directions: directions.trim() || null,
        total_floors: totalFloors ? Number(totalFloors) : null,
      };
      // A new broker name on the ad replaces the original advertiser's name inside the description too.
      const newBroker = advertiserEdit?.broker_name?.trim() ?? '';
      let finalDescription = description;
      if (newBroker) for (const old of [saved.source_metadata?.owner_name, saved.source_metadata?.broker_name, saved.source_metadata?.advertiser_override?.broker_name]) {
        const name = typeof old === 'string' ? old.trim() : '';
        if (name.length > 1 && name !== newBroker) finalDescription = finalDescription.split(name).join(newBroker);
      }
      const { error } = await supabase
        .from('listings')
        .update({
          property_title: title.trim() || `${PROPERTY_TYPE_LABELS_HE[propertyType]} ב${city}`,
          description: finalDescription.trim() || title.trim(),
          // Every place that shows the ad reads one of these, so the edit shows everywhere.
          long_description: finalDescription.trim() || null,
          short_description: finalDescription.trim() ? finalDescription.trim().slice(0, 300) : null,
          ...(saved.attributes && typeof saved.attributes === 'object' && 'description' in saved.attributes ? { attributes: { ...saved.attributes, description: finalDescription.trim() } } : {}),
          ...(saved.additional_details && typeof saved.additional_details === 'object' && 'description' in saved.additional_details ? { additional_details: { ...saved.additional_details, description: finalDescription.trim() } } : {}),
          asking_price: numericPrice,
          city: city.trim(),
          neighborhood: neighborhood.trim() || null,
          address: address.trim() || null,
          rooms: rooms ? Number(rooms) : null,
          sqm: sqm ? Number(sqm) : null,
          floor: floor ? Number(floor) : null,
          parking,
          elevator,
          // Sale or rent lands on the column every list reads.
          deal_type: listingType,
          media_photos: photos,
          // The cover follows the gallery, so lists never keep showing a removed photo.
          image_url: (photos[0] as string | undefined) ?? null,
          source_metadata: {
            ...(saved.source_metadata ?? {}),
            advertiser_override: { ...(saved.source_metadata?.advertiser_override ?? {}), ...(advertiserEdit && JSON.stringify(advertiserEdit) !== advertiserStart.current ? { office_name: advertiserEdit.office_name.trim(), broker_name: advertiserEdit.broker_name.trim(), license: advertiserEdit.license.trim(), logo_url: advertiserEdit.logo_url, ...(advertiserEdit.broker_avatar_url !== undefined ? { broker_avatar_url: advertiserEdit.broker_avatar_url } : {}) } : {}), exclusive: brokerExclusive },
            ...(finalDescription.trim() !== String(saved.long_description || saved.description || '').trim() ? { description_edited_at: new Date().toISOString() } : {}),
            photos,
            videos,
            // Images removed in this edit are blocklisted forever.
            removed_photo_keys: nextBlockedKeys(
              saved.source_metadata,
              (Array.isArray(saved.media_photos)
                ? (saved.media_photos as unknown[])
                : []
              ).map((p) => (typeof p === 'string' ? p : String((p as any)?.url ?? (p as any)?.src ?? ''))),
              photos,
            ),
          },
          features: {
            // Keep what was saved before: an object's own keys, or a list's amenity labels.
            ...(saved.features && typeof saved.features === 'object' && !Array.isArray(saved.features) ? saved.features : {}),
            ...(Array.isArray(saved.features) ? { amenity_labels: saved.features.filter((v: unknown): v is string => typeof v === 'string') } : {}),
            ...attributes,
            listing_type: listingType,
            property_type: propertyType,
            year_built: yearBuilt ? Number(yearBuilt) : null,
            extras,
          },
        })
        .eq('id', property.id);
      if (error) throw error;
      toast.success('הנכס עודכן');
      onOpenChange(false);
      onSaved?.();
    } catch (e: any) {
      toast.error(`שגיאה בעדכון: ${e.message ?? e}`);
    } finally {
      setSubmitting(false);
    }
  };

  const form = (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">כותרת</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="לדוגמה: דירת 4 חדרים בלב תל אביב" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">תמונות ({visiblePhotos.length})</Label>
              <Button type="button" size="sm" variant="outline" onClick={() => photoInputRef.current?.click()} disabled={uploading} className="gap-1.5">
                <Upload className={`h-3.5 w-3.5 ${uploading ? 'animate-pulse' : ''}`} />
                {uploading ? 'מעלה…' : 'העלה תמונות'}
              </Button>
              <input ref={photoInputRef} type="file" accept="image/*" multiple hidden onChange={(e) => handleUpload(e.target.files, 'photo')} />
            </div>
            {visiblePhotos.length > 0 && (
              <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto">
                {visiblePhotos.map((url, i) => (
                  <div key={`${url}-${i}`} className="relative group">
                    <img
                      src={url}
                      alt={`תמונה ${i + 1}`}
                      className="aspect-square object-cover rounded-md border w-full"
                      loading="lazy"
                      onError={() => markBroken(url)}
                    />
                     <Button
                      type="button"
                       variant="destructive" size="icon"
                      data-photo-action onClick={() => { setPhotos((prev) => prev.filter((u) => u !== url)); setDirty(true); }}
                       className="absolute top-1 left-1 h-6 w-6 rounded-full"
                       aria-label={`הסר תמונה ${i + 1}`}
                    >
                      <X className="h-3 w-3" />
                     </Button>
                     <div className="flex items-center justify-between gap-1 pt-1">
                       <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" disabled={i === 0 || submitting} data-photo-action onClick={() => { movePhoto(url, -1); setDirty(true); }} aria-label={`העבר תמונה ${i + 1} ימינה`} title="העבר ימינה"><ArrowRight className="h-3.5 w-3.5" /></Button>
                       <span className="text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                       <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" disabled={i === visiblePhotos.length - 1 || submitting} data-photo-action onClick={() => { movePhoto(url, 1); setDirty(true); }} aria-label={`העבר תמונה ${i + 1} שמאלה`} title="העבר שמאלה"><ArrowLeft className="h-3.5 w-3.5" /></Button>
                     </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Video className="h-3.5 w-3.5" /> סרטונים ({videos.length})
              </Label>
              <Button type="button" size="sm" variant="outline" onClick={() => videoInputRef.current?.click()} disabled={uploading} className="gap-1.5">
                <Upload className={`h-3.5 w-3.5 ${uploading ? 'animate-pulse' : ''}`} />
                {uploading ? 'מעלה…' : 'העלה סרטון'}
              </Button>
              <input ref={videoInputRef} type="file" accept="video/*" multiple hidden onChange={(e) => handleUpload(e.target.files, 'video')} />
            </div>
            {videos.length > 0 && (
              <div className="space-y-2">
                {videos.map((url, i) => (
                  <div key={`${url}-${i}`} className="relative">
                    <video src={url} controls className="w-full rounded-md border max-h-56 bg-black" />
                    <button
                      type="button"
                      onClick={() => setVideos((prev) => prev.filter((u) => u !== url))}
                      className="absolute top-1 left-1 h-6 w-6 rounded-full bg-destructive/90 text-white flex items-center justify-center"
                      aria-label="הסר סרטון"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2">
              <Label className="text-xs font-semibold">תיאור</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="תאר את הנכס, יתרונותיו וסביבתו"
              />
            </div>

            {/* Sale or rent sits on the price row; rent changes the price into a monthly rent and adds the rent fields. */}
            <div className="space-y-1.5 col-span-2">
              <Label className="text-xs font-semibold">{listingType === 'rent' ? 'שכר דירה לחודש' : 'מחיר מבוקש'}</Label>
              <div className="flex gap-2">
                <Select value={listingType} onValueChange={(value) => setListingType(value as ListingType)}>
                  <SelectTrigger aria-label="סוג העסקה" className={`w-[120px] shrink-0 font-bold ${listingType === 'rent' ? 'text-sale' : 'text-success'}`}><SelectValue /></SelectTrigger>
                  <SelectContent dir="rtl">
                    <SelectItem value="sale">למכירה</SelectItem>
                    <SelectItem value="rent">להשכרה</SelectItem>
                  </SelectContent>
                </Select>
                <div className="relative min-w-0 flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm pointer-events-none">{listingType === 'rent' ? '₪ / לחודש' : '₪'}</span>
                  <Input
                    type="text" inputMode="numeric" dir="ltr"
                    placeholder={listingType === 'rent' ? '6,500' : '1,500,000'}
                    value={formattedNumber(price)}
                    onChange={(e) => setPrice(e.target.value.replace(/,/g,''))}
                    className={listingType === 'rent' ? 'pl-20' : 'pl-7'}
                  />
                </div>
              </div>
            </div>

            {listingType === 'rent' && <>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">ארנונה לחודשיים</Label>
                <Input inputMode="numeric" dir="ltr" value={formattedNumber(String(attributes.arnona ?? ''))} onChange={(e) => setAttributes(current => ({ ...current, arnona: e.target.value.replace(/\D/g, '') || null }))} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">ועד בית</Label>
                <Input inputMode="numeric" dir="ltr" value={formattedNumber(String(attributes.vaad_bayit ?? ''))} onChange={(e) => setAttributes(current => ({ ...current, vaad_bayit: e.target.value.replace(/\D/g, '') || null }))} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">תאריך כניסה</Label>
                <Input value={String(attributes.entry_date ?? '')} placeholder="מיידית" onChange={(e) => setAttributes(current => ({ ...current, entry_date: e.target.value || null }))} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">ריהוט</Label>
                <Select value={attributes.furnished === true ? 'yes' : attributes.furnished === false ? 'no' : undefined} onValueChange={(value) => setAttributes(current => ({ ...current, furnished: value === 'yes' }))}>
                  <SelectTrigger aria-label="ריהוט"><SelectValue placeholder="בחירה" /></SelectTrigger>
                  <SelectContent dir="rtl"><SelectItem value="yes">מרוהטת</SelectItem><SelectItem value="no">לא מרוהטת</SelectItem></SelectContent>
                </Select>
              </div>
            </>}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">עיר</Label>
              <Input value={city} onChange={(e) => setCity(e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">כתובת</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="רחוב ומספר" />
            </div>

            {hasCoordinates || mapAddress ? (
              <div className="col-span-2 space-y-2">
                <Label className="text-xs font-semibold">מיקום במפה</Label>
                <WorkspacePropertiesMap
                  properties={hasCoordinates && property ? [{ id: property.id, title: mapTitle, latitude, longitude, price: Number(price) || null, dealType: (property as any).deal_type ?? null }] : []}
                  selectedId={property?.id ?? null}
                  onSelect={() => undefined}
                  fallbackAddress={mapAddress}
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">סוג נכס</Label>
              <Select value={propertyType} onValueChange={(v) => setPropertyType(v as PropertyType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PROPERTY_TYPE_LABELS_HE)
                    .filter(([k]) => k !== 'all')
                    .map(([k, label]) => (
                      <SelectItem key={k} value={k}>{label}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">חדרים</Label>
              <Input type="text" inputMode="decimal" dir="ltr" step="0.5" value={formattedNumber(rooms)} onChange={(e) => setRooms(e.target.value.replace(/,/g,''))} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">שטח (מ"ר)</Label>
              <Input type="text" inputMode="decimal" dir="ltr" value={formattedNumber(sqm)} onChange={(e) => setSqm(e.target.value.replace(/,/g,''))} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">קומה</Label>
              <Input type="text" inputMode="decimal" dir="ltr" value={formattedNumber(floor)} onChange={(e) => setFloor(e.target.value.replace(/,/g,''))} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">קומות בבניין</Label>
              <Input type="text" inputMode="decimal" dir="ltr" value={formattedNumber(totalFloors)} onChange={(e) => setTotalFloors(e.target.value.replace(/,/g,''))} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">שנת בנייה</Label>
              <Input type="text" inputMode="decimal" dir="ltr" value={formattedNumber(yearBuilt)} onChange={(e) => setYearBuilt(e.target.value.replace(/,/g,''))} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">שכונה</Label>
              <Input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">שטח מרפסת (מ"ר)</Label>
              <Input type="text" inputMode="decimal" dir="ltr" value={formattedNumber(balconySqm)} onChange={(e) => setBalconySqm(e.target.value.replace(/,/g,''))} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">מצב הנכס</Label>
              <Select value={condition || undefined} onValueChange={(v) => setCondition(v)}>
                <SelectTrigger>
                  <SelectValue placeholder="בחר" />
                </SelectTrigger>
                <SelectContent>
                  {CONDITION_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">כיווני אוויר</Label>
              <Input value={directions} onChange={(e) => setDirections(e.target.value)} placeholder="צפון, מזרח..." />
            </div>

            <div className="col-span-2 space-y-2 pt-2 border-t">
              <Label className="text-xs font-semibold">מאפיינים נוספים</Label>
              <PropertyAttributeControls value={{...attributes,parking,elevator,balcony,mamad:safeRoom,storage,accessibility:accessible,furnished}} onChange={patch => {
                setAttributes(current => ({...current,...patch}));
                const setters: Record<string,(v:boolean) => void> = {parking:setParking,elevator:setElevator,balcony:setBalcony,mamad:setSafeRoom,storage:setStorage,accessibility:setAccessible,furnished:setFurnished};
                for (const [key,value] of Object.entries(patch)) if (typeof value === 'boolean') setters[key]?.(value);
              }} />
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                {([
                  ['מיזוג אוויר', airConditioning, setAirConditioning],
                  ['משופץ', renovated, setRenovated],
                  ['סורגים', bars, setBars],
                  ['בבלעדיות שלי ושל המשרד', brokerExclusive, setBrokerExclusive],
                ] as const).map(([label, val, setter]) => (
                  <label key={label} className="flex items-center gap-2 cursor-pointer text-sm">
                    <Checkbox checked={val} onCheckedChange={(v) => (setter as any)(Boolean(v))} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          {property?.id && <PropertyAdvertiserHeader key={property.id} listingId={property.id} override={advertiserEdit} editing hideExclusive onChange={(next) => {
            if (advertiserStart.current === null && !advertiserEdit) advertiserStart.current = JSON.stringify(next);
            else setDirty(true);
            setAdvertiserEdit(next);
          }} />}
        </div>
  );

  if (inline) return open ? (
    <section dir="rtl" aria-label="עריכת נכס" className="space-y-4" onClick={(e) => e.stopPropagation()}
      onInputCapture={() => setDirty(true)} onChangeCapture={() => setDirty(true)}
      onClickCapture={(e) => { const t = (e.target as HTMLElement).closest('[role="switch"],[role="checkbox"],[role="radio"],[role="option"],[role="menuitem"],[aria-pressed],input[type="file"],[data-photo-action]'); if (t) setDirty(true); }}>
      {/* Frozen while the form scrolls, so the edit can always be closed without scrolling back up. */}
      {!saveSlot && <div data-edit-head className="sticky top-0 z-20 -mx-1 flex items-center gap-2 border-b border-border bg-card px-1 py-1.5">
        {/* Same header as the property's other panels: icon, title, and the up arrow that closes it. */}
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center text-primary"><Pencil className="h-[23px] w-[23px]" strokeWidth={1.8} /></span>
        <h3 className="min-w-0 flex-1 truncate text-base font-bold">עריכת הנכס</h3>
        <button type="button" aria-label="יציאה מעריכה" title="יציאה מעריכה" onClick={() => onOpenChange(false)} disabled={submitting} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><ChevronUp className="h-6 w-6" /></button>
      </div>}
      {form}
      {/* Always shown while editing: the save button, pinned to the bottom left corner of the screen. */}
      {saveSlot ? (slotEl && dirty ? createPortal(<Button size="sm" onClick={handleSubmit} disabled={submitting} className="h-9 gap-1.5 bg-success px-3 text-success-foreground hover:bg-success/90"><Check className="h-4 w-4" />{submitting ? 'שומר...' : 'שמירת השינויים'}</Button>, slotEl) : null) : <div data-edit-save className="pointer-events-none sticky bottom-0 z-20 flex justify-end py-2">
        <Button onClick={handleSubmit} disabled={submitting} className="pointer-events-auto min-w-[140px] gap-1.5 shadow-lg bg-success text-success-foreground hover:bg-success/90"><Check className="h-4 w-4" />{submitting ? 'שומר...' : 'שמירת השינויים'}</Button>
      </div>}
    </section>
  ) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>עריכת נכס</DialogTitle>
          <DialogDescription>עדכן את פרטי הנכס. השינויים יישמרו מיידית.</DialogDescription>
        </DialogHeader>
        {form}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>ביטול</Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'שומר...' : 'שמור שינויים'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
