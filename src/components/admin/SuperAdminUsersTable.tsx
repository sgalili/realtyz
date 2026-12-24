import { readAllPages } from '@/lib/readAllPages';
import { SuperAdminRecordingSeedCard } from './SuperAdminRecordingSeedCard';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useUserRole, type AppRole } from '@/hooks/useUserRole';
import { useAuth } from '@/hooks/useAuth';
import { BulkReminderPanel } from './users/BulkReminderPanel';
import { Button } from '@/components/ui/button';
import { SuperAdminCreateUserCard } from './SuperAdminCreateUserCard';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Trash2, BadgeCheck, History, X, Send, Archive, ArchiveRestore, ChevronDown, Copy, Download, Bot, ScanSearch } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AdminSelectionContext, SelectionBar, type AdminSelection } from './users/adminSelection';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { isDemoAccount } from '@/lib/demoAccounts';
import { useNavigate } from '@/lib/router-compat';
import { openUserCrm } from '@/lib/openUserCrm';
import { UserActivityDialog } from './users/UserActivityDialog';
import { UsersLoading, UsersCommandCenter, type LicenseState } from './users/UsersCommandCenter';
import { LicenseReviewPanel, type LicenseRequest } from './users/LicenseReviewPanel';
import { BulkRitaModePanel } from './users/BulkRitaModePanel';
import { GlobalSearchResults } from './users/GlobalSearchResults';
import { useSessionState } from '@/hooks/useSessionState';

import { signupSourceLabel } from '@/lib/signupSource';
import { toast } from 'sonner';
import { BROKER_STAGE_LABELS, type BrokerOnboardingStatus } from '@/lib/brokerOnboarding';
import { UserCreditBalanceEditor } from './UserCreditBalanceEditor';
import { emptyAdminUserFilters, matchesAdminUser, type AdminUserFilters } from '@/lib/adminUserFilters';
import { BrokerRegistryNameButton } from './BrokerRegistryNameButton';
import { BrokerOutreachPanel } from './BrokerOutreachPanel';
import { RitaLatestCallBadge, RitaProfileCall } from '@/components/dealroom/RitaCallSummary';
import { useRitaProfileCalls } from '@/hooks/useRitaCalls';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useAdminAccountDirectory } from '@/hooks/useAdminAccountDirectory';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'סופר אדמין', admin: 'מנהל', moderator: 'מנחה', managing_broker: 'מתווך מנהל', agent: 'מתווך',
  lead_agent: 'מתווך', junior_agent: 'מתווך', assistant: 'עוזר', affiliate: 'שותף', developer: 'יזם',
  property_owner: 'בעל נכס', property_seeker: 'מחפש נכס', user: 'משתמש',
};
/** Female forms of the user types, by the profile's gender. */
const ROLE_LABELS_F: Record<string, string> = { managing_broker: 'מתווכת מנהלת', agent: 'מתווכת', lead_agent: 'מתווכת', junior_agent: 'מתווכת', affiliate: 'שותפה', developer: 'יזמית', property_owner: 'בעלת נכס', property_seeker: 'מחפשת נכס', user: 'משתמשת', admin: 'מנהלת', moderator: 'מנחה' };
const ROLE_ORDER = Object.keys(ROLE_LABELS) as AppRole[];
const primaryRole = (roles: string[]) => ROLE_ORDER.find(r => roles.includes(r));
/** The user types the site really uses; choosing one replaces the others of this list (other roles stay as they are). */
const USER_TYPES: AppRole[] = ['agent', 'developer', 'property_owner', 'property_seeker', 'affiliate', 'super_admin'];
const typeOf = (roles: string[]) => USER_TYPES.find(r => roles.includes(r)) ?? (roles.some(r => ['managing_broker', 'lead_agent', 'junior_agent'].includes(r)) ? 'agent' : undefined);

type EditDraft = { id: string; full_name: string; email: string; phone: string; city: string; gender: string; broker_license_number: string; identityLocked: boolean; manualApproved: boolean; roles: AppRole[]; originalRoles: AppRole[] };

