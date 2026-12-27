import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { demoWaMonitorData, demoFbMonitorStack, demoPersonalWaAccounts, DEMO_FB_PAGE } from '@/lib/demoMonitoring';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { WaGroupKeywordMonitor } from '@/components/social/WaGroupKeywordMonitor';
import { FbKeywordMonitor } from '@/components/social/FbKeywordMonitor';
import { ChevronDown, Megaphone, Radar, Search, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { WaGroupDiscovery, decodeName } from '@/components/social/WaGroupDiscovery';
import { FacebookTargetsCard } from '@/components/profile/FacebookTargetsCard';
import { Input } from '@/components/ui/input';
import { usePersonalWaGroupLists } from '@/hooks/usePersonalWaGroupLists';
import { ListChecks, Users } from 'lucide-react';

const WA_GROUP_VIEWS = [
  { key: 'monitor', label: 'ניטור והתערבות', icon: Radar, color: '#0284c7' },
  { key: 'discover', label: 'מציאת קבוצות חדשות', icon: Search, color: '#059669' },
  { key: 'publish', label: 'פרסום לקבוצות', icon: Megaphone, color: '#dc2626' },
] as const;
import { WhatsAppAccountIdentity } from './WhatsAppAccountIdentity';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { BrandLogo } from '@/components/social/BrandLogo';
import { PersonalWaAccountSelector } from './PersonalWaAccountSelector';
import { readMonitoringActivity, controlMonitoringActivity } from '@/lib/monitoringActivity.functions';
import { readWaGroupMonitor } from '@/lib/waGroupMonitor.functions';
import { readMonitorStack } from '@/lib/fbMonitor.functions';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { isPersonalWaAccountUsable } from '@/lib/personalWhatsAppAccounts';
import { hasSavedMonitoring, shouldAutoResumeMonitoring } from '@/lib/monitoringPresentation';

/**
 * Monitoring has no stop or resume buttons: it runs whenever at least one
 * saved search is switched on, and a leftover user pause (including the queue
 * it held) is lifted quietly in the background without notifying the user.
 * Safety pauses are untouched: the server only clears 'user_paused'.
 */
export function MonitoringIntervention({ defaultTab = 'whatsapp' }: { defaultTab?: 'whatsapp' | 'facebook' } = {}) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const client = useQueryClient();
  const demo = usePublicWorkspace();
  const read = useServerFn(readMonitoringActivity);
  const control = useServerFn(controlMonitoringActivity);
  const readWa = useServerFn(readWaGroupMonitor);
  const readFb = useServerFn(readMonitorStack);
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [tab, setTab] = useState<'whatsapp' | 'facebook'>(defaultTab);
  const [menu, setMenu] = useState<'whatsapp' | 'facebook' | null>(null);
  // The last Facebook page chosen here is remembered on this device.
  const pageKey = `toraff:monitor-fb-page:${user?.id}:${workspace}`;
  const [pageId, setPageIdState] = useState<string | null>(null);
  useEffect(() => { try { setPageIdState(localStorage.getItem(pageKey)); } catch { /* storage is optional */ } }, [pageKey]);
  const setPageId = (id: string) => { setPageIdState(id); try { localStorage.setItem(pageKey, id); } catch { /* storage is optional */ } };
  const activity = useQuery({ queryKey: ['monitoring-activity', workspace], enabled: !!workspace, refetchInterval: 10000,
    queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace } }); } });
  const paused = activity.data?.paused ?? true;
  const wa = useQuery({ queryKey: ['wa-group-monitor', workspace], enabled: !!workspace, refetchInterval: demo ? false : 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); if (demo) return Promise.resolve(demoWaMonitorData(workspace)); return readWa({ data: { workspace } }); } });
  const fb = useQuery({ queryKey: ['fb-monitor-stack', workspace, 100], enabled: !!workspace, refetchInterval: demo ? false : 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); if (demo) return Promise.resolve(demoFbMonitorStack(workspace)); return readFb({ data: { workspace, limit: 100 } }); } });
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', user?.id, demo ? 'demo' : 'live'], enabled: !!user || !!demo, queryFn: () => demo ? Promise.resolve(demoPersonalWaAccounts()) : readAccounts() });
  const accounts = accountsQuery.data ?? [];
  const resolvedAccountId = accountId ?? accounts.find(account => !account.secondary)?.id ?? null;
  const shownPhone = accounts.find(account => account.id === resolvedAccountId && !!account.phone && isPersonalWaAccountUsable(account))?.phone ?? null;
  const saved = hasSavedMonitoring(wa.data?.rules ?? [], fb.data?.rules ?? []);

  const resuming = useRef(false);
  useEffect(() => {
    if (!workspace || resuming.current || !activity.data) return;
    if (!shouldAutoResumeMonitoring(activity.data.paused, saved)) return;
    resuming.current = true;
    void control({ data: { workspace, paused: false, confirmed: true } })
      .then(next => {
        client.setQueryData(['monitoring-activity', workspace], next);
        return Promise.all(['wa-group-monitor', 'fb-monitor-stack', 'personal-wa-campaign'].map(key => client.invalidateQueries({ queryKey: [key, workspace] })));
      })
      .catch(() => { /* Silent by design: the next poll retries. */ })
      .finally(() => { resuming.current = false; });
  }, [workspace, activity.data, saved, control, client]);

  const usable = accounts.filter(account => !!account.phone && isPersonalWaAccountUsable(account));
  const activeAccount = accounts.find(account => account.id === resolvedAccountId);
  const pages = (fb.data?.pages ?? (demo ? [DEMO_FB_PAGE] : [])) as typeof DEMO_FB_PAGE[];
  const activePage = pages.find(page => page.page_id === pageId) ?? pages[0] ?? null;
  const navigate = useNavigate();
  const [waView, setWaView] = useState<GroupView>(() => { const v = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('view') : null; return v === 'discover' || v === 'publish' ? v : 'monitor'; });
  const [fbView, setFbView] = useState<GroupView>('monitor');
  const [joinedNow, setJoinedNow] = useState(0);
  const [listName, setListName] = useState('');
  const groupLists = usePersonalWaGroupLists(workspace ?? undefined, activeAccount?.instanceId ?? undefined);
  // Publishing opens the group campaign; after joining, the groups joined today come already marked (and saved as a list when named).
  const openGroupCampaign = async (withJoined = false, listId?: string) => {
    let joined = '';
    if (withJoined && workspace) {
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const { data } = await (supabase as any).from('wa_group_discoveries').select('title').eq('workspace_owner_id', workspace).eq('status', 'joined').gte('updated_at', since).limit(30);
      joined = ((data ?? []) as { title: string | null }[]).map(row => decodeName(row.title) ?? '').filter(Boolean).join('|');
    }
    const params = new URLSearchParams({ channel: 'whatsapp', wa: 'personal', kind: 'group' });
    if (joined) params.set('joined', joined);
    if (withJoined && listName.trim()) params.set('saveList', listName.trim().slice(0, 60));
    if (listId) params.set('list', listId);
    navigate(`/campaigns?${params.toString()}`, { state: { returnTo: `/monitoring?view=${waView}` } });
  };
  return <section dir="rtl" className="mx-auto w-full max-w-3xl pb-28 pt-0">
    <Tabs value={tab} onValueChange={value => { setTab(value as 'whatsapp' | 'facebook'); setMenu(null); }} dir="rtl">
      {/* A white band above and below the tabs, so content scrolling under them never shows through. */}
      <div className="monitor-source-tabs sticky top-0 z-30 bg-background pb-2.5 pt-2.5">
        <TabsList dir="rtl" className="grid h-auto w-full grid-cols-2 gap-2 border-0 bg-transparent p-0">
          <TabsTrigger value="whatsapp" aria-label="קבוצות וואטסאפ" aria-haspopup={usable.length > 1 ? 'menu' : undefined} onClick={() => { if (tab === 'whatsapp' && usable.length > 1) setMenu(m => m === 'whatsapp' ? null : 'whatsapp'); }} className="personal-wa-source-button wa-source-personal data-[state=inactive]:opacity-45 data-[state=inactive]:grayscale flex h-14 min-h-14 w-full min-w-0 flex-row items-center justify-between gap-2 border-0 px-2 py-1 text-sm font-bold">
            <span className="flex min-w-0 flex-1 items-center gap-1">{workspace && <WhatsAppAccountIdentity workspace={workspace} accountId={activeAccount?.secondary ? activeAccount.id : undefined} phone={activeAccount?.phone ?? shownPhone} />}{usable.length > 1 && <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${menu === 'whatsapp' ? 'rotate-180' : ''}`} />}</span><WhatsAppIcon className="h-6 w-6 shrink-0 text-social-whatsapp" />
          </TabsTrigger>
          <TabsTrigger value="facebook" aria-label="קבוצות פייסבוק" aria-haspopup={pages.length > 1 ? 'menu' : undefined} onClick={() => { if (tab === 'facebook' && pages.length > 1) setMenu(m => m === 'facebook' ? null : 'facebook'); }} className="personal-wa-source-button wa-source-facebook data-[state=inactive]:opacity-45 data-[state=inactive]:grayscale flex h-14 min-h-14 w-full min-w-0 flex-row items-center justify-between gap-2 border-0 px-2 py-1 text-sm font-bold">
            <span className="flex min-w-0 flex-1 items-center gap-1"><PageIdentity page={activePage} count={pages.length} />{pages.length > 1 && <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${menu === 'facebook' ? 'rotate-180' : ''}`} />}</span><BrandLogo platform="facebook" className="h-6 w-6 shrink-0" />
          </TabsTrigger>
        </TabsList>
        {menu && <><button type="button" aria-label="סגירת הרשימה" className="fixed inset-0 z-40 cursor-default" onClick={() => setMenu(null)} /><div className="relative z-50"><div className={`absolute top-1 w-1/2 rounded-xl border border-border bg-background p-2 shadow-lg ${menu === 'whatsapp' ? 'right-0' : 'left-0'}`}>
          {menu === 'whatsapp' ? <PersonalWaAccountSelector accounts={accounts} selectedIds={resolvedAccountId ? [resolvedAccountId] : []} activeId={resolvedAccountId} onActive={id => { setAccountId(id); setMenu(null); }} onChange={ids => { if (ids[0]) setAccountId(ids[0]); }} adding={false} />
            : <div role="menu" aria-label="דפי פייסבוק" className="space-y-1">{pages.map(page => <button key={page.page_id} type="button" role="menuitemradio" aria-checked={page.page_id === activePage?.page_id} className={`flex w-full items-center gap-2 rounded-lg p-2 text-right ${page.page_id === activePage?.page_id ? 'bg-muted' : 'hover:bg-muted/60'}`} onClick={() => { setPageId(page.page_id); setMenu(null); }}><PageIdentity page={page} count={1} /></button>)}</div>}
        </div></div></>}
      </div>
      <TabsContent value="whatsapp" className="space-y-5 pt-4">
        {/* Three ways in: find new groups, monitor and step in, or publish to groups; all of them end in a group campaign. */}
        <GroupViewTiles value={waView} onChange={setWaView} />
        {waView === 'discover' && workspace && <div className="space-y-3">
          <WaGroupDiscovery workspace={workspace} onJoined={() => setJoinedNow(count => count + 1)} />
          {joinedNow > 0 && <div className="space-y-2">
            <Input value={listName} onChange={event => setListName(event.target.value)} maxLength={60} placeholder="שמירה כרשימה בשם (לא חובה), למשל השכרה תל אביב" aria-label="שם הרשימה" className="h-11" />
            <Button type="button" variant="success" className="h-12 w-full gap-2 text-base" onClick={() => void openGroupCampaign(true)}><Send className="h-5 w-5" />המשך לפרסום בקבוצות שהצטרפתי</Button>
          </div>}
        </div>}
        {waView === 'publish' && <div role="group" aria-label="לאילו קבוצות לפרסם?" className="space-y-2">
          <PublishChoice icon={Users} label="כל הקבוצות שלי" onClick={() => void openGroupCampaign()} />
          {groupLists.lists.map(list => <PublishChoice key={list.id} icon={ListChecks} label={list.name} count={list.group_ids.length} onClick={() => void openGroupCampaign(false, list.id)} />)}
        </div>}
        {waView === 'monitor' && <WaGroupKeywordMonitor key={workspace} paused={paused} accountId={resolvedAccountId} onAccountChange={setAccountId} showDiscovery={false} />}
      </TabsContent>
      <TabsContent value="facebook" className="space-y-5 pt-4">
        <GroupViewTiles value={fbView} onChange={view => view === 'publish' ? navigate('/campaigns?tab=create&channel=facebook') : setFbView(view)} />
        {fbView === 'discover' && <FacebookTargetsCard />}
        {fbView === 'monitor' && <FbKeywordMonitor key={workspace} paused={paused} pageId={activePage?.page_id ?? null} />}
      </TabsContent>
    </Tabs>
  </section>;
}

