import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useMetaPageBinding } from '@/hooks/useMetaPageBinding';
import { FACEBOOK_MANUAL_TEST_SOURCE, isFacebookTestGroupVisible, type FacebookTestGroupRow } from '@/lib/facebookTestGroups';
import { fbGroupId, fbGroupUrl } from '@/lib/fbGroupUrl';
import { syncGoLoginCloudSession } from '@/lib/cloudSession';
import { fetchGroupsViaCloud } from '@/lib/cloudGroupDiscovery';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { canSeeFacebookTestCard } from '@/lib/facebookTestAccess';
import { callMetaPageConnect } from '@/lib/facebookPageConnect';
import { ensureMandatoryComment } from '@/lib/mandatoryComment';
import { FacebookGroupAvatar } from './FacebookGroupAvatar';
import { cleanGroupName } from '@/lib/fbGroupText';
import { loadFbTestMode, saveFbTestMode, subscribeFbTestMode, type FbTestModeState } from '@/lib/fbTestMode';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CheckCircle2, XCircle, Loader2, Circle, FlaskConical, RotateCcw, Play, RefreshCw, Plus } from 'lucide-react';

type StepKey = 'session' | 'fetch' | 'queue';
type StepState = { status: 'idle' | 'running' | 'ok' | 'fail'; detail?: string };
type LogLine = { at: string; step: StepKey; text: string; error?: boolean };

const STEP_LABEL: Record<StepKey, string> = {
  session: 'חיבור דפדפן הענן והסשן',
  fetch: 'שליפת נתונים בזמן אמת',
  queue: 'הכנת וריאציה וביצוע בתור',
};
const FINAL = new Set(['completed', 'published', 'failed', 'error', 'cancelled', 'skipped']);
const TEST_POST_BODY = 'פוסט בדיקה מטוראף. אפשר למחוק אותו אחרי הבדיקה.';

/**
 * Single account / single group end-to-end test. Uses the workspace's own
 * cloud session (one account) and exactly one selected or manually pasted
 * group. Writes one queue row only after an explicit click; the cloud runner
 * verifies actual access, and bulk runs are clamped while test mode is on.
 */
export function FacebookE2ETestPanel() {
  const { user } = useAuth();
  const simulation = usePublicWorkspace();
  const { isSuperAdmin, fetched } = useUserRole();
  if (!canSeeFacebookTestCard({ authenticated: !!user, simulated: !!simulation, rolesResolved: fetched, isSuperAdmin })) return null;
  return <FacebookE2ETestPanelContent />;
}