export function SuperAdminUsersTable() {
  const { isSuperAdmin } = useUserRole();
  const { user } = useAuth();
  const brokersOnly = useBrokersOnly();
  const qc = useQueryClient();
  const profileCalls = useRitaProfileCalls();
  const [search, setSearch] = useState('');
  // The search box is always shown, between the eye and the view switch above the tabs.
  const searchOpen = true;
  // The last 5 searches, offered in a drop down when the empty search box is focused.
  const [recentSearches, setRecentSearches] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('admin-users-recent-searches') || '[]'); } catch { return []; } });
  const [searchFocused, setSearchFocused] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const factsRef = useRef<((id: string) => { status: string; facts: string; line?: string; fixed?: string }) | null>(null);
  useEffect(() => {
    const q = search.trim(); if (q.length < 2) return;
    const t = window.setTimeout(() => setRecentSearches(list => {
      const next = [q, ...list.filter(x => x !== q && !q.startsWith(x))].slice(0, 5);
      try { localStorage.setItem('admin-users-recent-searches', JSON.stringify(next)); } catch { /* noop */ }
      return next;
    }), 1500);
    return () => clearTimeout(t);
  }, [search]);
  // Search and add-user controls live in the blue page header.
  useEffect(() => {
    const add = () => setCreateOpen(value => !value);
    window.addEventListener('admin-users:add', add);
    return () => window.removeEventListener('admin-users:add', add);
  }, []);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<AdminUserFilters>(emptyAdminUserFilters);
  const [createOpen, setCreateOpen] = useState(false);
  // Multi select and the chosen users survive leaving the page and a refresh.
  // Multi select lives only while staying on the same tab: switching tabs or leaving the page ends it.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const [archiveIds, setArchiveIds] = useState<{ ids: string[]; archive: boolean } | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const navigate = useNavigate();
  const [activityTarget, setActivityTarget] = useState<{ id: string; name: string; avatarUrl?: string | null } | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<{ id: string; name: string; suspend: boolean } | null>(null);
  const [typeChange, setTypeChange] = useState<{ id: string; name: string; type: AppRole; current: AppRole[] } | null>(null);
  const clientCounts = useQuery({ queryKey: ['admin-user-client-counts'], enabled: isSuperAdmin, staleTime: 60000, queryFn: async () => {
    // Paged: one row per account, and the server returns at most 1,000 rows per read.
    const data = await readAllPages<{ user_id: string; listings_count: number; buyers_count: number }>((from, to) => (supabase.rpc as any)('super_admin_user_client_counts').order('user_id').range(from, to), 1000);
    return Object.fromEntries(data.map(r => [r.user_id, r]));
  } });
  const importedListings = useQuery({ queryKey: ['admin-imported-listing-counts'], enabled: isSuperAdmin, staleTime: 60000, queryFn: async () => {
    const data = await readAllPages<{ user_id: string; imported_count: number }>((from, to) => (supabase.rpc as any)('super_admin_imported_listing_counts').order('user_id').range(from, to), 1000).catch(() => []);
    return Object.fromEntries(data.map(r => [r.user_id, Number(r.imported_count)]));
  } });
  const onboarding = useQuery({ queryKey: ['broker-onboarding', 'admin-list', user?.id], enabled: isSuperAdmin, staleTime: 60000, refetchInterval: 120000, queryFn: async () => {
    const { data, error } = await supabase.rpc('admin_broker_onboarding_statuses').abortSignal(AbortSignal.timeout(15000));
    if (error) throw error;
    return data as Record<string, BrokerOnboardingStatus | null>;
  } });
  const balances = useQuery({ queryKey: ['admin-credit-balances'], enabled: isSuperAdmin, staleTime: 30000, refetchInterval: 60000, queryFn: async () => {
    const data = await readAllPages<any>((from, to) => (supabase.rpc as any)('super_admin_credit_balances').order('user_id').range(from, to), 1000);
    return Object.fromEntries(data.map((row: any) => [row.user_id, { balance_ils: Number(row.balance_ils), balance_credits: Number(row.balance_credits) }]));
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
  // Each user's latest broker upgrade request, for the license shield on the user cards.
  const licenseRequests = useQuery({ queryKey: ['admin-license-requests'], enabled: isSuperAdmin, staleTime: 60_000, queryFn: async () => {
    const { data, error } = await (supabase as any).from('broker_upgrade_requests').select('id,user_id,license_number,registry_holder_name,certificate_path,status,created_at').order('created_at', { ascending: false });
    if (error) throw error;
    const latest = new Map<string, LicenseRequest>();
    for (const r of (data ?? []) as LicenseRequest[]) if (!latest.has(r.user_id)) latest.set(r.user_id, r);
    return latest;
  }});
  /** The account panel (the shield): user type, credits and the access switch, no longer a row in the open card. */
  const accountControls = (a: { id: string; full_name: string | null; email: string | null; phone: string | null; is_suspended?: boolean | null }) => {
    const userRoles = rolesOf(a.id);
    const type = typeOf(userRoles);
    const name = a.full_name || a.email || a.phone || 'משתמש';
    return <>
          <Select value={type ?? ''} onValueChange={v => { if (v !== type) setTypeChange({ id: a.id, name, type: v as AppRole, current: userRoles }); }} disabled={changeType.isPending || a.id === user?.id}>
            <SelectTrigger dir="rtl" className="h-8 w-32 text-xs" aria-label={`סוג משתמש עבור ${name}`}><SelectValue placeholder="בחירת סוג" /></SelectTrigger>
            <SelectContent dir="rtl">{USER_TYPES.map(r => <SelectItem key={r} value={r} className="text-right">{ROLE_LABELS[r]}</SelectItem>)}</SelectContent>
          </Select>
          <UserCreditBalanceEditor key={a.id} userId={a.id} name={name} balance={balances.isError ? undefined : balances.data?.[a.id]} />
          {/* Access switch at the left end of the row: active or paused, in words. */}
          <label className="ms-auto flex items-center gap-1.5 text-xs"><span className={a.is_suspended ? 'font-semibold text-destructive' : 'text-muted-foreground'}>{a.is_suspended ? 'מושהה' : 'פעיל'}</span><Switch aria-label={`${a.is_suspended ? 'החשבון מושהה' : 'החשבון פעיל'}, גישה עבור ${name}`} checked={!a.is_suspended} disabled={edit.isPending} onCheckedChange={v => setSuspendTarget({ id: a.id, name, suspend: !v })} /></label>
    </>;
  };
  const licenseStateOf = (id: string): LicenseState | null => {
    const p = (profiles.data ?? []).find(x => x.id === id) as any;
    const req = licenseRequests.data?.get(id) ?? null;
    const isBroker = rolesOf(id).some(role => ['agent', 'lead_agent', 'managing_broker', 'junior_agent'].includes(role));
    const license = p?.broker_license_number as string | null | undefined;
    if (!isBroker && !license && !req) return null;
    if (p?.locked_broker_name || (registryEvidence.data ?? []).some(v => v.user_id === id && (!license || v.license_number === license)) || (approvals.data ?? []).some(a => a.user_id === id && (!license || a.license_number === license))) return 'verified';
    if (req?.status === 'pending') return 'pending';
    if (req && req.status !== 'approved') return 'failed';
    return 'none';
  };
  const referrals = useQuery({ queryKey: ['admin-referrals-sources'], enabled: isSuperAdmin, staleTime: 300000, queryFn: async () => {
    const { data, error } = await supabase.from('referrals').select('referred_user_id,referrer_id');
    if (error) return [];
    return data ?? [];
  } });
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
    // One server step that replaces the type; the direct table writes stay as a fallback until it is deployed.
    const viaRpc = await (supabase.rpc as any)('super_admin_set_user_type', { _user_id: c.id, _type: c.type });
    if (!viaRpc.error) return;
    if (viaRpc.error.code !== 'PGRST202' && !/Could not find the function/i.test(viaRpc.error.message ?? '')) throw viaRpc.error;
    const remove = c.current.filter(r => USER_TYPES.includes(r) && r !== c.type);
    if (remove.length) { const r = await supabase.from('user_roles').delete().eq('user_id', c.id).in('role', remove); if (r.error) throw r.error; }
    if (!c.current.includes(c.type)) { const r = await supabase.from('user_roles').insert({ user_id: c.id, role: c.type }); if (r.error) throw r.error; }
  }, onSuccess: async () => { setTypeChange(null); await refresh(); toast.success('סוג המשתמש עודכן'); }, onError: (e: any) => toast.error(`עדכון סוג המשתמש נכשל${e?.message ? `: ${e.message}` : ''}`) });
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
    const results: { user_id: string; status: string; detail?: string }[] = [];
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
    // Say exactly which accounts stayed and why.
    const WHY: Record<string, string> = { skipped_self: 'החשבון שלך', skipped_super_admin: 'סופר אדמין', not_found: 'כבר לא קיים', storage_failed: 'קבצים לא נמחקו', purge_failed: 'נתונים מקושרים', delete_failed: 'חשבון הכניסה לא נמחק' };
    const left = results.filter(r => r.status !== 'deleted');
    if (left.length) {
      const nameOf = (id: string) => (profiles.data ?? []).find(p => p.id === id)?.full_name?.trim() || 'ללא שם';
      toast.error(`${left.length} חשבונות לא נמחקו`, { description: left.slice(0, 5).map(r => `${nameOf(r.user_id)}: ${WHY[r.status] ?? r.status}${r.detail ? ` (${r.detail})` : ''}`).join('\n'), duration: 15000 });
    }
  }, onError: async () => { await refresh(); toast.error('המחיקה לא הושלמה. רעננו ובדקו את הרשימה.'); } });
  const archiving = useMutation({ mutationFn: async ({ ids, archive }: { ids: string[]; archive: boolean }) => {
    const { data, error } = await (supabase.rpc as any)('super_admin_set_archived', { _user_ids: ids, _archived: archive });
    if (error) throw error;
    return { count: Number(data ?? 0), archive };
  }, onSuccess: async ({ count, archive }) => {
    setArchiveIds(null); setSelected([]); setSelecting(false);
    await refresh();
    toast.success(archive ? `${count} חשבונות הועברו לארכיון` : `${count} חשבונות הוחזרו מהארכיון`);
  }, onError: (e: Error) => toast.error(`הפעולה נכשלה${e?.message ? `: ${e.message}` : ''}`) });
  if (!isSuperAdmin) return null;
  const rolesOf = (id: string) => (roles.data ?? []).filter(r => r.user_id === id).map(r => r.role as AppRole);
  // Super Admin filters beyond the basic ones: where the account came from, when it joined, listings, phone, first sign in.
  const extraMatch = (p: any) => {
    const f = filters, days = (Date.now() - Date.parse(p.created_at)) / 86400000;
    if (f.origin !== 'all' && (f.origin === 'imported') !== !!p.created_by_super_admin) return false;
    if (f.joined !== 'all' && (f.joined === 'older' ? days <= 90 : days > Number(f.joined))) return false;
    const listed = (clientCounts.data?.[p.id]?.listings_count ?? 0) > 0;
    if (f.listings !== 'all' && (f.listings === 'with') !== listed) return false;
    if (f.phone !== 'all' && (f.phone === 'with') !== !!String(p.phone ?? '').replace(/\D/g, '')) return false;
    return true;
  };
  // Demo logins are not real users: out of every tab and count.
  const rows = (profiles.data ?? []).filter(p => !isDemoAccount(p) && matchesAdminUser({ ...p, office_name: agencies.data?.[p.id]?.agency_name ?? null }, rolesOf(p.id), search, filters) && extraMatch(p));
  const referrers = Object.fromEntries((referrals.data ?? []).map(r => [r.referred_user_id, r.referrer_id]));
  // Accounts the import (or a Super Admin) created; a resent invitation alone does not make a self signup "imported".
  const importedOf = (id: string) => !!((profiles.data ?? []).find(x => x.id === id) as any)?.created_by_super_admin;
  const sourceOf = (id: string) => {
    const r = rolesOf(id);
    if (importedOf(id)) {
      if (r.includes('developer')) return 'ייבוא יזמים, נכנס בהזמנה';
      if (onboarding.data?.[id]) return 'ייבוא מתווכים מיד 2, נכנס בהזמנה';
      return 'נוצר בסופר אדמין';
    }
    if (referrers[id]) { const who = (profiles.data ?? []).find(x => x.id === referrers[id])?.full_name?.trim(); return who ? `הפניה של ${who.split(/\s+/)[0]}` : 'הפניה מחבר'; }
    if (r.includes('affiliate')) return 'תוכנית שותפים';
    return signupSourceLabel(((profiles.data ?? []).find(x => x.id === id) as any)?.signup_source) ?? 'הרשמה עצמית';
  };
  const filtersActive = !!search.trim() || Object.values(filters).some(value => value !== 'all');
  const clearFilters = () => { setSearch(''); setFilters(emptyAdminUserFilters); };
  const protectedId = (id: string) => !roles.data || id === user?.id || roles.data.some(r => r.user_id === id && r.role === 'super_admin');
  const eligible = visibleIds;
  const removable = selected.filter(id => !protectedId(id));
  const archivedOf = (id: string) => !!((profiles.data ?? []).find(x => x.id === id) as any)?.archived_at;
  const allArchived = selected.length > 0 && selected.every(archivedOf);
  const allChosen = eligible.length > 0 && eligible.every(id => selected.includes(id));
  const profileOf = (id: string) => (profiles.data ?? []).find(x => x.id === id) as any;
  const copyPhones = async () => {
    const phones = selected.map(id => String(profileOf(id)?.phone ?? '').replace(/\D/g, '')).filter(Boolean).map(p => formatPhoneDisplay(p));
    if (!phones.length) { toast.error('לנבחרים אין מספרי טלפון'); return; }
    try { await navigator.clipboard.writeText(phones.join('\n')); toast.success(`הועתקו ${phones.length} מספרים`); } catch { toast.error('ההעתקה נכשלה'); }
  };
  const exportCsv = () => {
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['שם', 'טלפון', 'אימייל', 'משרד', 'עיר', 'מקור', 'נרשם'].map(cell).join(',')].concat(selected.map(id => { const p = profileOf(id); return [p?.full_name, p?.phone ? formatPhoneDisplay(p.phone) : '', p?.email, agencies.data?.[id]?.agency_name, p?.city, sourceOf(id), p?.created_at ? new Date(p.created_at).toLocaleDateString('he-IL') : ''].map(cell).join(','); }));
    const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `משתמשים ${new Date().toLocaleDateString('he-IL').replace(/\./g, ' ')}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`יוצאו ${selected.length} משתמשים`);
  };
  // Yad2 first: the scanner line asks again for each chosen broker. A new number replaces the old one and the invitation
  // is sent again by itself; the same number (or none) moves the card to the archive. Nothing is resent to the old number.
  const recheck = useMutation({
    mutationFn: async (ids: string[]) => { const { data, error } = await supabase.rpc('start_broker_wa_auto_recheck_for' as never, { _ids: ids } as never); if (error) throw error; return data as unknown as { ok: boolean; started?: number; archived?: number; busy?: number; skipped?: number; failed?: number }; },
    onSuccess: d => {
      if (!d.ok) { toast.error('קו הסריקה לא פעיל כרגע. יש לחבר אותו מחדש בפאנל קו הסריקה'); return; }
      const parts = [d.started ? `${d.started} בבדיקה ביד 2` : '', d.archived ? `${d.archived} בלי מודעה ביד 2 הועברו לארכיון` : '', d.busy ? `${d.busy} כבר בבדיקה או נבדקו השבוע` : '', d.skipped ? `${d.skipped} לא ממתינים` : '', d.failed ? `${d.failed} נכשלו` : ''].filter(Boolean);
      toast.success(parts.join(' · ') || 'אין מתווכים לבדיקה');
      void qc.invalidateQueries({ queryKey: ['broker-wa-recheck-status'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // One tap sets the gender of every chosen account: the learning save for imported brokers who never logged in, the profile otherwise.
  const bulkGender = useMutation({
    mutationFn: async ({ ids, g }: { ids: string[]; g: 'male' | 'female' }) => {
      let failed = 0;
      for (const id of ids) {
        const pending = importedOf(id) ? await (supabase.rpc as any)('save_pending_broker_gender', { _broker: id, _gender: g }) : { error: true };
        if (!pending.error) continue;
        const { error } = await supabase.from('profiles').update({ gender: g }).eq('id', id);
        if (error) failed += 1;
      }
      return { done: ids.length - failed, failed, g };
    },
    onSuccess: ({ done, failed, g }) => {
      if (done) toast.success(`${done === 1 ? 'משתמש אחד הוגדר' : `${done} משתמשים הוגדרו`} ${g === 'male' ? 'כזכר' : 'כנקבה'}`);
      if (failed) toast.error(failed === 1 ? 'משתמש אחד לא עודכן' : `${failed} משתמשים לא עודכנו`);
      for (const k of ['admin-profiles', 'broker-contact-queue', 'broker-gender-remaining']) void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: () => toast.error('עדכון המגדר נכשל'),
  });
  const toggle = (id: string) => setSelected(current => current.includes(id) ? current.filter(v => v !== id) : [...current, id]);
  const openEdit = (p: any) => { const r = rolesOf(p.id); setDraft({ id: p.id, full_name: p.full_name ?? '', email: p.email ?? '', phone: p.phone ?? '', city: p.city ?? '', gender: p.gender ?? '', broker_license_number: p.broker_license_number ?? '', identityLocked: !!p.locked_broker_name || registryEvidence.isLoading || registryEvidence.isError || (registryEvidence.data ?? []).some(v => v.user_id === p.id && v.license_number === p.broker_license_number), manualApproved: (approvals.data ?? []).some(a => a.user_id === p.id && a.license_number === p.broker_license_number), roles: r, originalRoles: r }); };
  const selection: AdminSelection = {
    selecting, isSelected: id => selected.includes(id), canSelect: () => true, toggle,
    start: id => { setSelecting(true); setSelected(cur => cur.includes(id) ? cur : [...cur, id]); },
    reportVisible: setVisibleIds,
  };
  return <AdminSelectionContext.Provider value={selection}><section dir="rtl" className="admin-users-page space-y-3">
    {selecting && !((inviteOpen || modeOpen) && selected.length > 0) && typeof document !== 'undefined' && <SelectionBar>
      <button type="button" className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm font-semibold tabular-nums hover:bg-muted disabled:opacity-60" disabled={!selected.length} aria-label={`ניקוי ${selected.length} הנבחרים`} title="ניקוי הבחירה" onClick={() => setSelected([])}>נבחרו {selected.length}{selected.length > 0 && <X className="h-3.5 w-3.5" />}</button>
      {!allChosen && <Button variant="outline" size="sm" onClick={() => setSelected(cur => [...new Set([...cur, ...eligible])])}>בחירת הכל ({eligible.length})</Button>}
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild><Button size="sm" className="gap-1 bg-success text-success-foreground hover:bg-success/90" disabled={!selected.length}>פעולות<ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="bottom" className="w-60 text-right">
          <DropdownMenuItem onSelect={() => { setModeOpen(false); setInviteOpen(true); }}><Send className="me-2 h-4 w-4 text-success" />שליחת תזכורת ({selected.length})</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => { setInviteOpen(false); setModeOpen(true); }}><Bot className="me-2 h-4 w-4 text-rita-semi" />שינוי מצב מענה אוטומטי ({selected.length})</DropdownMenuItem>
          <DropdownMenuItem disabled={recheck.isPending} onSelect={() => recheck.mutate(selected)}><ScanSearch className="me-2 h-4 w-4 text-success" />בדיקה ועדכון ביד 2 ({selected.length})</DropdownMenuItem>
          <div className="flex items-center gap-1 px-2 py-1 text-sm"><span className="flex-1">הגדרת מגדר ({selected.length})</span>{([['male', 'הגדרת כל הנבחרים כזכר', '\u2642\uFE0E', 'text-gender-male'], ['female', 'הגדרת כל הנבחרים כנקבה', '\u2640\uFE0E', 'text-gender-female']] as const).map(([g, label, icon, color]) => <DropdownMenuItem key={g} disabled={bulkGender.isPending} aria-label={label} title={label} className={`h-8 w-8 justify-center p-0 text-lg ${color}`} onSelect={() => bulkGender.mutate({ ids: selected, g })}>{icon}</DropdownMenuItem>)}</div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void copyPhones()}><Copy className="me-2 h-4 w-4" />העתקת מספרי הטלפון</DropdownMenuItem>
          <DropdownMenuItem onSelect={exportCsv}><Download className="me-2 h-4 w-4" />ייצוא לקובץ אקסל (CSV)</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={archiving.isPending || !removable.length} onSelect={() => setArchiveIds({ ids: removable, archive: !allArchived })}>{allArchived ? <ArchiveRestore className="me-2 h-4 w-4" /> : <Archive className="me-2 h-4 w-4" />}{allArchived ? 'החזרה מהארכיון' : 'העברה לארכיון'}</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive focus:text-destructive" disabled={deletion.isPending || !removable.length} onSelect={() => setPendingIds(removable)}><Trash2 className="me-2 h-4 w-4" />מחיקה לצמיתות</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="ghost" size="icon" className="ms-auto" aria-label="יציאה מבחירה מרובה" title="יציאה מבחירה" onClick={() => { setSelecting(false); setSelected([]); }}><X className="h-4 w-4" /></Button>
    </SelectionBar>}
    {createOpen && <div id="admin-create-user-pane" className="space-y-3"><SuperAdminCreateUserCard /><SuperAdminRecordingSeedCard /></div>}
    {balances.isError && <p role="alert" className="text-destructive">לא ניתן לטעון יתרות קרדיטים</p>}
    {agencies.isError && <p role="alert" className="text-destructive">לא ניתן לטעון שמות משרדים. החיפוש לפי שם משתמש עדיין זמין.</p>}
    {profiles.isLoading ? <UsersLoading /> : profiles.isError || roles.isError ? <p role="alert">טעינת המשתמשים נכשלה</p> : <UsersCommandCenter
      accounts={rows as any}
      ready={!clientCounts.isLoading && !importedListings.isLoading && !onboarding.isLoading}
      searching={!!search.trim()}
      searchOpen={searchOpen}
      searchSlot={<div className="relative flex items-center rounded-md border border-input bg-background">
        {filtersActive && <button type="button" className="flex h-9 w-8 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground" aria-label="ניקוי החיפוש" title="ניקוי החיפוש" onClick={() => { clearFilters(); document.querySelector<HTMLInputElement>('#admin-users-search input')?.focus(); }}><X className="h-4 w-4" /></button>}
        <Input className={`min-w-0 flex-1 border-0 bg-transparent shadow-none ${filtersActive ? 'ps-0' : ''}`} aria-label="חיפוש משתמשים" placeholder="חיפוש: שם, טלפון, אימייל או משרד" value={search} onChange={e => setSearch(e.target.value)} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} />
        {searchFocused && !search.trim() && recentSearches.length > 0 && <ul role="listbox" aria-label="חיפושים אחרונים" className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-md border bg-popover py-1 shadow-lg">
          {recentSearches.map(q => <li key={q}><button type="button" role="option" aria-selected={false} className="flex w-full items-center gap-2 px-3 py-2 text-right text-sm hover:bg-muted" onMouseDown={e => e.preventDefault()} onClick={() => setSearch(q)}><History className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />{q}</button></li>)}
        </ul>}
      </div>}
      belowTabs={<>{searchOpen && <GlobalSearchResults query={search} isInternal={id => rolesOf(id).includes('super_admin' as any)} onPickOwner={setSearch} />}{inviteOpen && selected.length > 0 && <BulkReminderPanel key={selected.join(',')} accounts={selected.map(id => { const p = profileOf(id) as { full_name?: string | null; phone?: string | null; gender?: string | null } | undefined; return { id, full_name: p?.full_name ?? null, phone: p?.phone ?? null, gender: p?.gender ?? null }; })} adminName={(profileOf(user?.id ?? '')?.full_name ?? '').trim().split(/\s+/)[0] ?? ''} onClose={() => setInviteOpen(false)} onDone={() => { setInviteOpen(false); setSelected([]); setSelecting(false); }} />}{modeOpen && selected.length > 0 && <BulkRitaModePanel key={selected.join(',')} accounts={selected.map(id => { const p = profileOf(id); return { id, full_name: p?.full_name ?? null, phone: p?.phone ?? null }; })} onClose={() => setModeOpen(false)} onDone={() => { setModeOpen(false); setSelected([]); setSelecting(false); }} />}</>}
      loginFilter={filters.login}
      factsRef={factsRef}
      isImported={importedOf}
      notInvited={id => !onboarding.data?.[id]?.invited_at}
      invitedAtOf={id => onboarding.data?.[id]?.invited_at ?? null}
      firstLoginOf={id => onboarding.data?.[id]?.first_login_at ?? null}
      sourceOf={sourceOf}
      onOpenImports={() => navigate('/super-admin?section=import')}
      roleLabel={id => { const t = typeOf(rolesOf(id)); if (!t) return ''; const female = ((profiles.data ?? []).find(x => x.id === id) as any)?.gender === 'female'; return (female && ROLE_LABELS_F[t]) || ROLE_LABELS[t]; }}
      officeOf={id => agencies.data?.[id]?.agency_name ?? null}
      listingsOf={id => clientCounts.data?.[id]?.listings_count ?? 0}
      importedListingsOf={id => importedListings.data?.[id] ?? 0}
      buyersOf={id => clientCounts.data?.[id]?.buyers_count ?? 0}
      balanceOf={id => balances.data?.[id]?.balance_credits}
      onOpenCrm={a => void openUserCrm(navigate, a.id, a.phone)}
      onActivity={a => setActivityTarget({ id: a.id, name: a.full_name || a.email || 'משתמש', avatarUrl: a.avatar_url })}
      onEdit={a => openEdit(a)}
      onDelete={a => setPendingIds([a.id])}
      canDelete={id => !protectedId(id)}
      onToggleSuspend={a => setSuspendTarget({ id: a.id, name: a.full_name || a.email || 'משתמש', suspend: !a.is_suspended })}
      selecting={selecting}
      selected={selected}
      onToggleSelect={toggle}
      onLongPressSelect={id => { setSelecting(true); setSelected(cur => cur.includes(id) ? cur : [...cur, id]); }}
      onVisibleIds={setVisibleIds}
      onTabChange={() => { setSelecting(false); setSelected([]); setInviteOpen(false); setModeOpen(false); }}
      licenseOf={licenseStateOf}
      renderLicensePanel={(a, close) => { const p = (profiles.data ?? []).find(x => x.id === a.id) as any; return <LicenseReviewPanel userId={a.id} name={(a.full_name || 'המשתמש').trim().split(/\s+/)[0]} state={licenseStateOf(a.id)} license={p?.broker_license_number ?? null} request={licenseRequests.data?.get(a.id) ?? null} onClose={close}>{accountControls(a)}</LicenseReviewPanel>; }}
      renderControls={a => {
        return <>
          <RitaLatestCallBadge summary={profileCalls.data?.[a.id] ?? null} />
          {onboarding.data?.[a.id] && <span className="text-xs text-primary">{BROKER_STAGE_LABELS[onboarding.data[a.id]?.stage ?? '']}</span>}
        </>;
      }}
    />}
    <Dialog inline open={filterOpen} onOpenChange={setFilterOpen}>
      <DialogContent dir="rtl" className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto text-right">
        <DialogHeader><DialogTitle>סינון משתמשים</DialogTitle></DialogHeader>
        {filtersActive && <div className="flex justify-end"><Button variant="ghost" size="sm" onClick={clearFilters}>נקה סינון</Button></div>}
        {([
          ['role', 'סוג משתמש', [['all', 'כל הסוגים'], ...Object.entries(ROLE_LABELS)]],
          ['status', 'גישה לחשבון', [['all', 'כל החשבונות'], ['active', 'פעילים'], ['suspended', 'מושהים']]],
          ['gender', 'מגדר', [['all', 'כל המגדרים'], ['male', 'גבר'], ['female', 'אישה']]],
          ['origin', 'מקור', [['all', 'כל המקורות'], ['self', 'נרשמו בעצמם'], ['imported', 'ייבוא וסופר אדמין']]],
          ['joined', 'מועד הרשמה', [['all', 'כל הזמנים'], ['7', 'בשבוע האחרון'], ['30', 'בחודש האחרון'], ['90', 'בשלושה חודשים'], ['older', 'לפני יותר משלושה חודשים']]],
          ['login', 'כניסה למערכת', [['all', 'הכל'], ['yes', 'נכנסו לפחות פעם אחת'], ['no', 'עוד לא נכנסו']]],
          ['listings', 'נכסים', [['all', 'הכל'], ['with', 'עם נכסים'], ['without', 'בלי נכסים']]],
          ['phone', 'טלפון', [['all', 'הכל'], ['with', 'עם טלפון'], ['without', 'בלי טלפון']]],
        ] as [keyof AdminUserFilters, string, string[][]][]).map(([key, label, options]) => <div key={key} className="grid gap-2"><Label>{label}</Label><Select value={filters[key]} onValueChange={value => setFilters(current => ({ ...current, [key]: value }))}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent dir="rtl">{options.map(([value, text]) => <SelectItem key={value} value={value}>{text}</SelectItem>)}</SelectContent></Select></div>)}
        <DialogFooter><Button onClick={() => setFilterOpen(false)}>סגירה</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog inline open={!!draft} onOpenChange={open => { if (!open && !saveDraft.isPending) setDraft(null); }}>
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
    <AlertDialog open={!!suspendTarget} onOpenChange={open => { if (!open && !edit.isPending) setSuspendTarget(null); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader className="text-right"><AlertDialogTitle>{suspendTarget?.suspend ? 'להשהות חשבון אחד?' : 'להפעיל מחדש חשבון אחד?'}</AlertDialogTitle><AlertDialogDescription>{suspendTarget ? `${suspendTarget.name} ${suspendTarget.suspend ? 'לא יוכל להיכנס למערכת עד להפעלה מחדש.' : 'יוכל להיכנס שוב למערכת.'}` : ''}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={edit.isPending}>ביטול</AlertDialogCancel><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={edit.isPending} onClick={() => suspendTarget && edit.mutate({ id: suspendTarget.id, suspend: suspendTarget.suspend }, { onSuccess: () => setSuspendTarget(null) })}>{edit.isPending ? 'מעדכן…' : 'אישור'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={!!typeChange} onOpenChange={open => { if (!open && !changeType.isPending) setTypeChange(null); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader className="text-right"><AlertDialogTitle>לשנות את סוג המשתמש של משתמש אחד?</AlertDialogTitle><AlertDialogDescription>{typeChange ? `${typeChange.name} יוגדר כ${ROLE_LABELS[typeChange.type]}.` : ''}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={changeType.isPending}>ביטול</AlertDialogCancel><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={changeType.isPending} onClick={() => typeChange && changeType.mutate(typeChange)}>{changeType.isPending ? 'מעדכן…' : 'אישור'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={!!archiveIds} onOpenChange={open => { if (!open && !archiving.isPending) setArchiveIds(null); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader className="text-right"><AlertDialogTitle>{archiveIds?.archive ? `להעביר ${archiveIds?.ids.length ?? 0} משתמשים לארכיון?` : `להחזיר ${archiveIds?.ids.length ?? 0} משתמשים מהארכיון?`}</AlertDialogTitle><AlertDialogDescription>{archiveIds?.archive ? 'החשבונות לא נמחקים. הם יוצאו מהרשימות ויופיעו תחת "ארכיון", ואפשר להחזיר אותם בכל רגע.' : 'החשבונות יחזרו לרשימות המשתמשים.'}</AlertDialogDescription></AlertDialogHeader>
        <ul className="max-h-40 overflow-y-auto text-sm">{(archiveIds?.ids ?? []).map(id => <li key={id}>{profiles.data?.find(p => p.id === id)?.full_name || profiles.data?.find(p => p.id === id)?.email}</li>)}</ul>
        <AlertDialogFooter><AlertDialogCancel disabled={archiving.isPending}>ביטול</AlertDialogCancel><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={archiving.isPending} onClick={() => archiveIds && archiving.mutate(archiveIds)}>{archiving.isPending ? 'מעדכנת…' : archiveIds?.archive ? `העברה לארכיון (${archiveIds?.ids.length ?? 0})` : `החזרה (${archiveIds?.ids.length ?? 0})`}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={!!pendingIds.length} onOpenChange={open => { if (!open && !deletion.isPending) setPendingIds([]); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader className="text-right"><AlertDialogTitle>למחוק {pendingIds.length} משתמשים לצמיתות?</AlertDialogTitle><AlertDialogDescription>החשבונות, הנתונים הפעילים והקבצים שלהם יימחקו ללא אפשרות שחזור.</AlertDialogDescription></AlertDialogHeader>
        <ul className="max-h-40 overflow-y-auto text-sm">{pendingIds.map(id => <li key={id}>{profiles.data?.find(p => p.id === id)?.full_name || profiles.data?.find(p => p.id === id)?.email}</li>)}</ul>
        <AlertDialogFooter><AlertDialogCancel disabled={deletion.isPending}>ביטול</AlertDialogCancel><Button variant="destructive" disabled={deletion.isPending} onClick={() => deletion.mutate([...pendingIds])}>{deletion.isPending ? 'מוחק…' : 'מחיקה לצמיתות'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section></AdminSelectionContext.Provider>;
}