type GroupView = 'discover' | 'monitor' | 'publish';

/** The same three tiles in the WhatsApp and Facebook tabs, so both work the same way. */
function GroupViewTiles({ value, onChange }: { value: GroupView; onChange: (view: GroupView) => void }) {
  return <div role="group" aria-label="מה עושים בקבוצות?" className="grid grid-cols-3 gap-2">
    {WA_GROUP_VIEWS.map(item => <button key={item.key} type="button" aria-pressed={value === item.key} onClick={() => onChange(item.key)}
      className="flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-xl border-2 px-1 py-2 text-center text-sm font-semibold transition-colors"
      style={{ borderColor: value === item.key ? item.color : 'hsl(var(--border))', background: value === item.key ? `${item.color}14` : 'transparent' }}>
      <item.icon className="h-7 w-7" style={{ color: item.color }} strokeWidth={1.8} aria-hidden /><span className="leading-tight">{item.label}</span>
    </button>)}
  </div>;
}

function PublishChoice({ icon: Icon, label, count, onClick }: { icon: typeof Users; label: string; count?: number; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-border px-3 py-2 text-right text-base font-semibold hover:bg-accent">
    <Icon className="h-5 w-5 shrink-0" style={{ color: '#dc2626' }} aria-hidden /><span className="min-w-0 flex-1 truncate">{label}</span>
    {count !== undefined && <span className="shrink-0 text-sm font-normal text-muted-foreground">{count.toLocaleString('he-IL')} קבוצות</span>}
  </button>;
}

function PageIdentity({ page, count }: { page: { page_id?: string | null; page_name: string | null; page_avatar_url?: string | null } | null; count: number }) {
  // The saved photo link expires; the page's public picture on Facebook is the fallback, then its initials.
  const sources = [page?.page_avatar_url, page?.page_id && /^\d+$/.test(page.page_id) ? `https://graph.facebook.com/${page.page_id}/picture?type=large` : null].filter((v): v is string => !!v);
  const [failed, setFailed] = useState(0);
  const src = sources[failed];
  const name = page?.page_name?.trim() || 'דף פייסבוק';
  return <span className="flex w-full min-w-0 items-center justify-start gap-2 text-right">
    {src ? <img key={src} src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(n => n + 1)} className="h-9 w-9 shrink-0 rounded-full object-cover" /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground" aria-hidden>{name.slice(0, 2)}</span>}
    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{page ? name : 'פייסבוק'}</span><span className="block truncate text-xs font-normal text-muted-foreground">{!page ? 'לא חובר דף' : count > 1 ? `${count} דפים מחוברים` : 'קבוצות פייסבוק'}</span></span>
  </span>;
}
