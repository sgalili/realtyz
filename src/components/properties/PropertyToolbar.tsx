import { EditPropertyDialog } from './EditPropertyDialog';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { CampaignServiceIcon } from '@/components/campaigns/CampaignServiceIcon';
import { CAMPAIGN_CHANNELS } from '@/lib/campaignChannels';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listingCampaignStatus, loadListingCampaigns } from '@/lib/listingCampaigns';
import { TaskBellIcon } from '@/components/tasks/TaskBellIcon';
import TaskFormDialog, { TASK_TYPE_OPTIONS, type TaskFormValues } from '@/components/tasks/TaskFormDialog';
import { toast } from 'sonner';
import { Activity, ExternalLink, Handshake, Megaphone, MoreVertical, Pencil, Share2, Trash2, UserPlus } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { RotateFirstTwoPhotosAction } from '@/components/admin/RotateFirstTwoPhotosAction';
import { sourceYad2Url } from '@/lib/yad2Ad';
import { AssignedClientsHeading, AssignListingToClients, PROPERTY_ASSIGN_EVENT, takePendingAssign } from './AssignListingToClients';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useUserRole } from '@/hooks/useUserRole';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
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
import { RewardDialog } from '@/components/affiliate/RewardDialog';
import { PropertyRitaFace } from './PropertyRitaButton';
import { PROPERTY_RITA_EVENT } from '@/lib/propertyAutomation';
import type { ContactOptions } from '@/components/public/PropertyContactActions';

type Tool = 'activity' | 'task' | 'clients' | 'share' | 'campaign' | 'contact' | 'edit' | 'delete';
/** The property was saved in the tools' edit panel: lists reload it. */
export const PROPERTY_EDITED_EVENT = 'property:edited';
/** The edit panel opened or closed (the card hides its contact buttons meanwhile). */
export const PROPERTY_EDIT_PANEL_EVENT = 'property:edit-panel';

/**
 * The property's tools in one frozen row at the center, the same pattern as the client card toolbar:
 * each tool opens its panel below, the rest of the card dims, and the up arrow (or the tool again) closes it.
 */
/** The same eight campaign types as the campaigns page; each opens its own creation screen with this property. */
export const PROPERTY_CAMPAIGN_OPTIONS = [
  { key: 'whatsapp-personal', label: 'הוואטסאפ שלי', channel: 'whatsapp', wa: 'personal', icon: 'whatsapp' },
  { key: 'whatsapp-official', label: 'הוואטסאפ של ריטה', channel: 'whatsapp', wa: 'official', icon: 'whatsapp_wba' },
  { key: 'facebook', label: 'פייסבוק', channel: 'facebook', icon: 'facebook' },
  { key: 'instagram', label: 'אינסטגרם', channel: 'instagram', icon: 'instagram' },
  { key: 'sms', label: 'מסרון', channel: 'sms', icon: 'sms' },
  { key: 'email', label: 'אימייל', channel: 'email', icon: 'email' },
  { key: 'ai-call', label: 'שיחת טלפון AI', channel: 'ai-call', icon: 'ai-call' },
  { key: 'ivr', label: 'הודעה טלפונית מוקלטת', channel: 'ivr', icon: 'ivr' },
] as const;

/** The sticky tools row: 40px of buttons and 6px above and below. Open panels freeze their title right under it. */
const TOOLBAR_HEIGHT = 52;

