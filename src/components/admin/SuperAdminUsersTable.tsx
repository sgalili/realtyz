import { SuperAdminRecordingSeedCard } from './SuperAdminRecordingSeedCard';
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useUserRole, type AppRole } from '@/hooks/useUserRole';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { SuperAdminCreateUserCard } from './SuperAdminCreateUserCard';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { SelectBox } from '@/components/ui/multi-select-controls';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Trash2, Pencil, BadgeCheck, SlidersHorizontal, ChevronLeft, ChevronRight, MoreVertical, Activity, IdCard, Ban, CircleCheck } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useNavigate } from '@/lib/router-compat';
import { openUserCrm } from '@/lib/openUserCrm';
import { UserActivityDialog } from './users/UserActivityDialog';
import { RecentSignupsSummary } from './users/RecentSignupsSummary';
import { useRef, type TouchEvent as ReactTouchEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { toast } from 'sonner';
import { BrokerInvitationDialog } from './BrokerInvitationDialog';
import { BrokerEmailConsentButton, useBrokerEmailStates } from './BrokerEmailInvitations';
import { BROKER_STAGE_LABELS, type BrokerOnboardingStatus } from '@/lib/brokerOnboarding';
import { UserCreditBalanceEditor } from './UserCreditBalanceEditor';
import { emptyAdminUserFilters, matchesAdminUser, type AdminUserFilters } from '@/lib/adminUserFilters';
import { BrokerRegistryNameButton } from './BrokerRegistryNameButton';
import { BrokerOutreachPanel } from './BrokerOutreachPanel';
import { RitaLatestCallBadge, RitaProfileCall } from '@/components/dealroom/RitaCallSummary';
import { useRitaProfileCalls } from '@/hooks/useRitaCalls';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useAdminAccountDirectory } from '@/hooks/useAdminAccountDirectory';
import { AccountReinvitationActions } from './AccountReinvitationActions';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'סופר אדמין', admin: 'מנהל', moderator: 'מנחה', managing_broker: 'מתווך מנהל', agent: 'מתווך',
  lead_agent: 'מתווך', junior_agent: 'מתווך', assistant: 'עוזר', affiliate: 'שותף', developer: 'יזם',
  property_owner: 'בעל נכס', property_seeker: 'מחפש נכס', user: 'משתמש',
};
const ROLE_ORDER = Object.keys(ROLE_LABELS) as AppRole[];
const primaryRole = (roles: string[]) => ROLE_ORDER.find(r => roles.includes(r));
/** The user types the site really uses; choosing one replaces the others of this list (other roles stay as they are). */
const USER_TYPES: AppRole[] = ['agent', 'developer', 'property_owner', 'property_seeker', 'affiliate', 'super_admin'];
const typeOf = (roles: string[]) => USER_TYPES.find(r => roles.includes(r)) ?? (roles.some(r => ['managing_broker', 'lead_agent', 'junior_agent'].includes(r)) ? 'agent' : undefined);
/** Width of the swipe strip of row actions (kept in sync with the row translate). */
const STRIP = 216;

type EditDraft = { id: string; full_name: string; email: string; phone: string; city: string; gender: string; broker_license_number: string; identityLocked: boolean; manualApproved: boolean; roles: AppRole[]; originalRoles: AppRole[] };

