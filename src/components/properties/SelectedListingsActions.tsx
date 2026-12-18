import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Globe, Images, Loader2, Pause, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useUserRole } from '@/hooks/useUserRole';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useDemoViewStatus } from '@/components/demo/DemoViewBar';
import { canRotateFirstTwoPhotos, photoRotationSummary, rotateFirstTwo, type PhotoRotationResult } from '@/lib/photoRotation';
import { pauseInventory, publicationErrorMessage } from '@/lib/publishInventory';
import { QuickPublicPromotion } from './QuickPublicPromotion';
import { BulkClosingCommission } from './BulkClosingCommission';
import { PauseDistributionDialog } from './PauseDistributionDialog';
import { BulkListingMoreActions } from './BulkListingMoreActions';

const bare = 'h-8 w-8 border-0 bg-transparent hover:bg-transparent';

/** Icon-only, borderless actions for the selected My Properties rows. */
export function SelectedListingsActions({ ids, liveIds, unconfiguredIds, workspaceId, onPublished, onDelete, onCommissionSaved }: {
  ids: string[]; liveIds: string[]; unconfiguredIds: string[]; workspaceId: string;
  onPublished: (ids: string[], live?: boolean) => void; onDelete?: () => void; onCommissionSaved: () => void;
}) {
  const brokersOnly = useBrokersOnly();
  const qc = useQueryClient();
  const { isSuperAdmin } = useUserRole();
  const { isDemoMode } = useDemoMode();
  const { type: demoType, loading: demoLoading } = useDemoViewStatus();
  const [pauseOpen, setPauseOpen] = useState(false);
  const [busy, setBusy] = useState<'pause' | 'photos' | null>(null);
  const missing = ids.filter(id => unconfiguredIds.includes(id));
  const live = ids.filter(id => liveIds.includes(id));
  // Every broker can move the first two photos of their own listings; the Super Admin keeps the server action.
  const canRotate = !demoLoading && !(isDemoMode || !!demoType);
  const rotationRunning = useRef(false);

  const pause = async () => {
    setBusy('pause');
    try {
      const saved = await pauseInventory(supabase, workspaceId, live);
      onPublished(saved, false);
      void Promise.all(['properties-search', 'affiliate-configs', 'owner-listings', 'ready-board-properties', 'my-ads-stats', 'affiliate-marketplace', 'public-listings'].map(key => qc.invalidateQueries({ queryKey: [key] })));
      toast.success(saved.length > 1 ? `הפרסום של ${saved.length} נכסים הופסק` : 'הפרסום הופסק. הנכס נשאר בנכסים שלי');
      setPauseOpen(false);
    } catch (error) { toast.error(publicationErrorMessage(error)); }
    finally { setBusy(null); }
  };
  const rotate = async () => {
    if (rotationRunning.current || busy !== null) return;
    if (!window.confirm(`להזיז את 2 התמונות הראשונות לסוף ב${ids.length} הנכסים שנבחרו? יעודכנו רק נכסים עם יותר משתי תמונות.`)) return;
    rotationRunning.current = true;
    setBusy('photos');
    const total: PhotoRotationResult = { listings: 0, projects: 0, apartments: 0, total: 0 };
    let failed = 0;
    try {
      for (const id of ids) {
        try {
          const r = canRotateFirstTwoPhotos(isSuperAdmin, false) ? await (async () => {
            const { data, error } = await supabase.rpc('admin_rotate_first_two_photos', { _scope: 'listing', _listing_id: id });
            if (error) throw error;
            return data as PhotoRotationResult;
          })() : await rotateOwnListing(id);
          total.listings += r.listings; total.projects += r.projects; total.apartments += r.apartments; total.total += r.total;
        } catch {
          failed++;
        }
      }
      toast[failed ? 'warning' : 'success'](failed ? `${photoRotationSummary(total)} · ${failed} נכסים לא עודכנו` : photoRotationSummary(total));
      void Promise.all(['properties-search', 'property-detail', 'listings', 'public-listings'].map(key => qc.invalidateQueries({ queryKey: [key] })));
    } finally {
      rotationRunning.current = false;
      setBusy(null);
    }
  };

  return <div className="flex flex-wrap items-center gap-0.5">
    {onDelete && <Button size="icon" variant="ghost" className={`${bare} text-destructive hover:text-destructive`} title="מחיקה של הנבחרים" aria-label="מחיקה של הנבחרים" onClick={onDelete}><Trash2 className="h-4 w-4" /></Button>}
    {brokersOnly ? null : missing.length > 0
      ? <BulkClosingCommission ids={missing} workspaceId={workspaceId} onSaved={onCommissionSaved} trigger={open => <Button size="icon" variant="ghost" className={`${bare} text-primary`} title="פרסם בלוח" aria-label="פרסם בלוח" onClick={open}><Globe className="h-4 w-4" /></Button>} />
      : <QuickPublicPromotion ids={ids} bare onPublished={onPublished} />}
    {!brokersOnly && live.length > 0 && <Button size="icon" variant="ghost" className={`${bare} text-muted-foreground`} disabled={busy !== null} title="הפסק פרסום" aria-label="הפסק פרסום" onClick={() => setPauseOpen(true)}>{busy === 'pause' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />}</Button>}
    {canRotate && (busy === 'photos'
      ? <span role="status" aria-live="polite" aria-label="מזיז 2 תמונות ראשונות לסוף" title="מזיז 2 תמונות ראשונות לסוף" className="flex h-8 w-8 shrink-0 items-center justify-center text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></span>
      : <Button size="icon" variant="ghost" className={`${bare} text-muted-foreground`} disabled={busy !== null} title="הזז 2 תמונות ראשונות לסוף" aria-label="הזז 2 תמונות ראשונות לסוף" onClick={() => void rotate()}><Images className="h-4 w-4" /></Button>)}
    <BulkListingMoreActions ids={ids} />
    <PauseDistributionDialog open={pauseOpen} busy={busy === 'pause'} onOpenChange={setPauseOpen} onConfirm={() => void pause()} />
  </div>;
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
