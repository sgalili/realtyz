import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspace } from '@/hooks/useWorkspace';
import { supabase } from '@/integrations/supabase/client';
import { normalizeListing } from '@/pages/PublicListingPage';
import { advertiserText } from '@/lib/advertiserIdentity';
import { PublicIdentityLink } from '@/components/community/PublicIdentityLink';
import { useListingProfileTargets } from '@/hooks/useListingProfileTargets';
import { useEffect, useRef, useState } from 'react';
import { Award, ImagePlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { uploadMediaToLibrary } from '@/lib/mediaUpload';

/** The broker's own edit of the advertiser shown on the property (kept in source_metadata.advertiser_override). */
export type AdvertiserOverride = { office_name: string; broker_name: string; license: string; logo_url: string; broker_avatar_url?: string; exclusive?: boolean };

export function readAdvertiserOverride(meta: unknown): AdvertiserOverride | null {
  const o = (meta as Record<string, unknown> | null)?.advertiser_override as Record<string, unknown> | undefined;
  if (!o || typeof o !== 'object') return null;
  // Only an exclusivity mark, no edit of the names: the original advertiser still shows.
  if (!['office_name', 'broker_name', 'license', 'logo_url', 'broker_avatar_url'].some(key => key in o)) return null;
  const t = (v: unknown) => (typeof v === 'string' ? v : '');
  return { office_name: t(o.office_name), broker_name: t(o.broker_name), license: t(o.license), logo_url: t(o.logo_url), ...('broker_avatar_url' in o ? { broker_avatar_url: t(o.broker_avatar_url) } : {}), exclusive: o.exclusive === true };
}

/** Original advertiser from the same authorized projection used by property details. */
export default function PropertyAdvertiserHeader({ listingId, override, editing, onChange, hideExclusive }: { listingId: string; override?: AdvertiserOverride | null; editing?: boolean; onChange?: (next: AdvertiserOverride) => void; hideExclusive?: boolean }) {
  const { user } = useAuth();
  const { activeWorkspaceId, loading } = useWorkspace();
  const { data: targets } = useListingProfileTargets(listingId);
  const { data: fallback } = useQuery({
    queryKey: ['property-edit-brand-fallback', user?.id, activeWorkspaceId],
    enabled: !!user && !loading,
    queryFn: async () => {
      if (!user) return null;
      const [{ data: profile }, { data: brand }, { data: roles }] = await Promise.all([
        supabase.from('profiles').select('full_name,broker_license_number,avatar_url').eq('id', user.id).maybeSingle(),
        supabase.from('white_label_settings').select('agency_name,logo_url,landscape_logo_url').eq('user_id', user.id).maybeSingle(),
        supabase.rpc('get_verified_user_roles'),
      ]);
      if (!(roles ?? []).some(role => ['agent', 'managing_broker', 'lead_agent', 'junior_agent'].includes(role))) return null;
      return { brokerName: advertiserText(profile?.full_name), officeName: advertiserText(brand?.agency_name), brokerLicenceNumber: advertiserText(profile?.broker_license_number), agencyLogoUrl: brand?.landscape_logo_url || brand?.logo_url || null, brokerAvatarUrl: profile?.avatar_url || null };
    },
  });
  const { data: advertiser } = useQuery({
    queryKey: ['property-edit-advertiser', listingId, user?.id, activeWorkspaceId],
    enabled: !!listingId && !!user && !loading,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke(`public-listing-view?id=${encodeURIComponent(listingId)}`, { method: 'GET' });
      // Unpublished/private listings have no public projection (404): show no header instead of crashing.
      if (error) return null;
      return data?.property ? normalizeListing(data.property, data.attribution) : null;
    },
  });
  const shown = {
    officeName: advertiserText(advertiser?.officeName) || fallback?.officeName,
    brokerName: advertiserText(advertiser?.brokerName) || fallback?.brokerName,
    brokerLicenceNumber: advertiserText(advertiser?.brokerLicenceNumber) || fallback?.brokerLicenceNumber,
    agencyLogoUrl: advertiser?.agencyLogoUrl || fallback?.agencyLogoUrl,
    brokerAvatarUrl: advertiser?.brokerAvatarUrl || fallback?.brokerAvatarUrl,
  };
  // A saved edit wins, an emptied field stays empty (the broker removed it on purpose).
  const display = override ? { officeName: override.office_name, brokerName: override.broker_name, brokerLicenceNumber: override.license, agencyLogoUrl: override.logo_url || null } : shown;
  const seeded = useRef(false);
  useEffect(() => {
    if (!editing) { seeded.current = false; return; }
    if (seeded.current || override || !onChange || (!advertiser && !fallback)) return;
    seeded.current = true;
    onChange({ office_name: shown.officeName || '', broker_name: shown.brokerName || '', license: shown.brokerLicenceNumber || '', logo_url: shown.agencyLogoUrl || '', broker_avatar_url: shown.brokerAvatarUrl || '' });
  }, [editing, override, onChange, advertiser, fallback, shown.officeName, shown.brokerName, shown.brokerLicenceNumber, shown.agencyLogoUrl, shown.brokerAvatarUrl]);
  if (editing && onChange) {
    const base = override ?? { office_name: shown.officeName || '', broker_name: shown.brokerName || '', license: shown.brokerLicenceNumber || '', logo_url: shown.agencyLogoUrl || '' };
    // An older edit without a photo still shows the photo that appears on the property.
    const value = base.broker_avatar_url === undefined ? { ...base, broker_avatar_url: shown.brokerAvatarUrl || '' } : base;
    return <AdvertiserEditor value={value} onChange={onChange} hideExclusive={hideExclusive} />;
  }
  if (!display.officeName && !display.brokerName && !display.agencyLogoUrl && !display.brokerLicenceNumber) return null;
  return <div data-testid="property-advertiser-header" className="flex min-w-0 items-center gap-3" dir="rtl">
    {display.agencyLogoUrl && <PublicIdentityLink office userId={advertiser?.agencyLogoUrl ? targets?.office_user_id : user?.id}><img src={display.agencyLogoUrl} alt={display.officeName || ''} className="h-12 w-16 shrink-0 object-contain" /></PublicIdentityLink>}
    <div className="min-w-0 space-y-1">
      {display.officeName && <p className="break-words text-base font-semibold text-foreground"><PublicIdentityLink office userId={advertiser?.officeName ? targets?.office_user_id : user?.id}>{display.officeName}</PublicIdentityLink></p>}
      {(display.brokerName || display.brokerLicenceNumber) && <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        {display.brokerName && <PublicIdentityLink userId={advertiser?.brokerName ? targets?.profile_user_id : user?.id}>{display.brokerName}</PublicIdentityLink>}
        {display.brokerLicenceNumber && <span dir="ltr">{display.brokerLicenceNumber}</span>}
      </p>}
    </div>
  </div>;
}
function AdvertiserEditor({ value, onChange, hideExclusive }: { value: AdvertiserOverride; onChange: (next: AdvertiserOverride) => void; hideExclusive?: boolean }) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const photoRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [target, setTarget] = useState<'logo_url' | 'broker_avatar_url'>('logo_url');
  const set = (key: keyof AdvertiserOverride, v: string) => onChange({ ...value, [key]: v });
  const upload = async (files: FileList | null, key: 'logo_url' | 'broker_avatar_url' = target) => {
    const file = files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { toast.error('יש להתחבר'); return; }
      const row = await uploadMediaToLibrary({ userId: auth.user.id, fileName: file.name, data: file, mimeType: file.type, source: 'edit_property_upload' });
      if (row?.public_url) set(key, row.public_url);
    } catch (e) {
      toast.error(`שגיאת העלאה: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
      if (photoRef.current) photoRef.current.value = '';
    }
  };
  return <section aria-label="פרטי המפרסם" className="space-y-2 rounded-xl border border-border p-3" dir="rtl">
    <p className="text-xs font-semibold text-muted-foreground">פרטי המפרסם בנכס</p>
    <div className="flex items-center gap-3">
      <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted/30">
        {value.logo_url ? <img src={value.logo_url} alt="לוגו" className="h-full w-full object-contain" /> : <span className="text-[11px] text-muted-foreground">ללא לוגו</span>}
      </div>
      <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={uploading} onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4" />{value.logo_url ? 'החלפת לוגו' : 'העלאת לוגו'}</Button>
      {value.logo_url && <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label="הסרת הלוגו" title="הסרת הלוגו" onClick={() => set('logo_url', '')}><Trash2 className="h-4 w-4" /></Button>}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files, 'logo_url')} />
    </div>
    {/* The broker's photo shown beside their name on the property. */}
    <div className="flex items-center gap-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-border bg-muted/30">
        {value.broker_avatar_url ? <img src={value.broker_avatar_url} alt="תמונת המתווך" className="h-full w-full object-cover" /> : <span className="text-[10px] text-muted-foreground">ללא תמונה</span>}
      </div>
      <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={uploading} onClick={() => { setTarget('broker_avatar_url'); photoRef.current?.click(); }}><ImagePlus className="h-4 w-4" />{value.broker_avatar_url ? 'החלפת תמונת המתווך' : 'העלאת תמונת המתווך'}</Button>
      {value.broker_avatar_url && <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label="הסרת תמונת המתווך" title="הסרת תמונת המתווך" onClick={() => set('broker_avatar_url', '')}><Trash2 className="h-4 w-4" /></Button>}
      <input ref={photoRef} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files, 'broker_avatar_url')} />
    </div>
    <Input aria-label="שם המשרד" placeholder="שם המשרד" value={value.office_name} onChange={(e) => set('office_name', e.target.value)} />
    <div className="grid grid-cols-[1fr_8rem] gap-2">
      <Input aria-label="שם המתווך" placeholder="שם המתווך" value={value.broker_name} onChange={(e) => set('broker_name', e.target.value)} />
      <Input aria-label="מספר רישיון" placeholder="מספר רישיון" dir="ltr" inputMode="numeric" value={value.license} onChange={(e) => set('license', e.target.value)} />
    </div>
    {!hideExclusive && <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-primary" checked={value.exclusive === true} onChange={(e) => onChange({ ...value, exclusive: e.target.checked })} />
      <Award className="h-4 w-4 text-primary" />הנכס בבלעדיות שלי ושל המשרד
    </label>}
  </section>;
}