export function PropertyToolbar({ listingId, onOpenNewPage, onPanelChange, closeSignal = 0, hideAssign = false }: { listingId: string; onOpenNewPage?: () => void; onPanelChange?: (open: boolean) => void; closeSignal?: number; /** Inside a client's card the property is already assigned there. */ hideAssign?: boolean }) {
  const { user } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const { isSuperAdmin } = useUserRole();
  const brokersOnly = useBrokersOnly();
  const navigate = useNavigate();
  const del = useDeleteListings();
  const [tool, setTool] = useState<Tool | null>(null);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => { onPanelChange?.(tool !== null); }, [tool]);
  useEffect(() => { window.dispatchEvent(new CustomEvent(PROPERTY_EDIT_PANEL_EVENT, { detail: { listingId, open: tool === 'edit' } })); }, [tool, listingId]);
  useEffect(() => { if (closeSignal) setTool(null); }, [closeSignal]);
  // "שיוך ללקוח" from the row's swipe strip or menu opens this tool, also when the card opens only now.
  useEffect(() => {
    const pending = takePendingAssign(listingId);
    if (pending) setTool(pending);
    const onAssign = (event: Event) => { const detail = (event as CustomEvent<{ listingId?: string; tool?: Tool }>).detail; if (detail?.listingId === listingId) { takePendingAssign(listingId); setTool(detail.tool ?? 'clients'); } };
    window.addEventListener(PROPERTY_ASSIGN_EVENT, onAssign);
    // Rita's button in the card's head opens (or closes) her panel here.
    const onRita = (event: Event) => { if ((event as CustomEvent<{ listingId?: string }>).detail?.listingId === listingId) setTool(current => current === 'contact' ? null : 'contact'); };
    window.addEventListener(PROPERTY_RITA_EVENT, onRita);
    return () => { window.removeEventListener(PROPERTY_ASSIGN_EVENT, onAssign); window.removeEventListener(PROPERTY_RITA_EVENT, onRita); };
  }, [listingId]);
  // The numbers on the tools: clients this property is assigned to, and campaigns made for it (hidden at 0).
  const { data: badges } = useQuery({
    queryKey: ['property-tool-badges', listingId],
    staleTime: 30_000,
    queryFn: async () => {
      const [clients, campaigns] = await Promise.all([
        (supabase.from('lead_listings') as any).select('id', { count: 'exact', head: true }).eq('listing_id', listingId),
        (supabase.from('campaign_logs') as any).select('id,series_id,channel,created_at,status').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(1000),
      ]);
      // One line per campaign (a series counts once), newest first: the same list the panel shows.
      const seen = new Set<string>(); const logRows: { id: string; channel: string; created_at: string; status: string | null }[] = [];
      for (const r of (campaigns.data ?? []) as { id: string; series_id: string | null; channel: string | null; created_at: string; status: string | null }[]) {
        const k = r.series_id || r.id; if (seen.has(k)) continue; seen.add(k); logRows.push({ id: r.id, channel: String(r.channel ?? ''), created_at: r.created_at, status: r.status });
      }
      return { clients: clients.count ?? 0, logs: logRows.length, logRows };
    },
  });
  // Every campaign made for this property, any status (queued, sending, done): one number on the megaphone and the list in its panel.
  const { data: listingCampaigns = [] } = useQuery({
    queryKey: ['listing-campaigns', listingId], staleTime: 30_000,
    queryFn: () => loadListingCampaigns(listingId).catch(() => []),
  });
  const campaignCount = listingCampaigns.length + (badges?.logs ?? 0);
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
  // Open tasks tied to this property (scheduled_items.metadata.listing_id), counted on the bell like a client's tasks.
  const queryClient = useQueryClient();
  // The open tasks themselves: the bell's number is their count, and the task panel lists them.
  const { data: openTaskRows = [] } = useQuery({
    queryKey: ['listing-tasks', listingId], enabled: !!user?.id, staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('scheduled_items').select('id,title,content,scheduled_for,metadata').eq('item_type', 'task').eq('status', 'pending').eq('metadata->>listing_id', listingId).order('scheduled_for', { ascending: true }).limit(50);
      if (error) return [];
      return (data ?? []) as { id: string; title: string | null; content: string | null; scheduled_for: string; metadata: Record<string, unknown> | null }[];
    },
  });
  const openTasks = openTaskRows.length;
  const saveListingTask = async (values: TaskFormValues, listingTitle: string) => {
    const text = values.text.trim();
    const { error } = await (supabase as any).from('scheduled_items').insert({
      user_id: user!.id, title: text.slice(0, 120), content: text, item_type: 'task', channel: 'internal', status: 'pending',
      scheduled_for: new Date(values.when).toISOString(),
      metadata: { listing_id: listingId, listing_title: listingTitle, lead_id: values.lead?.id ?? null, lead_name: values.lead?.full_name ?? null, priority: values.priority, action_type: values.actionType ?? 'follow_up', whatsapp_reminder_recipient: values.whatsappRecipient ?? null, calendar_sync: values.calendarSync !== false },
    });
    if (error) throw error;
    toast.success(`${TASK_TYPE_OPTIONS.find(o => o.value === values.actionType)?.label ?? 'משימה'} נשמרה`);
    setTool(null);
    void queryClient.invalidateQueries({ queryKey: ['listing-tasks', listingId] });
    void queryClient.invalidateQueries({ queryKey: ['command-center-tasks'] });
  };
  const row = useMemo(() => raw ? mapLocalListingRow(raw) : null, [raw]);
  if (!row || !raw) return null;
  const title = row.title || 'הנכס';
  const affiliateActive = !!raw.affiliate_enabled && Number(raw.affiliate_reward_amount ?? 0) > 0;
  const toggle = (next: Tool) => setTool(current => current === next ? null : next);
  // Editing opens under the tools like every other tool; the tools row stays.
  const openEdit = () => toggle('edit');

  const button = (key: Tool | null, tone: CardToolTone, label: string, icon: ReactNode, onClick: () => void, pressed = false, count = 0) => {
    const active = key ? tool === key : pressed;
    return <button key={label} type="button" aria-label={count > 0 ? `${label} (${count})` : label} title={label} aria-expanded={key ? active : undefined} aria-pressed={active} onClick={onClick} className={cn(cardToolButtonClass(tone, active), 'relative')}>
      {icon}
      {count > 0 && <span aria-hidden="true" className="absolute -right-1 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-[11px] font-bold leading-none text-white">{count > 99 ? '99+' : count}</span>}
      {key && active && <CardToolArrow tone={tone} />}
    </button>;
  };
  const icon = 'h-[23px] w-[23px]';

  // display:contents lets the toolbar stick for the whole expanded card, not only inside this wrapper; it sits 8px closer to the title.
  return <div dir="rtl" className="contents" onClick={event => event.stopPropagation()}>
    <div role="toolbar" aria-label="כלי הנכס" className="sticky top-0 z-30 -mx-1 -mt-4 mb-1 flex justify-center bg-card/95 px-1 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="-mb-3 -mt-2.5 flex h-[62px] w-full min-w-0 items-center justify-evenly gap-1.5 overflow-x-auto pb-3 pt-2.5 whitespace-nowrap sm:max-w-xl sm:gap-3">
        {/* One order in every tools row: activity on the right, then tasks, assigning, sharing, editing, campaigns; more options at the left end. */}
        {button('activity', 'activity', 'פעילות הנכס', <Activity className={icon} strokeWidth={1.8} />, () => toggle('activity'))}
        {button('task', 'task', openTasks ? `${openTasks} פתוחים לנכס` : 'הוספה לנכס', <TaskBellIcon className={icon} strokeWidth={1.8} />, () => toggle('task'), false, openTasks)}
        {!hideAssign && button('clients', 'signature', 'שיוך ללקוח', <UserPlus className={icon} strokeWidth={1.8} />, () => toggle('clients'), false, badges?.clients ?? 0)}
        {button('share', 'share', 'שיתוף הנכס', <Share2 className={icon} strokeWidth={1.8} />, () => toggle('share'))}
        {button('edit', 'rita', 'עריכת הנכס', <Pencil className={icon} strokeWidth={1.8} />, openEdit)}
        {button('campaign', 'campaign', 'קמפיין לנכס', <Megaphone className={icon} strokeWidth={1.8} />, () => toggle('campaign'), false, campaignCount)}
        {!brokersOnly && button(null, 'signature', affiliateActive ? 'שיווק שותפים פעיל' : 'הגדרת שיווק שותפים', <Handshake className={cn(icon, affiliateActive && 'text-success')} strokeWidth={1.8} />, () => setRewardOpen(true))}
        {/* Everything that has no button in this row: favorites, the full page, the original ad, photo order and deleting. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="אפשרויות נוספות" title="אפשרויות נוספות" className={cn(cardToolButtonClass('rita', tool === 'delete'))}><MoreVertical className={icon} strokeWidth={2} /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56" onClick={event => event.stopPropagation()}>
            {onOpenNewPage && <DropdownMenuItem className="gap-2 text-sm" onSelect={onOpenNewPage}><ExternalLink className="h-4 w-4" />פתיחה בעמוד מלא</DropdownMenuItem>}
            {sourceYad2Url(row) && <DropdownMenuItem className="gap-2 text-sm" onSelect={() => window.open(sourceYad2Url(row)!, '_blank', 'noopener,noreferrer')}><ExternalLink className="h-4 w-4" />המודעה המקורית ביד 2</DropdownMenuItem>}
            <RotateFirstTwoPhotosAction scope={{ type: 'listing', listingId, label: title }} onCompleted={() => setReloadKey(key => key + 1)} />
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2 text-sm text-destructive focus:text-destructive" onSelect={() => setTool('delete')}><Trash2 className="h-4 w-4" />מחיקת הנכס</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>

    <div className="mb-3 empty:hidden">
    {tool === 'activity' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="activity" icon={<Activity className={icon} strokeWidth={1.8} />} title={`פעילות הנכס: ${title}`} onClose={() => setTool(null)}>
      <ListingActivityDialog inline listingId={listingId} title={title} open onOpenChange={open => { if (!open) setTool(null); }} />
    </CardToolPanel>}
    {tool === 'task' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="task" icon={<TaskBellIcon className={icon} strokeWidth={1.8} plus={false} />} title="סיור, משימה, שיחה או הערה" onClose={() => setTool(null)}>
      <TaskFormDialog inline open onOpenChange={(v) => { if (!v) setTool(null); }} title={`הוספה לנכס: ${title}`} submitLabel="שמירת המטלה" initial={{ text: '' }} onSubmit={(values) => saveListingTask(values, title)} />
      {/* What is already open for this property, at the bottom, each with its own type icon. */}
      {openTaskRows.length > 0 && <div className="space-y-1 border-t px-3 pb-2 pt-3">
        <p className="text-sm font-semibold">{`פתוחים לנכס (${openTaskRows.length})`}</p>
        <ul className="divide-y">
          {openTaskRows.map(task => { const type = TASK_TYPE_OPTIONS.find(o => o.value === task.metadata?.action_type) ?? TASK_TYPE_OPTIONS[1]!; const TypeIcon = type.icon; return <li key={task.id}><button type="button" onClick={() => navigate('/tasks?tab=tasks')} className="flex w-full items-center gap-2.5 py-2.5 text-start hover:bg-muted/50">
            <TypeIcon className={`h-5 w-5 shrink-0 ${type.text}`} strokeWidth={1.8} aria-label={type.label} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{task.title || task.content || type.label}</span>
              <span className="block text-xs text-muted-foreground">{type.label} · {new Date(task.scheduled_for).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}{task.metadata?.lead_name ? ` · ${String(task.metadata.lead_name)}` : ''}</span></span>
          </button></li>; })}
        </ul>
      </div>}
    </CardToolPanel>}
    {tool === 'clients' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="signature" icon={<UserPlus className={icon} strokeWidth={1.8} />} title="שיוך ללקוח" heading={<AssignedClientsHeading listingId={listingId} />} onClose={() => setTool(null)}>
      <AssignListingToClients inline listingId={listingId} />
    </CardToolPanel>}
    {tool === 'share' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="share" icon={<Share2 className={icon} strokeWidth={1.8} />} title="שיתוף הנכס" onClose={() => setTool(null)}>
      <PropertyShareMenu results={[row]} inline hidePublish onOpenChange={open => { if (!open) setTool(null); }} />
    </CardToolPanel>}
    {tool === 'campaign' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="campaign" icon={<Megaphone className={icon} strokeWidth={1.8} />} title="קמפיין לנכס" onClose={() => setTool(null)}>
      <div className="p-3">
        <Select onValueChange={value => { const option = PROPERTY_CAMPAIGN_OPTIONS.find(item => item.key === value); if (option) navigate(`/campaigns?tab=${option.channel === 'facebook' || option.channel === 'instagram' ? 'create' : 'broadcast'}&channel=${option.channel}${'wa' in option ? `&wa=${option.wa}` : ''}&properties=${row.localId}&listing=${row.localId}&fresh=1`, { state: { ...returnState(), returnTo: window.location.pathname + window.location.search } }); }}>
          <SelectTrigger aria-label="סוג הקמפיין" className="h-12 text-base"><SelectValue placeholder="בחירת סוג הקמפיין" /></SelectTrigger>
          <SelectContent dir="rtl">
            {PROPERTY_CAMPAIGN_OPTIONS.map(option => <SelectItem key={option.key} value={option.key} className="py-2.5 text-base"><span className="flex items-center gap-2.5">{option.key === 'whatsapp-official' ? <IdentityAvatar who="rita" className="h-6 w-6 shrink-0 rounded-md object-cover" /> : option.key === 'whatsapp-personal' ? <IdentityAvatar who="self" className="h-6 w-6 shrink-0 rounded-full object-cover" /> : <CampaignServiceIcon channel={option.icon} className="h-5 w-5" />}{option.label}</span></SelectItem>)}
          </SelectContent>
        </Select>
        {/* The campaigns already made for this property, with where each one stands. */}
        {campaignCount > 0 && <div className="mt-4 space-y-1">
          <p className="text-sm font-semibold">{`קמפיינים לנכס (${campaignCount})`}</p>
          <ul className="divide-y">
            {(badges?.logRows ?? []).map(log => <li key={log.id}><button type="button" onClick={() => navigate(`/campaigns?tab=published&feed=${log.channel || 'facebook'}&listing=${listingId}`, { state: { returnTo: `${window.location.pathname}${window.location.search}` } })} className="flex w-full items-center gap-2.5 py-2.5 text-start hover:bg-muted/50">
              <CampaignServiceIcon channel={/official|wba/.test(log.channel) ? 'whatsapp_official' : log.channel.startsWith('whatsapp') ? 'whatsapp' : (log.channel || 'facebook')} className="h-6 w-6 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{`קמפיין ב${CAMPAIGN_CHANNELS.find(c => c.id === log.channel)?.label ?? 'פייסבוק'}`}</span>
                <span className="block text-xs text-muted-foreground">{new Date(log.created_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' })}</span></span>
              <span className="shrink-0 text-xs font-semibold text-success">{/fail|error/i.test(String(log.status ?? '')) ? 'נכשל' : /schedul|pending|queued/i.test(String(log.status ?? '')) ? 'מתוזמן' : 'פורסם'}</span>
            </button></li>)}
            {listingCampaigns.map(item => { const status = listingCampaignStatus(item); return <li key={item.key} className="flex items-center gap-2.5 py-2.5">
              <CampaignServiceIcon channel={item.channel === 'facebook' ? 'facebook' : 'whatsapp'} className="h-6 w-6 shrink-0" />
              <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' })}{item.total ? ` · ${item.total} ${item.channel === 'facebook' ? 'קבוצות' : item.channel === 'personal_contact' ? 'נמענים' : item.channel === 'personal_status' ? 'סטורי' : 'קבוצות'}` : ''}</p></div>
              <span className={cn('shrink-0 text-xs font-semibold', status.tone === 'success' && 'text-success', status.tone === 'warning' && 'text-orange-600', status.tone === 'destructive' && 'text-destructive', status.tone === 'muted' && 'text-muted-foreground')}>{status.label}</span>
            </li>; })}
          </ul>
        </div>}
      </div>
    </CardToolPanel>}
    {tool === 'contact' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="rita" icon={<PropertyRitaFace options={(raw.contact_options ?? null) as ContactOptions | null} size={26} />} title="מענה אוטומטי לפניות" onClose={() => setTool(null)}>
      <PropertyContactVisibilityDialog inline listingId={listingId} workspaceOwnerId={String(raw.workspace_owner_id ?? activeWorkspaceId ?? '')} options={(raw.contact_options ?? null) as ContactOptions | null} open onOpenChange={open => { if (!open) setTool(null); }} onSaved={options => { window.dispatchEvent(propertyContactOptionsEvent(listingId, options)); setReloadKey(key => key + 1); }} />
    </CardToolPanel>}
    {tool === 'edit' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="rita" icon={<Pencil className={icon} strokeWidth={1.8} />} title="עריכת הנכס" heading={<span className="flex min-w-0 items-center justify-between gap-2"><span className="shrink-0">עריכת הנכס</span><span data-edit-save-slot={listingId} className="flex shrink-0" /></span>} onClose={() => setTool(null)}>
      <EditPropertyDialog inline saveSlot={listingId} open property={{ ...raw, id: listingId } as never} onOpenChange={open => { if (!open) setTool(null); }} onSaved={() => { setTool(null); setReloadKey(key => key + 1); window.dispatchEvent(new CustomEvent(PROPERTY_EDITED_EVENT, { detail: { listingId } })); }} />
    </CardToolPanel>}
    {tool === 'delete' && <CardToolPanel stickyTop={TOOLBAR_HEIGHT} tone="ritaOff" icon={<Trash2 className={cn(icon, 'text-destructive')} strokeWidth={1.8} />} title="מחיקת הנכס" onClose={() => setTool(null)}>
      <div className="space-y-3 p-3 text-sm">
        <p>מחיקת נכס אחד: <span className="font-semibold">{title}</span>. הנכס יוסר מהמאגר, מהדף הציבורי ומהשיתופים. אי אפשר לבטל.</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setTool(null)}>ביטול</Button>
          <Button type="button" variant="destructive" disabled={del.isPending} onClick={() => del.mutate([listingId], { onSuccess: () => { toast.success('הנכס נמחק'); window.location.reload(); }, onError: (e: any) => toast.error(e?.message ?? 'המחיקה נכשלה') })}>מחיקת נכס אחד</Button>
        </div>
      </div>
    </CardToolPanel>}
    </div>
    <RewardDialog listing={rewardOpen ? raw : null} open={rewardOpen} onOpenChange={open => { setRewardOpen(open); if (!open) setReloadKey(key => key + 1); }} />
  </div>;
}
