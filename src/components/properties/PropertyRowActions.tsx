// The /properties action bar (Yad2 ad, campaign, share, edit, delete, affiliate).
// Shared by the workspace table and the public board's owner-only expansion.
import { returnState } from "@/lib/returnNav";
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@/lib/router-compat';
import { Activity, ExternalLink, Handshake, Heart, Loader2, Megaphone, MoreVertical, MousePointerClick, Pencil, Share2, Trash2 , UserPlus } from 'lucide-react';
import { ListingActivityDialog } from './ListingActivityDialog';
import { useFoundListings } from '@/hooks/useFoundListings';
import { ToolCountBadge } from '@/components/tasks/TaskBellIcon';
import { requestAssignToClient, requestPropertyTool } from '@/components/properties/AssignListingToClients';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { PropertyShareMenu } from '@/components/properties/PropertyShareMenu';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import PropertyReferralButton from '@/components/public/PropertyReferralButton';
import { RewardDialog } from '@/components/affiliate/RewardDialog';
import { PropertyDeleteDialog } from '@/components/properties/PropertyDeleteDialog';
import { Yad2Icon } from '@/components/properties/Yad2Icon';
import { ConfirmNavigationDialog, CAMPAIGN_INTENT_COPY, OPEN_PAGE_INTENT_COPY, type NavigationIntent } from '@/components/properties/ConfirmNavigationDialog';
import { useYad2AdStatus } from '@/hooks/useYad2AdStatus';
import { useDeleteListings } from '@/hooks/useDeleteListings';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { sourceYad2Url } from '@/lib/yad2Ad';
import { mapLocalListingRow, type UnifiedResult } from '@/lib/propertySearch';
import { useListingFavorites } from '@/hooks/useListingFavorites';
import { RotateFirstTwoPhotosAction } from '@/components/admin/RotateFirstTwoPhotosAction';
import { PropertyContactVisibilityDialog } from './PropertyContactVisibilityDialog';
import { propertyContactOptionsEvent } from '@/lib/propertyContactOptions';
import type { ContactOptions } from '@/components/public/PropertyContactActions';

export function Yad2AdButton({ url }: { url: string }) {
  const status = useYad2AdStatus(url);
  if (status !== 'live') return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title="פתח את המודעה ביד2" aria-label="פתח את המודעה ביד2"
      onClick={(e) => e.stopPropagation()} className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-muted">
      <Yad2Icon className="h-5 w-5" />
    </a>
  );
}

export function PropertyRowActions({
  r, importing = false, onCampaign, onEdit, onDelete, onAffiliate, hideAffiliate = false, hideSharePublish = false,
}: {
  r: UnifiedResult;
  importing?: boolean;
  onCampaign: (r: UnifiedResult) => void;
  onEdit?: (r: UnifiedResult) => void;
  onDelete?: (r: UnifiedResult) => void;
  onAffiliate?: (r: UnifiedResult) => void;
  hideAffiliate?: boolean;
  hideSharePublish?: boolean;
}) {
  const brokersOnly = useBrokersOnly();
  const live = sourceYad2Url(r);
  return (
    <div className="inline-flex items-center gap-1.5">
      <Button size="icon" variant="ghost" title="צור קמפיין לנכס" aria-label="צור קמפיין לנכס" disabled={importing}
        onClick={(e) => { e.stopPropagation(); onCampaign(r); }} className="h-8 w-8">
        {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Megaphone className="h-3.5 w-3.5" />}
      </Button>
      <PropertyShareMenu results={[r]} iconOnly variant="ghost" hidePublish={hideSharePublish} />
      {r.localId && !brokersOnly && <PropertyReferralButton listingId={r.localId} />}
      {onEdit ? (
        <Button size="icon" variant="ghost" className="h-8 w-8" title="עריכת הנכס" aria-label="עריכת הנכס" onClick={() => onEdit(r)}>
          <Pencil className="h-4 w-4" />
        </Button>
      ) : null}
      {onDelete ? (
        <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" title="מחיקת נכס" aria-label="מחיקת נכס" onClick={() => onDelete(r)}>
          <Trash2 className="h-4 w-4" />
        </Button>
      ) : null}
      {hideAffiliate || brokersOnly ? null : onAffiliate ? (() => {
        const raw = (r as any).raw ?? {};
        const active = !!raw.affiliate_enabled && Number(raw.affiliate_reward_amount ?? 0) > 0;
        return (
          <Button size="icon" variant="ghost" title={active ? 'שיווק שותפים פעיל' : 'הגדר שיווק שותפים'} aria-label={active ? 'שיווק שותפים פעיל' : 'הגדר שיווק שותפים'} onClick={() => onAffiliate(r)}
            className={`h-8 w-8 ${active ? 'bg-success/15 text-success hover:bg-success/25 hover:text-success' : ''}`}>
            <Handshake className="h-4 w-4" />
          </Button>
        );
      })() : null}
    </div>
  );
}

/**
 * Public board: renders the /properties action bar only when the listing
 * belongs to the signed-in user's active workspace. Ownership is decided by
 * the listing's workspace_owner_id read through RLS, never by public data.
 */
