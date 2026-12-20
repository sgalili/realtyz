import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Heart, Images, Megaphone, Tag } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate } from '@/lib/router-compat';
import { returnState } from '@/lib/returnNav';
import { useListingFavorites } from '@/hooks/useListingFavorites';
import { useUserRole } from '@/hooks/useUserRole';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useDemoViewStatus } from '@/components/demo/DemoViewBar';
import { CampaignServiceIcon } from '@/components/campaigns/CampaignServiceIcon';
import { ExcelIcon } from '@/components/icons/ExcelIcon';
import type { BulkClientAction } from '@/components/leads/BulkClientActions';
import { canRotateFirstTwoPhotos, photoRotationSummary, rotateFirstTwo, type PhotoRotationResult } from '@/lib/photoRotation';
import { LISTING_STATUS_LABELS } from './ListingStatusControl';
import { PROPERTY_CAMPAIGN_OPTIONS } from './PropertyToolbar';

const n = (count: number) => count === 1 ? 'נכס אחד' : `${count} נכסים`;
const failed = () => toast.error('הפעולה לא הושלמה. נסו שוב');

/**
 * Every multi select action for the selected properties, for the single "פעולות" menu (BulkClientActions): campaign,
 * property status, favorites, moving the first 2 photos to the end and Excel export. Each one confirms inline first.
 */
export function useBulkListingActions(ids: string[], deal?: 'sale' | 'rent'): BulkClientAction[] {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { favoriteIds, toggleFavorite } = useListingFavorites();
  const { isSuperAdmin } = useUserRole();
  const { isDemoMode } = useDemoMode();
  const { type: demoType, loading: demoLoading } = useDemoViewStatus();
  const rotating = useRef(false);
  const notFav = ids.filter(id => !favoriteIds.has(id));
  // Every broker can move the first two photos of their own listings; the Super Admin keeps the server action.
  const canRotate = !demoLoading && !(isDemoMode || !!demoType);
  const refresh = (keys: string[]) => void Promise.all(keys.map(key => qc.invalidateQueries({ queryKey: [key] })));

  const statuses = ['live', 'hold', deal === 'rent' ? null : 'sold', deal === 'sale' ? null : 'rented', 'disabled'].filter(Boolean) as string[];

  const rotate = async () => {
    if (rotating.current) return;
    rotating.current = true;
    const total: PhotoRotationResult = { listings: 0, projects: 0, apartments: 0, total: 0 };
    let misses = 0;
    try {
      for (const id of ids) {
        try {
          const r = canRotateFirstTwoPhotos(isSuperAdmin, false) ? await (async () => {
            const { data, error } = await supabase.rpc('admin_rotate_first_two_photos', { _scope: 'listing', _listing_id: id });
            if (error) throw error;
            return data as PhotoRotationResult;
          })() : await rotateOwnListing(id);
          total.listings += r.listings; total.projects += r.projects; total.apartments += r.apartments; total.total += r.total;
        } catch { misses++; }
      }
      toast[misses ? 'warning' : 'success'](misses ? `${photoRotationSummary(total)} · ${misses} נכסים לא עודכנו` : photoRotationSummary(total));
      refresh(['properties-search', 'property-detail', 'listings', 'public-listings']);
    } finally { rotating.current = false; }
  };

  return [
    {
      key: 'campaign', label: 'קמפיין לנבחרים', icon: <Megaphone className="text-primary" />, confirmLabel: '', summary: () => '', run: () => {},
      sub: PROPERTY_CAMPAIGN_OPTIONS.map(o => ({
        key: `campaign-${o.key}`, label: o.label, icon: <CampaignServiceIcon channel={o.icon} />,
        summary: (c: number) => `נפתח קמפיין ${o.label} עם ${n(c)}. שום דבר לא נשלח לפני האישור שלך בקמפיין.`,
        confirmLabel: `פתיחת קמפיין עם ${n(ids.length)}`,
        run: () => {
          const tab = o.channel === 'facebook' || o.channel === 'instagram' ? 'create' : 'broadcast';
          navigate(`/campaigns?tab=${tab}&channel=${o.channel}${'wa' in o ? `&wa=${o.wa}` : ''}&properties=${ids.join(',')}&listing=${ids[0]}&fresh=1`, { state: { ...returnState(), returnTo: window.location.pathname + window.location.search } });
        },
      })),
    },
    {
      key: 'status', label: 'סטטוס הנכס', icon: <Tag className="text-primary" />, confirmLabel: '', summary: () => '', run: () => {},
      sub: statuses.map(st => ({
        key: `status-${st}`, label: LISTING_STATUS_LABELS[st], icon: null,
        summary: (c: number) => st === 'live' ? `${n(c)} יסומנו כפעילים ויחזרו לפרסום.` : `${n(c)} יסומנו כ${LISTING_STATUS_LABELS[st]}. הפרסום שלהם ייעצר וקמפיינים מתוזמנים שלהם יבוטלו.`,
        confirmLabel: `סימון ${n(ids.length)} כ${LISTING_STATUS_LABELS[st]}`,
        run: async () => {
          const { error } = await supabase.from('listings').update({ status: st }).in('id', ids);
          if (error) { failed(); return; }
          toast.success(`${n(ids.length)} סומנו כ${LISTING_STATUS_LABELS[st]}`);
          refresh(['properties-search', 'owner-listings', 'listings', 'public-listings', 'ready-board-properties']);
        },
      })),
    },
    {
      key: 'favorite', label: 'הוספה למועדפים', icon: <Heart className="text-destructive" />, disabled: !notFav.length,
      summary: () => `${n(notFav.length)} יתווספו למועדפים שלך.`, confirmLabel: `הוספה של ${n(notFav.length)}`,
      run: async () => {
        try { for (const id of notFav) await toggleFavorite(id); toast.success(`${n(notFav.length)} נוספו למועדפים`); } catch { failed(); }
      },
    },
    ...(canRotate ? [{
      key: 'photos', label: 'העברת 2 תמונות לסוף', icon: <Images className="text-muted-foreground" />,
      summary: (c: number) => `ב${n(c)} שתי התמונות הראשונות יעברו לסוף, כך שהמודעה תיראה מחודשת. יעודכנו רק נכסים עם יותר משתי תמונות.`,
      confirmLabel: `העברה ב${n(ids.length)}`, run: rotate,
    }] : []),
    {
      key: 'excel', label: 'ייצוא לאקסל', icon: <ExcelIcon />,
      summary: (c: number) => `יורד קובץ אקסל עם הפרטים של ${n(c)}.`, confirmLabel: `ייצוא ${n(ids.length)}`,
      run: async () => { try { await exportListings(ids); } catch { failed(); } },
    },
  ];
}

