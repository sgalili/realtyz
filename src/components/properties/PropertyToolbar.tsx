import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Activity, ExternalLink, Handshake, Heart, Megaphone, MousePointerClick, Pencil, Share2, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useUserRole } from '@/hooks/useUserRole';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useListingFavorites } from '@/hooks/useListingFavorites';
import { useDeleteListings } from '@/hooks/useDeleteListings';
import { useNavigate } from '@/lib/router-compat';
import { returnState } from '@/lib/returnNav';
import { mapLocalListingRow } from '@/lib/propertySearch';
import { propertyContactOptionsEvent } from '@/lib/propertyContactOptions';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CardToolPanel, cardToolButtonClass, CardToolArrow, type CardToolTone } from '@/components/leads/cardTools/CardTools';
import { ListingActivityDialog } from './ListingActivityDialog';
import { PropertyShareMenu } from './PropertyShareMenu';
import { PropertyContactVisibilityDialog } from './PropertyContactVisibilityDialog';
import { PROPERTY_EDIT_INLINE_EVENT } from './PropertyRowActions';
import { RewardDialog } from '@/components/affiliate/RewardDialog';
import type { ContactOptions } from '@/components/public/PropertyContactActions';

type Tool = 'activity' | 'share' | 'campaign' | 'contact' | 'delete';

/**
 * The property's tools in one frozen row at the center, the same pattern as the client card toolbar:
 * each tool opens its panel below, the rest of the card dims, and the up arrow (or the tool again) closes it.
 */