function FacebookE2ETestPanelContent() {
  const ws = useActiveWorkspaceOwnerId();
  const { data: pageBinding } = useMetaPageBinding();
  const selectedPageId = pageBinding?.pageId ?? null;
  const { data: pages = [], isSuccess: pagesLoaded, error: pagesError } = useQuery<{ id: string; name: string | null }[]>({
    queryKey: ['managed-facebook-pages', ws], enabled: !!ws, retry: false, staleTime: 60_000,
    queryFn: async () => { const result = await callMetaPageConnect({ action: 'bindings', owner_id: ws }); return result.bindings ?? []; },
  });
  const available = (group: FacebookTestGroupRow) => isFacebookTestGroupVisible(group, group.page_id) && (!group.page_id || pages.some(page => page.id === group.page_id));
  const [mode, setMode] = useState<FbTestModeState>(() => loadFbTestMode(ws));
  const [steps, setSteps] = useState<Record<StepKey, StepState>>({ session: { status: 'idle' }, fetch: { status: 'idle' }, queue: { status: 'idle' } });
  const [log, setLog] = useState<LogLine[]>([]);
  const [running, setRunning] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualUrl, setManualUrl] = useState('');
  const [manualError, setManualError] = useState('');
  const [addingManual, setAddingManual] = useState(false);
  const [filteredCount, setFilteredCount] = useState(0);
  const pollRef = useRef<number | null>(null);

  useEffect(() => { setMode(loadFbTestMode(ws)); return subscribeFbTestMode(() => setMode(loadFbTestMode(ws))); }, [ws]);
  useEffect(() => () => { if (pollRef.current) window.clearInterval(pollRef.current); }, []);

  const { data: groups = [], isSuccess: groupsLoaded, isFetching: groupsFetching, error: groupsError } = useQuery({
    queryKey: ['fb-test-groups', ws, selectedPageId, pages.map(page => page.id).join(',')],
    enabled: !!ws && mode.enabled && pagesLoaded,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('fb_user_groups')
        .select('id, group_name, group_icon, group_url, page_id, join_status, pool_status, is_selected, is_blocked, source')
        .eq('workspace_owner_id', ws).order('group_name').limit(1000);
      if (error) throw error;
      const visible = ((data ?? []) as FacebookTestGroupRow[]).filter(available);
      setFilteredCount((data ?? []).length - visible.length);
      return visible;
    },
  });

  const qc = useQueryClient();
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const [sessionSyncing, setSessionSyncing] = useState(false);
  const syncSession = async () => {
    if (!ws || sessionSyncing || running || syncing) return;
    setSessionSyncing(true);
    try { await syncGoLoginCloudSession(); setSyncNote('הסשן סונכרן מ-GoLogin והחיבור פעיל'); }
    catch (error) { setSyncNote(error instanceof Error ? error.message : 'סנכרון הסשן נכשל'); }
    finally { setSessionSyncing(false); }
  };
  const syncGroups = async () => {
    if (!ws || syncing) return;
    setSyncing(true); setSyncNote('');
    try {
      const found = await fetchGroupsViaCloud('', {
        syncMemberships: true,
        onProgress: (partial) => {
          setSyncNote(`נשמרו ${partial.length} קבוצות. הסריקה ממשיכה וניתן כבר לבחור קבוצת בדיקה.`);
          void qc.invalidateQueries({ queryKey: ['fb-test-groups', ws] });
        },
      });
      await qc.invalidateQueries({ queryKey: ['fb-test-groups', ws] });
      setSyncNote(found.length
        ? `נשמרו ${found.length} קבוצות מחשבון הפייסבוק המחובר.`
        : 'הסריקה הסתיימה בלי קבוצות. אפשר להוסיף קבוצת בדיקה באמצעות כפתור +.');
    } catch (e) {
      await qc.invalidateQueries({ queryKey: ['fb-test-groups', ws] });
      const cloudError = (e as Error).message || 'סריקת הקבוצות נכשלה. נסו שוב.';
      setSyncNote(`${cloudError} הקבוצות השמורות נשארות, ואפשר להוסיף קבוצת בדיקה באמצעות כפתור +.`);
    } finally { setSyncing(false); }
  };

  const addManualGroup = async () => {
    const absoluteUrl = fbGroupUrl(manualUrl);
    const groupId = fbGroupId(manualUrl);
    if (!absoluteUrl || !groupId) {
      setManualError('יש להדביק קישור תקין לקבוצת פייסבוק (facebook.com/groups/…)');
      return;
    }
    if (!ws || addingManual) return;
    setAddingManual(true);
    setManualError('');
    try {
      const now = new Date().toISOString();
      const { data: saved, error } = await (supabase as any).from('fb_user_groups').upsert({
        workspace_owner_id: ws,
        group_id: `manual:${groupId}`,
        group_name: `קבוצה ${groupId}`,
        group_url: absoluteUrl,
        page_id: selectedPageId,
        source: FACEBOOK_MANUAL_TEST_SOURCE,
        is_selected: true,
        imported_at: now,
        updated_at: now,
      }, { onConflict: 'workspace_owner_id,page_scope,group_id' })
        .select('id, group_name, group_icon, group_url, page_id, join_status, pool_status, is_selected, is_blocked, source')
        .single();
      if (error || !saved) {
        setManualError(error?.message || 'הוספת הקבוצה נכשלה. נסו שוב.');
        return;
      }
      const group = saved as FacebookTestGroupRow;
      qc.setQueryData<FacebookTestGroupRow[]>(['fb-test-groups', ws, selectedPageId, pages.map(page => page.id).join(',')], (old) => [
        ...(old ?? []).filter((item) => item.id !== group.id), group,
      ]);
      update({ ...mode, target: { id: group.id, name: group.group_name ?? `קבוצה ${groupId}`, url: group.group_url }, queueRowId: null });
      setManualUrl('');
      setManualOpen(false);
      setSyncNote('הקבוצה נוספה ונבחרה לבדיקה. הגישה והפרסום ייבדקו בפועל בדפדפן הענן.');
      void qc.invalidateQueries({ queryKey: ['fb-test-groups', ws] });
    } finally {
      setAddingManual(false);
    }
  };

  useEffect(() => {
    const reload = () => void qc.invalidateQueries({ queryKey: ['fb-test-groups', ws] });
    window.addEventListener('realtyz:facebook-groups-changed', reload);
    return () => window.removeEventListener('realtyz:facebook-groups-changed', reload);
  }, [qc, ws]);

  const update = (s: FbTestModeState) => { saveFbTestMode(ws, s); setMode(s); };
  useEffect(() => {
    if (!groupsLoaded || !mode.enabled || !mode.target) return;
    if (!groups.some(group => group.id === mode.target?.id)) update({ ...mode, target: null, queueRowId: null });
  }, [groupsLoaded, groups, mode.enabled, mode.target?.id, selectedPageId]);
  const add = (step: StepKey, text: string, error = false) =>
    setLog((l) => [...l, { at: new Date().toLocaleTimeString('he-IL'), step, text, error }]);
  const set = (step: StepKey, s: StepState) => setSteps((p) => ({ ...p, [step]: s }));
  const fail = (step: StepKey, text: string) => { set(step, { status: 'fail', detail: text }); add(step, text, true); };

  const run = async () => {
    if (!ws || !mode.target) return;
    setRunning(true); setLog([]);
    setSteps({ session: { status: 'running' }, fetch: { status: 'idle' }, queue: { status: 'idle' } });
    try {
      // (a) session
      add('session', 'בודק סשן ענן ומצב דפדפן');
      const s = await syncGoLoginCloudSession();
      if (!s.workerReady) return fail('session', 'דפדפן הענן אינו מוגדר בשרת');
      if (!s.active) return fail('session', `אין סשן פעיל${s.status ? ` (מצב: ${s.status})` : ''}${s.lastError ? `: ${s.lastError}` : ''}`);
      set('session', { status: 'ok', detail: s.expiresAt ? `בתוקף עד ${new Date(s.expiresAt).toLocaleString('he-IL')}` : 'פעיל' });
      add('session', 'הסשן פעיל ודפדפן הענן מוכן');

      // (b) fetch
      set('fetch', { status: 'running' });
      add('fetch', 'שולף את קבוצת הבדיקה מהשרת');
      const t0 = performance.now();
      const { data: g, error: ge } = await (supabase as any).from('fb_user_groups')
        .select('id, group_id, group_name, group_icon, group_url, page_id, join_status, pool_status, is_selected, is_blocked, source').eq('workspace_owner_id', ws).eq('id', mode.target.id).maybeSingle();
      if (ge) return fail('fetch', `שגיאת שליפה: ${ge.message}`);
      if (!g || !available(g)) return fail('fetch', 'הקבוצה אינה זמינה יותר עבור חשבון הפייסבוק או הדפים המחוברים');
      set('fetch', { status: 'ok', detail: `${g.group_name ?? ''} · ${Math.round(performance.now() - t0)} מ״ש` });
      add('fetch', `נשלפה הקבוצה ${g.group_name ?? ''}`);

      // (c) variation + queue
      set('queue', { status: 'running' });
      add('queue', 'מכין וריאציה אחת');
      let text = TEST_POST_BODY;
      const { data: v, error: ve } = await (supabase as any).functions.invoke('spin-group-post', {
        body: { body: text, group_name: g.group_name, group_url: g.group_url, seed: 1 },
      });
      if (ve) add('queue', `וריאציה נכשלה, נשלח הנוסח המקורי: ${ve.message}`, true);
      else if (String(v?.draft ?? '').trim()) text = String(v.draft).trim();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth?.user?.id) return fail('queue', 'נדרשת התחברות מחדש');
      const { data: row, error: qe } = await (supabase as any).from('campaign_activity_queue').insert({
        workspace_owner_id: ws, created_by: auth.user.id, activity_type: 'fb_group_post',
        target_ref: g.group_id, target_label: g.group_name, runner: 'cloud', scheduled_for: new Date().toISOString(),
        status: 'pending', publication_status: 'pending_time_bank', variation_index: 0,
        variations: [{ body: text }],
        payload: { body: text, link: null, image_url: null, first_comment: ensureMandatoryComment(null), group_url: g.group_url, page_id: g.page_id, ai_variation: true, e2e_test: true },
      }).select('id').single();
      if (qe) return fail('queue', `הכנסה לתור נכשלה: ${qe.message}`);
      update({ ...mode, queueRowId: row.id });
      add('queue', 'נוסף לתור, ממתין לביצוע');
      const { data: dispatch, error: dispatchError } = await supabase.functions.invoke('cloud-group-poster', { body: { job_id: row.id } });
      if (dispatchError) add('queue', `ההפעלה המיידית נכשלה; הפריט נשמר בתור: ${dispatchError.message}`, true);
      else for (const result of dispatch?.results ?? []) add('queue', `הפעלת ענן: ${result.status}${result.reason ? ` · ${result.reason}` : ''}`);
      const started = Date.now();
      let last = '';
      pollRef.current = window.setInterval(async () => {
        const { data: r } = await (supabase as any).from('campaign_activity_queue')
          .select('status, publication_status, last_error, runner_note, attempts').eq('id', row.id).maybeSingle();
        if (!r) return;
        const sig = `${r.status}/${r.publication_status}`;
        if (sig !== last) { last = sig; add('queue', `מצב: ${r.status} · ${r.publication_status}${r.runner_note ? ` · ${r.runner_note}` : ''}`); }
        const done = FINAL.has(r.status) || FINAL.has(r.publication_status);
        const stopPolling = () => { if (pollRef.current) window.clearInterval(pollRef.current); pollRef.current = null; setRunning(false); };
        if (done && !['completed', 'published'].includes(r.status) && r.publication_status !== 'published') { stopPolling(); fail('queue', `שגיאת ביצוע: ${r.last_error || sig}`); }
        else if (done) { stopPolling(); set('queue', { status: 'ok', detail: sig }); add('queue', 'הבדיקה הסתיימה'); }
        else if (Date.now() - started > 5 * 60_000) { stopPolling(); fail('queue', `לא בוצע תוך 5 דקות (מצב אחרון ${sig}, ניסיונות ${r.attempts}${r.last_error ? ` · ${r.last_error}` : ''})`); }
      }, 4000);
      return;
    } catch (e: any) {
      fail('queue', e?.message ?? 'שגיאה לא צפויה');
    } finally {
      if (!pollRef.current) setRunning(false);
    }
  };

  const reset = async () => {
    if (pollRef.current) { window.clearInterval(pollRef.current); pollRef.current = null; }
    if (mode.queueRowId) {
      // Only an unclaimed pending test row is removed; executed rows stay as history.
      await (supabase as any).from('campaign_activity_queue').delete()
        .eq('id', mode.queueRowId).eq('status', 'pending').is('claimed_by', null);
    }
    update({ enabled: false, target: null, queueRowId: null });
    setLog([]); setRunning(false);
    setSteps({ session: { status: 'idle' }, fetch: { status: 'idle' }, queue: { status: 'idle' } });
  };

  const Icon = ({ s }: { s: StepState['status'] }) =>
    s === 'ok' ? <CheckCircle2 className="h-4 w-4 text-success" /> : s === 'fail' ? <XCircle className="h-4 w-4 text-destructive" />
      : s === 'running' ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <Circle className="h-4 w-4 text-muted-foreground" />;

  return (
    <Card dir="rtl" className="border-2 border-destructive text-right">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base"><FlaskConical className="h-4 w-4" />מצב בדיקה לחשבון וקבוצה אחת</CardTitle>
          <Switch checked={mode.enabled} disabled={running} aria-label="מצב בדיקה"
            onCheckedChange={(on) => (on ? update({ ...mode, enabled: true }) : void reset())} />
        </div>
      </CardHeader>
      {mode.enabled && (
        <CardContent className="space-y-3">
          <Button type="button" variant="outline" className="h-auto min-h-11 w-full gap-2 whitespace-normal" disabled={sessionSyncing || running || syncing} onClick={() => void syncSession()}>
            {sessionSyncing ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <RefreshCw className="h-4 w-4 shrink-0" />}אימות וסנכרון סשן מ-GoLogin
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" size="icon" variant="outline" className="h-10 w-10 shrink-0" disabled={syncing || running || sessionSyncing}
              aria-label="רענון קבוצות" title="רענון קבוצות" onClick={() => void syncGroups()}>
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </Button>
            <div className="min-w-0 flex-1">
              <Select value={mode.target?.id ?? ''} disabled={running}
                onValueChange={(id) => { const g = groups.find((x) => x.id === id); if (g) update({ ...mode, target: { id: g.id, name: g.group_name ?? '', url: g.group_url }, queueRowId: null }); }}>
                <SelectTrigger><SelectValue placeholder="בחירת קבוצת בדיקה אחת" /></SelectTrigger>
                <SelectContent className="w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-1.5rem)]">{groups.map((g) => (
                  <SelectItem key={g.id} value={g.id} className="min-w-0">
                    <span className="flex min-w-0 max-w-full items-center gap-2 overflow-hidden">
                      <FacebookGroupAvatar src={g.group_icon} className="h-6 w-6" iconClassName="h-3 w-3" />
                      <span className="min-w-0 truncate">{cleanGroupName(g.group_name) ?? g.id} · {g.page_id ? pages.find(page => page.id === g.page_id)?.name || `עמוד ${g.page_id}` : 'פרופיל אישי'}</span>
                    </span>
                  </SelectItem>
                ))}</SelectContent>
              </Select>
            </div>
            <Button type="button" size="icon" variant="outline" className="h-10 w-10 shrink-0" disabled={running}
              aria-label="הוספת קבוצת בדיקה באמצעות קישור" onClick={() => { setManualError(''); setManualOpen(true); }}>
              <Plus className="h-5 w-5" />
            </Button>
          </div>
          <Dialog open={manualOpen} onOpenChange={(open) => { if (!addingManual) { setManualOpen(open); setManualError(''); } }}>
            <DialogContent dir="rtl" className="w-[calc(100vw-1.5rem)] max-w-sm p-5 text-right">
              <DialogHeader>
                <DialogTitle>הוספת קבוצת בדיקה</DialogTitle>
                <DialogDescription>מדביקים קישור לקבוצה, והיא תתווסף ותיבחר מיד לבדיקה.</DialogDescription>
              </DialogHeader>
              <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void addManualGroup(); }}>
                <Input value={manualUrl} onChange={(event) => { setManualUrl(event.target.value); setManualError(''); }}
                  dir="ltr" className="text-left" placeholder="https://www.facebook.com/groups/…"
                  aria-label="קישור קבוצת פייסבוק" autoFocus disabled={addingManual} />
                {manualError && <p role="alert" className="text-sm text-destructive">{manualError}</p>}
                <div className="flex items-center justify-between gap-3">
                  <Button type="button" variant="ghost" disabled={addingManual} onClick={() => setManualOpen(false)}>ביטול</Button>
                  <Button type="submit" disabled={addingManual || !manualUrl.trim()}>
                    {addingManual ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                    הוספה ובחירה
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
          <div className="text-sm text-muted-foreground">{syncing || groupsFetching || !pagesLoaded && !pagesError ? 'טוען קבוצות…' : groupsError || pagesError ? 'קריאת הקבוצות נכשלה. נסו לרענן.' : groups.length ? `${groups.length} קבוצות זמינות מכל הזהויות` : filteredCount ? `${filteredCount} קבוצות שמורות אינן זמינות לבחירה או ממתינות לאישור.` : 'אין חברויות שמורות בקבוצות. רעננו לבדיקת כל הדפים והפרופיל האישי.'}</div>
          {syncNote && <p role="status" className="text-sm text-muted-foreground">{syncNote}</p>}
          {mode.target && <Badge variant="secondary" className="inline-flex items-center gap-2"><FacebookGroupAvatar src={groups.find((group) => group.id === mode.target?.id)?.group_icon} className="h-5 w-5" iconClassName="h-3 w-3" />יעד נעול: {cleanGroupName(mode.target.name) ?? mode.target.name}</Badge>}
          <ul className="space-y-1.5">
            {(Object.keys(STEP_LABEL) as StepKey[]).map((k) => (
              <li key={k} className="flex items-start gap-2 text-sm">
                <Icon s={steps[k].status} />
                <span className="font-medium">{STEP_LABEL[k]}</span>
                {steps[k].detail && <span className={steps[k].status === 'fail' ? 'text-destructive' : 'text-muted-foreground'}>· {steps[k].detail}</span>}
              </li>
            ))}
          </ul>
          {log.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-md bg-muted p-2 font-mono text-xs">
              {log.map((l, i) => <div key={i} className={l.error ? 'text-destructive' : ''}>{l.at} · {STEP_LABEL[l.step]} · {l.text}</div>)}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 pb-1">
            <Button onClick={run} disabled={running || sessionSyncing || syncing || !mode.target}>
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}הרצת בדיקה
            </Button>
            <Button variant="ghost" onClick={reset}><RotateCcw className="h-4 w-4" />איפוס ויציאה</Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