/** A broker's own listing: the first two photos move to the end, through the listing's own edit permission. */
async function rotateOwnListing(id: string): Promise<PhotoRotationResult> {
  const { data, error } = await supabase.from('listings').select('media_photos').eq('id', id).single();
  if (error) throw error;
  const photos = Array.isArray(data?.media_photos) ? data.media_photos as unknown[] : [];
  if (photos.length <= 2) return { listings: 0, projects: 0, apartments: 0, total: 0 };
  const rotated = rotateFirstTwo(photos);
  const { error: ue } = await supabase.from('listings').update({ media_photos: rotated as never, image_url: typeof rotated[0] === 'string' ? rotated[0] : null }).eq('id', id);
  if (ue) throw ue;
  return { listings: 1, projects: 0, apartments: 0, total: 1 };
}

async function exportListings(ids: string[]) {
  const { data, error } = await supabase.from('listings').select('property_title,address,neighborhood,city,deal_type,asking_price,rooms,sqm,floor,status,source_url,created_at').in('id', ids);
  if (error) throw error;
  const head = ['כותרת', 'כתובת', 'שכונה', 'עיר', 'עסקה', 'מחיר', 'חדרים', 'מ״ר', 'קומה', 'סטטוס', 'קישור', 'נוצר'];
  const cell = (v: unknown) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const rows = (data ?? []).map(r => [r.property_title, r.address, r.neighborhood, r.city, r.deal_type === 'rent' ? 'השכרה' : 'מכירה', r.asking_price, r.rooms, r.sqm, r.floor, LISTING_STATUS_LABELS[r.status] ?? r.status, r.source_url, new Date(r.created_at).toLocaleDateString('he-IL')].map(cell).join(','));
  const blob = new Blob(['\uFEFF' + [head.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `נכסים ${new Date().toLocaleDateString('he-IL').replace(/\./g, ' ')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