export function SuperAdminUsersTable() {
  const { isSuperAdmin } = useUserRole();
  const { user } = useAuth();
  const brokersOnly = useBrokersOnly();
  const qc = useQueryClient();
  const profileCalls = useRitaProfileCalls();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  // Search and add-user controls live in the blue page header.
  useEffect(() => {
    const search = () => setSearchOpen(value => !value);
    const add = () => setCreateOpen(value => !value);
    window.addEventListener('admin-users:search', search);
    window.addEventListener('admin-users:add', add);
    return () => { window.removeEventListener('admin-users:search', search); window.removeEventListener('admin-users:add', add); };
  }, []);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<AdminUserFilters>(emptyAdminUserFilters);
  useEffect(() => setPage(0), [search, filters]);
  const [createOpen, setCreateOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const navigate = useNavigate();
  const [activityTarget, setActivityTarget] = useState<{ id: string; name: string; avatarUrl?: string | null } | null>(null);
  const [typeChange, setTypeChange] = useState<{ id: string; name: string; type: AppRole; current: AppRole[] } | null>(null);
  const clientCounts = useQuery({ queryKey: ['admin-user-client-counts'], enabled: isSuperAdmin, staleTime: 60000, queryFn: async () => {
    const { data, error } = await (supabase.rpc as any)('super_admin_user_client_counts');
    if (error) throw error;
    return Object.fromEntries(((data ?? []) as { user_id: string; listings_count: number; buyers_count: number }[]).map(r => [r.user_id, r]));
  } });
  // Row gestures, like the property cards: a long press starts multi-select, a left swipe reveals the row's actions.
  const [revealed, setRevealed] = useState<string | null>(null);
  const revealTimer = useRef<number | null>(null);
  const reveal = (id: string) => { if (revealTimer.current) window.clearTimeout(revealTimer.current); setRevealed(id); revealTimer.current = window.setTimeout(() => setRevealed(null), 10000); };
  const conceal = () => { if (revealTimer.current) window.clearTimeout(revealTimer.current); revealTimer.current = null; setRevealed(null); };
  const press = useRef<{ timer: number | null; x: number; y: number; fired: boolean }>({ timer: null, x: 0, y: 0, fired: false });
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const cancelPress = () => { if (press.current.timer) window.clearTimeout(press.current.timer); press.current.timer = null; };
  const onboarding = useQuery({ queryKey: ['broker-onboarding', 'admin-list', user?.id], enabled: isSuperAdmin, staleTime: 60000, refetchInterval: 120000, queryFn: async () => {
    const { data, error } = await supabase.rpc('admin_broker_onboarding_statuses').abortSignal(AbortSignal.timeout(15000));
    if (error) throw error;
    return data as Record<string, BrokerOnboardingStatus | null>;
  } });
  const emailStates = useBrokerEmailStates(isSuperAdmin);
  const balances = useQuery({ queryKey: ['admin-credit-balances'], enabled: isSuperAdmin, staleTime: 30000, refetchInterval: 60000, queryFn: async () => {
    const { data, error } = await supabase.rpc('super_admin_credit_balances');
    if (error) throw error;
    return Object.fromEntries((data ?? []).map(row => [row.user_id, { balance_ils: Number(row.balance_ils), balance_credits: Number(row.balance_credits) }]));
  }});
  const agencyPhone = useQuery({ queryKey: ['admin-agency-phone', draft?.id], enabled: isSuperAdmin && !!draft?.id, queryFn: async () => {
    const { data, error } = await supabase.rpc('get_agency_phone_admin', { _owner_id: draft!.id });
    if (error) throw error;
    return data ?? '';
  } });
  const { profiles, agencies, roles } = useAdminAccountDirectory();
  const registryEvidence = useQuery({ queryKey: ['admin-registry-evidence'], enabled: isSuperAdmin, queryFn: async () => {
    const { data, error } = await supabase.from('broker_license_verifications').select('user_id,license_number');
    if (error) throw error;
    return data ?? [];
  }});
  const approvals = useQuery({ queryKey: ['admin-broker-approvals'], enabled: isSuperAdmin, queryFn: async () => {
    const { data, error } = await supabase.from('admin_approved_broker_licenses').select('user_id,license_number');
    if (error) throw error;
    return data ?? [];
  }});
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['admin-profiles'] }),
    qc.invalidateQueries({ queryKey: ['admin-agency-identities'] }),
    qc.invalidateQueries({ queryKey: ['admin-all-roles'] }),
    qc.invalidateQueries({ queryKey: ['workspaces'] }),
    qc.invalidateQueries({ queryKey: ['admin-system-stats'] }),
  ]);
  const edit = useMutation({ mutationFn: async (action: { id: string; suspend?: boolean; role?: AppRole; enable?: boolean }) => {
    const response = action.role
      ? action.enable ? await supabase.from('user_roles').insert({ user_id: action.id, role: action.role }) : await supabase.from('user_roles').delete().eq('user_id', action.id).eq('role', action.role)
      : await supabase.from('profiles').update({ is_suspended: action.suspend }).eq('id', action.id);
    if (response.error) throw response.error;
  }, onSuccess: refresh, onError: () => toast.error('עדכון המשתמש נכשל') });
  const changeType = useMutation({ mutationFn: async (c: { id: string; type: AppRole; current: AppRole[] }) => {
    const remove = c.current.filter(r => USER_TYPES.includes(r) && r !== c.type);
    if (remove.length) { const r = await supabase.from('user_roles').delete().eq('user_id', c.id).in('role', remove); if (r.error) throw r.error; }
    if (!c.current.includes(c.type)) { const r = await supabase.from('user_roles').insert({ user_id: c.id, role: c.type }); if (r.error) throw r.error; }
  }, onSuccess: async () => { setTypeChange(null); await refresh(); toast.success('סוג המשתמש עודכן'); }, onError: () => toast.error('עדכון סוג המשתמש נכשל') });
  const saveDraft = useMutation({ mutationFn: async (d: EditDraft) => {
    const { error } = await supabase.from('profiles').update({
      ...(!d.identityLocked ? { full_name: d.full_name.trim() || null, city: d.city.trim() || null } : {}), email: d.email.trim() || null, phone: d.phone.trim() || null,
      gender: d.gender || null,
    } as any).eq('id', d.id);
    if (error) throw error;
    const add = d.roles.filter(r => !d.originalRoles.includes(r));
    const remove = d.originalRoles.filter(r => !d.roles.includes(r));
    if (add.length) { const r = await supabase.from('user_roles').insert(add.map(role => ({ user_id: d.id, role }))); if (r.error) throw r.error; }
    if (remove.length) { const r = await supabase.from('user_roles').delete().eq('user_id', d.id).in('role', remove); if (r.error) throw r.error; }
  }, onSuccess: async () => { setDraft(null); await refresh(); toast.success('פרטי המשתמש נשמרו'); }, onError: () => toast.error('שמירת המשתמש נכשלה') });
  const deletion = useMutation({ mutationFn: async (ids: string[]) => {
    const results: { user_id: string; status: string }[] = [];
    for (let offset = 0; offset < ids.length; offset += 50) {
      const { data, error } = await supabase.functions.invoke('super-admin-delete-users', { body: { user_ids: ids.slice(offset, offset + 50) } });
      if (error || !Array.isArray(data?.results)) throw error ?? new Error('delete_failed');
      results.push(...data.results);
    }
    return results;
  }, onSuccess: async results => {
    const removed = results.filter(r => r.status === 'deleted').map(r => r.user_id);
    setSelected(current => current.filter(id => !removed.includes(id)));
    setPendingIds([]);
    await refresh();
    if (removed.length) toast.success(`${removed.length} חשבונות נמחקו לצמיתות`);
    if (results.some(r => r.status !== 'deleted')) toast.error('חלק מהחשבונות לא נמחקו. רעננו ונסו שוב.');
  }, onError: async () => { await refresh(); toast.error('המחיקה לא הושלמה. רעננו ובדקו את הרשימה.'); } });
  if (!isSuperAdmin) return null;
  const rolesOf = (id: string) => (roles.data ?? []).filter(r => r.user_id === id).map(r => r.role as AppRole);
  const rows = (profiles.data ?? []).filter(p => matchesAdminUser({ ...p, office_name: agencies.data?.[p.id]?.agency_name ?? null }, rolesOf(p.id), search, filters));
  const filtersActive = !!search.trim() || Object.values(filters).some(value => value !== 'all');
  const clearFilters = () => { setSearch(''); setFilters(emptyAdminUserFilters); };
  const protectedId = (id: string) => !roles.data || id === user?.id || roles.data.some(r => r.user_id === id && r.role === 'super_admin');
  const eligible = rows.filter(p => !protectedId(p.id)).map(p => p.id);
  const toggle = (id: string) => setSelected(current => current.includes(id) ? current.filter(v => v !== id) : [...current, id]);
  const openEdit = (p: any) => { const r = rolesOf(p.id); setDraft({ id: p.id, full_name: p.full_name ?? '', email: p.email ?? '', phone: p.phone ?? '', city: p.city ?? '', gender: p.gender ?? '', broker_license_number: p.broker_license_number ?? '', identityLocked: !!p.locked_broker_name || registryEvidence.isLoading || registryEvidence.isError || (registryEvidence.data ?? []).some(v => v.user_id === p.id && v.license_number === p.broker_license_number), manualApproved: (approvals.data ?? []).some(a => a.user_id === p.id && a.license_number === p.broker_license_number), roles: r, originalRoles: r }); };
  return <section dir="rtl" className="admin-users-page space-y-3">
    <Collapsible open={createOpen} onOpenChange={setCreateOpen}>
      <div className="flex items-center justify-between gap-2" role="toolbar" aria-label="פעולות ניהול משתמשים">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {selecting && <>
            <span className="text-sm font-semibold">נבחרו {selected.length}</span>
            <Button variant="outline" size="sm" onClick={() => setSelected(eligible)}>בחירת הכל ({eligible.length})</Button>
            <Button variant="destructive" size="icon" aria-label={`מחיקת ${selected.length} משתמשים`} title="מחיקת המשתמשים שנבחרו" disabled={!selected.length || deletion.isPending} onClick={() => setPendingIds([...selected])}><Trash2 className="h-4 w-4" /></Button>
            <Button variant="ghost" size="sm" onClick={() => { setSelecting(false); setSelected([]); }}>ביטול בחירה</Button>
          </>}
        </div>
      </div>
      <CollapsibleContent id="admin-create-user-pane">
        <div className="pt-3"><SuperAdminCreateUserCard /></div>
        <div className="pt-3"><SuperAdminRecordingSeedCard /></div>
      </CollapsibleContent>
    </Collapsible>
    <div id="admin-users-search" ref={node => { if (node) node.toggleAttribute('inert', !searchOpen); }} aria-hidden={!searchOpen} className={`grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none ${searchOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
      <div className="min-h-0 overflow-hidden">
        {filtersActive && <div className="mb-2 flex justify-end"><Button variant="ghost" size="sm" onClick={clearFilters}>נקה סינון</Button></div>}
        <div className="flex items-center rounded-md border border-input bg-background">
          <Input className="min-w-0 flex-1 border-0 bg-transparent shadow-none" aria-label="חיפוש משתמשים" value={search} onChange={e => setSearch(e.target.value)} />
          <Button variant="ghost" size="icon" className="shrink-0" aria-label="סינון משתמשים" title="סינון משתמשים" onClick={() => setFilterOpen(true)}><SlidersHorizontal className="h-4 w-4" /></Button>
        </div>
      </div>
    </div>
    {!profiles.isLoading && !!profiles.data?.length && <RecentSignupsSummary accounts={profiles.data as any} roleLabel={id => { const t = typeOf(rolesOf(id)); return t ? ROLE_LABELS[t] : ''; }} officeOf={id => agencies.data?.[id]?.agency_name ?? null} countsOf={id => clientCounts.data?.[id]} balanceOf={id => balances.data?.[id]?.balance_credits} onOpenCrm={a => void openUserCrm(navigate, a.id, a.phone)} />}
    {balances.isError && <p role="alert" className="text-destructive">לא ניתן לטעון יתרות קרדיטים</p>}
    {agencies.isError && <p role="alert" className="text-destructive">לא ניתן לטעון שמות משרדים. החיפוש לפי שם משתמש עדיין זמין.</p>}
    {profiles.isLoading ? <p role="status">טוען משתמשים…</p> : profiles.isError || roles.isError ? <p role="alert">טעינת המשתמשים נכשלה</p> : <Table scrollMode="page" style={{ marginRight: -STRIP }}>
      <TableHeader><TableRow>
        <TableHead aria-hidden="true" data-locked-column data-sortable={false} className="p-0" style={{ width: STRIP, minWidth: STRIP, maxWidth: STRIP }} />
        {selecting && <TableHead data-locked-column data-sortable={false}>בחירה</TableHead>}<TableHead data-locked-column data-sortable={false} aria-label="תפריט" className="w-10" /><TableHead>הרשמה</TableHead><TableHead>שם מלא</TableHead><TableHead>משרד / חברה</TableHead><TableHead title="נכסים / קונים">לקוחות</TableHead><TableHead>אימייל</TableHead><TableHead>טלפון</TableHead><TableHead>סוג משתמש</TableHead><TableHead>יתרת קרדיטים</TableHead><TableHead>פעיל</TableHead></TableRow></TableHeader>
      <TableBody>{rows.slice(page * 30, (page + 1) * 30).map(p => {
        const userRoles = rolesOf(p.id);
        const type = typeOf(userRoles);
        const agency = agencies.data?.[p.id];
        const name = p.full_name || p.email || p.phone || 'משתמש';
        const counts = clientCounts.data?.[p.id];
        const isBroker = userRoles.some(role => ['agent', 'lead_agent', 'managing_broker', 'junior_agent'].includes(role));
        const open = revealed === p.id;
        const actions = [
          { key: 'activity', label: 'מעקב פעילות', icon: Activity, run: () => setActivityTarget({ id: p.id, name, avatarUrl: p.avatar_url }) },
          { key: 'crm', label: 'כרטיס CRM', icon: IdCard, run: () => void openUserCrm(navigate, p.id, p.phone) },
          { key: 'edit', label: 'עריכת משתמש', icon: Pencil, run: () => openEdit(p) },
          { key: 'suspend', label: p.is_suspended ? 'הפעלת החשבון' : 'השהיית החשבון', icon: p.is_suspended ? CircleCheck : Ban, run: () => edit.mutate({ id: p.id, suspend: !p.is_suspended }) },
        ];
        return <TableRow key={p.id} data-selected={selected.includes(p.id) || undefined}
          className={`select-none [&>td]:transition-transform [&>td]:duration-500 [&>td]:ease-[cubic-bezier(0.34,1.45,0.64,1)] ${selected.includes(p.id) ? 'bg-primary/10' : ''} ${open ? '[&>td]:-translate-x-[216px]' : ''}`}
          onTouchStart={(e: ReactTouchEvent) => { const t = e.touches[0]; swipe.current = t ? { x: t.clientX, y: t.clientY } : null; }}
          onTouchEnd={(e: ReactTouchEvent) => { const t = e.changedTouches[0]; const s0 = swipe.current; swipe.current = null; if (!t || !s0 || Math.abs(t.clientY - s0.y) >= 30) return; if (s0.x - t.clientX > 40) reveal(p.id); else if (t.clientX - s0.x > 40 && open) conceal(); }}
          onPointerDown={(e: ReactPointerEvent) => { if (e.button !== 0) return; cancelPress(); press.current = { timer: null, x: e.clientX, y: e.clientY, fired: false }; if (!protectedId(p.id)) press.current.timer = window.setTimeout(() => { press.current.fired = true; press.current.timer = null; setSelecting(true); setSelected(current => current.includes(p.id) ? current : [...current, p.id]); try { navigator.vibrate?.(15); } catch { /* optional */ } }, 480); }}
          onPointerMove={(e: ReactPointerEvent) => { if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8) cancelPress(); }}
          onPointerUp={(e: ReactPointerEvent) => { cancelPress(); if (e.pointerType !== 'mouse' || Math.abs(e.clientY - press.current.y) >= 30) return; if (press.current.x - e.clientX > 40) reveal(p.id); else if (e.clientX - press.current.x > 40 && open) conceal(); }}
          onPointerCancel={cancelPress}
          onContextMenu={e => e.preventDefault()}
          onClickCapture={e => { if (press.current.fired) { press.current.fired = false; e.stopPropagation(); e.preventDefault(); return; } if (selecting && !protectedId(p.id) && !(e.target as HTMLElement).closest('button,a,input,[role="switch"],[role="combobox"]')) toggle(p.id); }}>
          <TableCell className="relative p-0 align-middle" style={{ width: STRIP, minWidth: STRIP, maxWidth: STRIP }} onClick={e => e.stopPropagation()}>
            <div className="flex h-full items-center justify-start gap-0.5 overflow-x-auto px-1">
              {actions.map(a => <Button key={a.key} type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`${a.label}: ${name}`} title={a.label} onClick={() => { conceal(); a.run(); }}><a.icon className="h-4 w-4" /></Button>)}
              {isBroker && <BrokerInvitationDialog broker={p} />}
              <AccountReinvitationActions key={p.id} account={p} compact />
              {onboarding.data?.[p.id] && <BrokerEmailConsentButton broker={p} state={emailStates.data?.[p.id]} />}
              <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0 text-destructive" aria-label={`מחיקת ${name}`} title="מחיקה" disabled={protectedId(p.id)} onClick={() => { conceal(); setPendingIds([p.id]); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </TableCell>
          {selecting && <TableCell>{!protectedId(p.id) && <SelectBox label={`בחירת ${name}`} checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />}</TableCell>}
          <TableCell className="w-10 px-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`פעולות עבור ${name}`} title="פעולות"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-48 text-right">
                {actions.map(a => <DropdownMenuItem key={a.key} className="gap-2" onSelect={() => a.run()}><a.icon className="h-4 w-4" />{a.label}</DropdownMenuItem>)}
                <DropdownMenuItem className="gap-2" onSelect={() => reveal(p.id)}><MoreVertical className="h-4 w-4" />הזמנות ושליחה מחדש</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" disabled={protectedId(p.id)} onSelect={() => setPendingIds([p.id])}><Trash2 className="h-4 w-4" />מחיקת משתמש</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </TableCell>
          <TableCell className="whitespace-nowrap text-right text-xs"><div>{new Date(p.created_at).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit' })}</div><div className="text-right text-muted-foreground" dir="ltr">{new Date(p.created_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</div></TableCell>
          <TableCell className="min-w-32 max-w-44 whitespace-normal break-words">
            <button type="button" className="flex items-start gap-2 text-right font-semibold text-primary hover:underline" onClick={() => void openUserCrm(navigate, p.id, p.phone)}>
              {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" loading="lazy" /> : <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{(p.full_name || p.email || '?').trim().charAt(0)}</span>}
              <span className="min-w-0 break-words">{p.full_name || '—'}</span>
            </button>
            <div><RitaLatestCallBadge summary={profileCalls.data?.[p.id] ?? null} /></div>{onboarding.data?.[p.id] && <p className="whitespace-normal text-xs text-primary">{BROKER_STAGE_LABELS[onboarding.data[p.id]?.stage ?? '']}{onboarding.data[p.id]?.pending_properties ? ` · ${onboarding.data[p.id]?.pending_properties} נכסים` : ''}</p>}
          </TableCell>
          <TableCell className="min-w-24 max-w-36 whitespace-normal break-words">{agencies.isLoading ? 'טוען…' : agency?.agency_name || agency?.agency_logo_url ? <span className="flex items-start gap-2 text-xs">{agency.agency_logo_url && <img src={agency.agency_logo_url} alt={agency.agency_name ? `לוגו ${agency.agency_name}` : 'לוגו המשרד'} loading="lazy" className="h-7 w-10 shrink-0 rounded-sm bg-background object-contain" />}{agency.agency_name && <span className="min-w-0 break-words">{agency.agency_name}</span>}</span> : '—'}</TableCell>
          <TableCell className="whitespace-nowrap text-xs" dir="ltr" title={counts ? `${counts.listings_count} נכסים, ${counts.buyers_count} קונים` : undefined}>{clientCounts.isError ? '—' : counts ? `${counts.listings_count}/${counts.buyers_count}` : '…'}</TableCell>
          <TableCell dir="ltr" className="text-xs">{p.email || '—'}</TableCell>
          <TableCell dir="ltr" className="text-xs whitespace-nowrap">{p.phone || '—'}</TableCell>
          <TableCell>
            <Select value={type ?? ''} onValueChange={v => { if (v !== type) setTypeChange({ id: p.id, name, type: v as AppRole, current: userRoles }); }} disabled={changeType.isPending || p.id === user?.id}>
              <SelectTrigger dir="rtl" className="h-8 w-32 text-xs" aria-label={`סוג משתמש עבור ${name}`}><SelectValue placeholder="בחירת סוג" /></SelectTrigger>
              <SelectContent dir="rtl">{USER_TYPES.map(r => <SelectItem key={r} value={r} className="text-right">{ROLE_LABELS[r]}</SelectItem>)}</SelectContent>
            </Select>
          </TableCell>
          <TableCell><UserCreditBalanceEditor key={p.id} userId={p.id} name={name} balance={balances.isError ? undefined : balances.data?.[p.id]} /></TableCell>
          <TableCell><Switch aria-label={`גישה עבור ${p.full_name}`} checked={!p.is_suspended} disabled={edit.isPending} onCheckedChange={v => edit.mutate({ id: p.id, suspend: !v })} /></TableCell>
        </TableRow>;
      })}{!rows.length && <TableRow><TableCell colSpan={selecting ? 12 : 11} className="text-center">לא נמצאו משתמשים</TableCell></TableRow>}</TableBody>
    </Table>}
    {rows.length > 30 && <div className="flex items-center justify-between py-2"><Button variant="ghost" size="icon" aria-label="עמוד משתמשים קודם" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronRight className="h-4 w-4" /></Button><span className="text-sm">{page * 30 + 1}–{Math.min((page + 1) * 30, rows.length)} / {rows.length}</span><Button variant="ghost" size="icon" aria-label="עמוד משתמשים הבא" disabled={(page + 1) * 30 >= rows.length} onClick={() => setPage(page + 1)}><ChevronLeft className="h-4 w-4" /></Button></div>}
    <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
      <DialogContent dir="rtl" className="max-w-md text-right">
        <DialogHeader><DialogTitle>סינון משתמשים</DialogTitle></DialogHeader>
        {filtersActive && <div className="flex justify-end"><Button variant="ghost" size="sm" onClick={clearFilters}>נקה סינון</Button></div>}
        {([
          ['role', 'סוג משתמש', [['all', 'כל הסוגים'], ...Object.entries(ROLE_LABELS)]],
          ['status', 'גישה לחשבון', [['all', 'כל החשבונות'], ['active', 'פעילים'], ['suspended', 'מושהים']]],
          ['gender', 'מגדר', [['all', 'כל המגדרים'], ['male', 'גבר'], ['female', 'אישה']]],
        ] as [keyof AdminUserFilters, string, string[][]][]).map(([key, label, options]) => <div key={key} className="grid gap-2"><Label>{label}</Label><Select value={filters[key]} onValueChange={value => setFilters(current => ({ ...current, [key]: value }))}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent dir="rtl">{options.map(([value, text]) => <SelectItem key={value} value={value}>{text}</SelectItem>)}</SelectContent></Select></div>)}
        <DialogFooter><Button onClick={() => setFilterOpen(false)}>סגירה</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={!!draft} onOpenChange={open => { if (!open && !saveDraft.isPending) setDraft(null); }}>
      <DialogContent dir="rtl" className="max-h-[calc(100dvh-2rem)] min-w-0 w-[calc(100%-2rem)] max-w-lg overflow-x-hidden overflow-y-auto text-right">
        <DialogHeader className="text-right"><DialogTitle>עריכת משתמש</DialogTitle></DialogHeader>
        {draft && <div className="grid gap-3">
          {([['full_name', 'שם מלא', 'rtl'], ['email', 'אימייל', 'ltr'], ['phone', 'טלפון', 'ltr'], ['city', 'עיר', 'rtl']] as const).map(([k, label, dir]) => (
            <div key={k} className="grid gap-1"><Label htmlFor={`edit-${k}`}>{label}</Label>
              {draft.identityLocked && (k === 'full_name' || k === 'city') ? <span dir={dir} className="text-base font-semibold">{draft[k] || '—'}</span> : <Input id={`edit-${k}`} dir={dir} value={draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />}</div>
          ))}
          <div className="grid gap-1"><Label htmlFor="edit-agency-phone">טלפון המשרד</Label><Input id="edit-agency-phone" dir="ltr" readOnly value={agencyPhone.isLoading ? 'טוען…' : agencyPhone.isError ? 'הטעינה נכשלה' : agencyPhone.data || '—'} /></div>
          {draft.broker_license_number && <div className="grid gap-1"><Label htmlFor="edit-broker-license">מספר רישיון תיווך</Label><div className="flex flex-wrap items-center gap-2"><Input id="edit-broker-license" className="min-w-0 flex-1" dir="ltr" readOnly value={draft.broker_license_number} />{draft.manualApproved&&!draft.identityLocked ? <BrokerRegistryNameButton compact presentation="approved" userId={draft.id} license={draft.broker_license_number} onUpdated={profile=>{setDraft(current=>current?.id===profile.id?{...current,full_name:profile.full_name,city:profile.city??'',identityLocked:true}:current);void qc.invalidateQueries({queryKey:['admin-registry-evidence']});}} /> : <span role="status" className="flex items-center gap-1 text-sm text-success">{draft.identityLocked && <BadgeCheck className="h-4 w-4" aria-hidden />}{draft.identityLocked ? 'מאומת' : 'ממתין לאימות'}</span>}</div><span className="text-sm text-muted-foreground">{draft.roles.some(role => ['agent', 'lead_agent', 'managing_broker'].includes(role)) ? 'הרשאות מתווך פעילות' : 'ללא הרשאות מתווך פעילות'}</span></div>}
          <div className="grid gap-1"><Label>מגדר</Label>
            <Select value={draft.gender || undefined} onValueChange={v => setDraft({ ...draft, gender: v })}>
              <SelectTrigger dir="rtl"><SelectValue placeholder="בחר מגדר" /></SelectTrigger>
              <SelectContent dir="rtl"><SelectItem value="male">גבר</SelectItem><SelectItem value="female">אישה</SelectItem></SelectContent>
            </Select></div>
          <div className="grid gap-1"><Label>סוג משתמש</Label>
            <div className="flex flex-wrap gap-1">{USER_TYPES.map(r => {
              const on = draft.roles.includes(r);
              return <Button key={r} type="button" size="sm" variant={on ? 'default' : 'outline'} className="h-7 px-2 text-xs" onClick={() => setDraft({ ...draft, roles: on ? draft.roles.filter(x => x !== r) : [...draft.roles, r] })}>{ROLE_LABELS[r]}</Button>;
            })}</div></div>
          <BrokerOutreachPanel key={draft.id} brokerId={draft.id}/>
          <RitaProfileCall key={`call:${draft.id}`} userId={draft.id} />
        </div>}
        <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
          <Button variant="outline" disabled={saveDraft.isPending} onClick={() => setDraft(null)}>ביטול</Button>
          <Button disabled={saveDraft.isPending} onClick={() => draft && saveDraft.mutate(draft)}>{saveDraft.isPending ? 'שומר…' : 'שמירה'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <UserActivityDialog target={activityTarget} onClose={() => setActivityTarget(null)} />
    <AlertDialog open={!!typeChange} onOpenChange={open => { if (!open && !changeType.isPending) setTypeChange(null); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader className="text-right"><AlertDialogTitle>לשנות את סוג המשתמש של משתמש אחד?</AlertDialogTitle><AlertDialogDescription>{typeChange ? `${typeChange.name} יוגדר כ${ROLE_LABELS[typeChange.type]}.` : ''}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={changeType.isPending}>ביטול</AlertDialogCancel><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={changeType.isPending} onClick={() => typeChange && changeType.mutate(typeChange)}>{changeType.isPending ? 'מעדכן…' : 'אישור'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={!!pendingIds.length} onOpenChange={open => { if (!open && !deletion.isPending) setPendingIds([]); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader className="text-right"><AlertDialogTitle>למחוק {pendingIds.length} משתמשים לצמיתות?</AlertDialogTitle><AlertDialogDescription>החשבונות, הנתונים הפעילים והקבצים שלהם יימחקו ללא אפשרות שחזור.</AlertDialogDescription></AlertDialogHeader>
        <ul className="max-h-40 overflow-y-auto text-sm">{pendingIds.map(id => <li key={id}>{profiles.data?.find(p => p.id === id)?.full_name || profiles.data?.find(p => p.id === id)?.email}</li>)}</ul>
        <AlertDialogFooter><AlertDialogCancel disabled={deletion.isPending}>ביטול</AlertDialogCancel><Button variant="destructive" disabled={deletion.isPending} onClick={() => deletion.mutate([...pendingIds])}>{deletion.isPending ? 'מוחק…' : 'מחיקה לצמיתות'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