export function PropertyToolbar({ listingId, onOpenNewPage, onPanelChange, closeSignal = 0 }: { listingId: string; onOpenNewPage?: () => void; onPanelChange?: (open: boolean) => void; closeSignal?: number }) {
  const { user } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const { isSuperAdmin } = useUserRole();
  const brokersOnly = useBrokersOnly();
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useListingFavorites();
  const del = useDeleteListings();
  const [tool, setTool] = useState<Tool | null>(null);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => { onPanelChange?.(tool !== null); }, [tool]);
  useEffect(() => { if (closeSignal) setTool(null); }, [closeSignal]);
  const { data: raw } = useQuery({
    queryKey: ['owner-listing-actions', user?.id, activeWorkspaceId, listingId, isSuperAdmin, reloadKey],
    enabled: !!user?.id && (!!activeWorkspaceId || isSuperAdmin),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      let q = supabase.from('listings').select('*').eq('id', listingId);
      if (!isSuperAdmin && activeWorkspaceId) q = q.eq('workspace_owner_id', activeWorkspaceId);
      const { data, error } = await q.abortSignal(signal).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const row = useMemo(() => raw ? mapLocalListingRow(raw) : null, [raw]);
  if (!row || !raw) return null;
  const title = row.title || 'הנכס';
  const fav = isFavorite(listingId);
  const affiliateActive = !!raw.affiliate_enabled && Number(raw.affiliate_reward_amount ?? 0) > 0;
  const toggle = (next: Tool) => setTool(current => current === next ? null : next);
  const openEdit = () => {
    setTool(null);
    if (!window.dispatchEvent(new CustomEvent(PROPERTY_EDIT_INLINE_EVENT, { detail: { listingId }, cancelable: true }))) return;
    navigate(`/properties/${listingId}`, { state: { ...returnState(), returnTo: window.location.pathname + window.location.search, openEdit: true } });
  };

  const button = (key: Tool | null, tone: CardToolTone, label: string, icon: ReactNode, onClick: () => void, pressed = false) => {
    const active = key ? tool === key : pressed;
    return <button key={label} type="button" aria-label={label} title={label} aria-expanded={key ? active : undefined} aria-pressed={active} onClick={onClick} className={cardToolButtonClass(tone, active)}>
      {icon}
      {key && active && <CardToolArrow tone={tone} />}
    </button>;
  };
  const icon = 'h-[23px] w-[23px]';

  return <div dir="rtl" className="space-y-2" onClick={event => event.stopPropagation()}>
    <div role="toolbar" aria-label="כלי הנכס" className="sticky top-0 z-30 -mx-1 flex justify-center bg-card/95 px-1 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="flex h-10 min-w-0 items-center justify-center gap-1.5 overflow-x-auto whitespace-nowrap sm:gap-2">
        {button('activity', 'rita', 'פעילות הנכס', <Activity className={icon} strokeWidth={1.8} />, () => toggle('activity'))}
        {button(null, 'task', fav ? 'הסרה מהמועדפים' : 'הוספה למועדפים', <Heart className={cn(icon, 'text-destructive', fav && 'fill-current')} strokeWidth={1.8} />, () => void toggleFavorite(listingId), false)}
        {button('share', 'chats', 'שיתוף הנכס', <Share2 className={icon} strokeWidth={1.8} />, () => toggle('share'))}
        {button(null, 'rita', 'עריכת הנכס', <Pencil className={icon} strokeWidth={1.8} />, openEdit)}
        {button('campaign', 'matching', 'קמפיין לנכס', <Megaphone className={icon} strokeWidth={1.8} />, () => toggle('campaign'))}
        {button('contact', 'scan', 'כפתורי פנייה בנכס', <MousePointerClick className={icon} strokeWidth={1.8} />, () => toggle('contact'))}
        {!brokersOnly && button(null, 'signature', affiliateActive ? 'שיווק שותפים פעיל' : 'הגדרת שיווק שותפים', <Handshake className={cn(icon, affiliateActive && 'text-success')} strokeWidth={1.8} />, () => setRewardOpen(true))}
        {onOpenNewPage && button(null, 'rita', 'פתיחה בעמוד מלא', <ExternalLink className={icon} strokeWidth={1.8} />, onOpenNewPage)}
        {button('delete', 'ritaOff', 'מחיקת הנכס', <Trash2 className={cn(icon, tool !== 'delete' && 'text-destructive')} strokeWidth={1.8} />, () => toggle('delete'))}
      </div>
    </div>

    {tool === 'activity' && <CardToolPanel tone="rita" icon={<Activity className={icon} strokeWidth={1.8} />} title={`פעילות הנכס: ${title}`} onClose={() => setTool(null)}>
      <ListingActivityDialog inline listingId={listingId} title={title} open onOpenChange={open => { if (!open) setTool(null); }} />
    </CardToolPanel>}
    {tool === 'share' && <CardToolPanel tone="chats" icon={<Share2 className={icon} strokeWidth={1.8} />} title="שיתוף הנכס" onClose={() => setTool(null)}>
      <PropertyShareMenu results={[row]} inline hidePublish onOpenChange={open => { if (!open) setTool(null); }} />
    </CardToolPanel>}
    {tool === 'campaign' && <CardToolPanel tone="matching" icon={<Megaphone className={icon} strokeWidth={1.8} />} title="קמפיין לנכס" onClose={() => setTool(null)}>
      <div className="space-y-3 p-3 text-sm">
        <p className="text-muted-foreground">פרסום הנכס בקבוצות, בדף הפייסבוק או בוואטסאפ. מסך הקמפיינים ייפתח עם הנכס כבר בחור, וחץ החזרה יחזיר אותך לכאן.</p>
        <div className="flex flex-wrap gap-2">
          {([['facebook', 'פייסבוק'], ['whatsapp', 'וואטסאפ']] as const).map(([channel, label]) => <Button key={channel} type="button" variant="outline" className="gap-1.5" onClick={() => navigate(`/campaigns?tab=create&channel=${channel}&properties=${row.localId}&listing=${row.localId}&fresh=1`, { state: { ...returnState(), returnTo: window.location.pathname + window.location.search } })}><Megaphone className="h-4 w-4" />קמפיין ב{label}</Button>)}
        </div>
      </div>
    </CardToolPanel>}
    {tool === 'contact' && <CardToolPanel tone="scan" icon={<MousePointerClick className={icon} strokeWidth={1.8} />} title="כפתורי פנייה בנכס" onClose={() => setTool(null)}>
      <PropertyContactVisibilityDialog inline listingId={listingId} workspaceOwnerId={String(raw.workspace_owner_id ?? activeWorkspaceId ?? '')} options={(raw.contact_options ?? null) as ContactOptions | null} open onOpenChange={open => { if (!open) setTool(null); }} onSaved={options => { window.dispatchEvent(propertyContactOptionsEvent(listingId, options)); setReloadKey(key => key + 1); }} />
    </CardToolPanel>}
    {tool === 'delete' && <CardToolPanel tone="ritaOff" icon={<Trash2 className={cn(icon, 'text-destructive')} strokeWidth={1.8} />} title="מחיקת הנכס" onClose={() => setTool(null)}>
      <div className="space-y-3 p-3 text-sm">
        <p>מחיקת נכס אחד: <span className="font-semibold">{title}</span>. הנכס יוסר מהמאגר, מהדף הציבורי ומהשיתופים. אי אפשר לבטל.</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setTool(null)}>ביטול</Button>
          <Button type="button" variant="destructive" disabled={del.isPending} onClick={() => del.mutate([listingId], { onSuccess: () => { toast.success('הנכס נמחק'); window.location.reload(); }, onError: (e: any) => toast.error(e?.message ?? 'המחיקה נכשלה') })}>מחיקת נכס אחד</Button>
        </div>
      </div>
    </CardToolPanel>}
    <RewardDialog listing={rewardOpen ? raw : null} open={rewardOpen} onOpenChange={open => { setRewardOpen(open); if (!open) setReloadKey(key => key + 1); }} />
  </div>;
}