/** Fired (cancelable) by the edit buttons; a board that holds the property calls preventDefault and edits it in place. */
export const PROPERTY_EDIT_INLINE_EVENT = 'property:edit-inline';

/** swipe: the row's revealed strip, three full-height toggles (favorite, share, edit) and the menu on white. */
export function OwnerListingActions({ listingId, onOpenNewPage, swipe = false, onMenuOpenChange }: { listingId: string; onOpenNewPage?: () => void; swipe?: boolean; onMenuOpenChange?: (open: boolean) => void }) {
  const brokersOnly = useBrokersOnly();
  const { user } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useListingFavorites();
  const del = useDeleteListings();
  const [confirm, setConfirm] = useState(false);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Inside an open card, activity and contact buttons expand within the card instead of opening a window.
  const panelSlot = (activityOpen || contactOpen) && typeof document !== 'undefined' ? document.getElementById(`listing-inline-panel-${listingId}`) : null;
  useEffect(() => {
    if (!panelSlot) return;
    const timer = window.setTimeout(() => panelSlot.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    return () => window.clearTimeout(timer);
  }, [panelSlot, activityOpen, contactOpen]);
  const [navIntent, setNavIntent] = useState<NavigationIntent | null>(null);
  const { data: foundListings } = useFoundListings();
  const isFound = !!foundListings?.ids.has(listingId);
  // How many clients this found property is assigned to: the same number the open card's tools show.
  const { data: assignedCount = 0 } = useQuery({
    queryKey: ['property-tool-badges', listingId, 'clients'],
    enabled: swipe && isFound,
    staleTime: 30_000,
    queryFn: async () => (await (supabase.from('lead_listings') as any).select('id', { count: 'exact', head: true }).eq('listing_id', listingId)).count ?? 0,
  });

  const { isSuperAdmin } = useUserRole();
  const { data: raw } = useQuery({
    queryKey: ['owner-listing-actions', user?.id, activeWorkspaceId, listingId, isSuperAdmin, reloadKey],
    enabled: !!user?.id && (!!activeWorkspaceId || isSuperAdmin),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      let q = supabase.from('listings').select('*').eq('id', listingId);
      // Same RLS-backed ownership read, deduplicated across table/expansion and page returns.
      if (!isSuperAdmin && activeWorkspaceId) q = q.eq('workspace_owner_id', activeWorkspaceId);
      const { data, error } = await q.abortSignal(signal).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const row = useMemo(() => raw ? mapLocalListingRow(raw) : null, [raw]);

  if (!row || !raw) return null;
  const live = sourceYad2Url(row);
  const rawAff = raw;
  const affiliateActive = !!rawAff.affiliate_enabled && Number(rawAff.affiliate_reward_amount ?? 0) > 0;
  const fav = isFavorite(listingId);
  // A board that shows this property opens the edit form inside its open card; elsewhere the property page opens in edit mode.
  const openEdit = () => { if (!window.dispatchEvent(new CustomEvent(PROPERTY_EDIT_INLINE_EVENT, { detail: { listingId }, cancelable: true }))) return; const state = { ...returnState(), returnTo: window.location.pathname + window.location.search, openEdit: true }; navigate(`/properties/${listingId}`, { state }); };
  const tile = 'flex h-full w-14 shrink-0 items-center justify-center bg-white transition-colors duration-200 [&_svg]:h-6 [&_svg]:w-6';
  return (
    <div className={swipe ? 'absolute inset-0 flex items-stretch bg-white' : 'relative flex items-center justify-start'} onClick={(e) => e.stopPropagation()}>
      <ConfirmNavigationDialog intent={navIntent} onClose={() => setNavIntent(null)} />
      {/* Swipe strip, from the row's edge: the menu, edit, share and favorite. Only the heart changes when on: it fills red. */}
      {swipe && <>
        <button type="button" title="עריכת הנכס" aria-label="עריכת הנכס" onClick={openEdit} className={`${tile} order-3 text-foreground`}><Pencil /></button>
        <button type="button" title="שיתוף" aria-label="שיתוף" onClick={() => requestPropertyTool(listingId, 'share')} className={`${tile} order-2 text-primary`}><Share2 /></button>
        {/* A found property: assigning it to a client takes the heart's place; the heart moves into the menu. */}
        {isFound
          ? <button type="button" title="שיוך ללקוח" aria-label={assignedCount ? `שיוך ללקוח, משויך ל־${assignedCount}` : 'שיוך ללקוח'} onClick={() => requestAssignToClient(listingId)} className={`${tile} order-4 text-[hsl(var(--sale))]`}><span className="relative inline-flex"><UserPlus />{assignedCount > 0 && <ToolCountBadge count={assignedCount} />}</span></button>
          : <button type="button" aria-pressed={fav} title={fav ? 'הסרה מהמועדפים' : 'הוספה למועדפים'} aria-label={fav ? 'הסרה מהמועדפים' : 'הוספה למועדפים'} onClick={() => void toggleFavorite(listingId)} className={`${tile} order-4 text-destructive`}><Heart className={fav ? 'fill-current' : ''} /></button>}
      </>}
      <DropdownMenu onOpenChange={onMenuOpenChange}>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" className={swipe ? 'order-1 h-full w-12 shrink-0 rounded-none bg-white text-foreground hover:bg-white' : 'h-8 w-8 bg-transparent hover:bg-transparent'} title="ניהול המודעה שלי" aria-label="ניהול המודעה שלי">
            <MoreVertical className={swipe ? 'h-7 w-7' : 'h-4 w-4'} strokeWidth={swipe ? 2.5 : 2} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-auto min-w-52 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuLabel className="text-xs">ניהול המודעה שלי</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {/* Fixed order in every property menu: edit, share, campaign, activity, contact buttons; then favorites, photos and delete. */}
          {!swipe && <DropdownMenuItem className="gap-2 text-sm" onSelect={openEdit}>
            <Pencil className="h-4 w-4 text-primary" /> עריכת הנכס
          </DropdownMenuItem>}
          {!swipe && <DropdownMenuItem className="gap-2 text-sm" onSelect={() => setShareOpen(true)}>
            <Share2 className="h-4 w-4 text-[hsl(var(--nav-chats))]" /> שתף נכס
          </DropdownMenuItem>}
          <DropdownMenuItem className="gap-2 text-sm" onSelect={() => setNavIntent({ ...CAMPAIGN_INTENT_COPY, go: () => navigate(`/campaigns?tab=create&channel=facebook&properties=${row.localId}&listing=${row.localId}&fresh=1`, { state: returnState() }) })}>
            <Megaphone className="h-4 w-4" /> צור קמפיין לנכס
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2 text-sm" onSelect={() => setActivityOpen(true)}>
            <Activity className="h-4 w-4 text-primary" /> פעילות הנכס
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2 text-sm" onSelect={() => setContactOpen(true)}><MousePointerClick className="h-4 w-4 text-[#25D366]" />כפתורי פנייה בנכס</DropdownMenuItem>
          {!brokersOnly && <DropdownMenuItem className="gap-2 text-sm" onSelect={() => setRewardOpen(true)}>
            <Handshake className={`h-4 w-4 ${affiliateActive ? 'text-success' : ''}`} /> {affiliateActive ? 'שיווק שותפים פעיל' : 'הגדר שיווק שותפים'}
          </DropdownMenuItem>}
          {onOpenNewPage ? <DropdownMenuItem className="gap-2 text-sm" onSelect={() => setNavIntent({ ...OPEN_PAGE_INTENT_COPY, go: onOpenNewPage })}><ExternalLink className="h-4 w-4" /> פתיחה בעמוד חדש</DropdownMenuItem> : null}
          {(!swipe || isFound) && <DropdownMenuItem className="gap-2 text-sm" onSelect={() => void toggleFavorite(listingId)} aria-pressed={fav}>
            <Heart className={`h-4 w-4 text-destructive ${fav ? 'fill-current' : ''}`} /> {fav ? 'הסרה מהמועדפים' : 'הוספה למועדפים'}
          </DropdownMenuItem>}
          <RotateFirstTwoPhotosAction scope={{ type: 'listing', listingId, label: row.title || 'הנכס' }} onCompleted={() => setReloadKey(key => key + 1)} />
          <DropdownMenuSeparator />
          <DropdownMenuItem className="gap-2 text-sm text-destructive focus:text-destructive" onSelect={() => setConfirm(true)}>
            <Trash2 className="h-4 w-4" /> מחיקת נכס
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {panelSlot && activityOpen ? createPortal(<ListingActivityDialog inline listingId={listingId} title={row.title || 'הנכס'} open onOpenChange={setActivityOpen} />, panelSlot)
        : <ListingActivityDialog listingId={listingId} title={row.title || 'הנכס'} open={activityOpen && !panelSlot} onOpenChange={setActivityOpen} />}
      <PropertyShareMenu results={[row]} iconOnly variant="ghost" hidePublish hideTrigger open={shareOpen} onOpenChange={setShareOpen} />
      <RewardDialog listing={rewardOpen ? raw : null} open={rewardOpen}
        onOpenChange={(v) => { setRewardOpen(v); if (!v) setReloadKey((k) => k + 1); }} />
      {(() => { const contact = <PropertyContactVisibilityDialog inline={!!panelSlot && contactOpen} listingId={listingId} workspaceOwnerId={String(raw.workspace_owner_id ?? activeWorkspaceId ?? '')} options={(raw.contact_options ?? null) as ContactOptions | null} open={contactOpen} onOpenChange={setContactOpen} onSaved={options => { window.dispatchEvent(propertyContactOptionsEvent(listingId, options)); setReloadKey(key => key + 1); }} />; return panelSlot && contactOpen ? createPortal(contact, panelSlot) : contact; })()}
      <PropertyDeleteDialog count={1} open={confirm} deleting={del.isPending} onOpenChange={setConfirm}
        onConfirm={() => del.mutate([listingId], {
          onSuccess: () => { setConfirm(false); toast.success('הנכס נמחק'); window.location.reload(); },
          onError: (e: any) => toast.error(e?.message ?? 'המחיקה נכשלה'),
        })} />
    </div>
  );
}
