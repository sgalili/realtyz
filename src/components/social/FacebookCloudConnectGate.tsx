import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Facebook, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { getCloudSessionState } from '@/lib/cloudSession';
import { fetchGroupsViaCloud } from '@/lib/cloudGroupDiscovery';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { GroupDiscoveryDialog } from './GroupDiscoveryDialog';
import { BrandIcon } from '@/components/BrandIcon';
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { inventoryToolLocked, showInventoryComingSoon } from '@/lib/inventoryCollection';

const RECONNECT_HINT = 'החיבור לפרופיל הענן של פייסבוק נותק או דורש כניסה מחדש. לחצו "חיבור באמצעות פייסבוק", היכנסו לחשבון בחלון הענן שנפתח וחזרו לכאן.';
/** Friendly Hebrew guidance instead of raw API errors for cloud-session failures. */
export function cloudSessionErrorMessage(code?: string, message?: string): string {
  if ((code === 'remote_forbidden' || code === 'remote_billing') && message && /[\u0590-\u05FF]/.test(message)) return message;
  if (code === 'remote_forbidden' || code === 'remote_failed' || code === 'no_url') return 'חלון החיבור המאובטח לפייסבוק אינו זמין כרגע. נסו שוב בעוד מספר דקות.';
  if (['no_cloud_session', 'decrypt_failed', 'session_expired', 'unauthorized'].includes(code ?? '')) return RECONNECT_HINT;
  if (code === 'not_configured' || code === 'cloud_worker_not_configured') return 'שירות פרופיל הענן של פייסבוק עדיין לא הוגדר. פנו למנהל המערכת.';
  return message && /[\u0590-\u05FF]/.test(message) ? message : 'פתיחת החיבור לפרופיל הענן נכשלה. נסו שוב בעוד רגע.';
}

/**
 * Clean two-step Facebook connection screen shown before creating a post when
 * the workspace has no active cloud session. Opens the remote cloud browser,
 * waits for the session, then fetches groups in the cloud and returns to the
 * publishing screen. A "connect later" link lets the user skip straight to
 * publishing. No browser extension is involved.
 */
type FacebookCloudConnectProps = { alwaysVisible?: boolean; connectionOnly?: boolean; showConnectButton?: boolean; onSynced?: () => void; onDiscover?: () => void; onStatusChange?: (ready: boolean) => void };
export function FacebookCloudConnectGate(props: FacebookCloudConnectProps) {
  if (inventoryToolLocked('facebook')) return <section dir="rtl" aria-label="חיבור לפייסבוק" className="space-y-2">
    <Button type="button" className="h-12 w-full gap-2 bg-social-facebook text-base text-social-foreground hover:bg-social-facebook/90" onClick={() => showInventoryComingSoon('facebook')}><Facebook className="h-5 w-5" />חיבור באמצעות פייסבוק<span className="ms-auto text-sm">בקרוב</span></Button>
  </section>;
  return <ActiveFacebookCloudConnectGate {...props} />;
}
function ActiveFacebookCloudConnectGate({ alwaysVisible = false, connectionOnly = false, showConnectButton = true, onSynced, onDiscover, onStatusChange }: FacebookCloudConnectProps) {
  const { text: personal } = usePersonalLanguage();
  const owner = useActiveWorkspaceOwnerId();
  const { enabled: isSuperAdmin } = useSuperAdminGate();
  const [open, setOpen] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'waiting' | 'syncing'>('idle');
  const timer = useRef<number | null>(null);
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [connected, setConnected] = useState(false);
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  // Cloud browser URL prepared as soon as the guidance window opens, so the
  // click opens it synchronously and never leaves a blank tab behind.
  const [prepared, setPrepared] = useState<{ url: string; error: string; loading: boolean }>({ url: '', error: '', loading: false });
  const prepareGen = useRef(0);
  const prepareUrl = async () => {
    const run = ++prepareGen.current;
    setPrepared({ url: '', error: '', loading: true });
    let url = ''; let err = '';
    try {
      const { data, error } = await supabase.functions.invoke('fb-session-vault', { body: { action: 'remote_login' } });
      const payload = data ?? await (error as { context?: Response } | null)?.context?.json().catch(() => null);
      if (error || payload?.error || typeof payload?.url !== 'string' || !payload.url.startsWith('https://')) err = cloudSessionErrorMessage(payload?.error, payload?.message);
      else url = payload.url;
    } catch { err = cloudSessionErrorMessage(); }
    if (prepareGen.current === run) setPrepared({ url, error: err, loading: false });
  };
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const checking = useRef(false);
  const deadline = useRef(0);
  const stop = () => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    controller.current?.abort();
  };

  useEffect(() => {
    const run = ++generation.current;
    stop(); checking.current = false; setCheckingStatus(false); setGuidanceOpen(false); setOpen(false); setSkipped(false); setPhase('idle'); setConnected(false); setErrorMessage(''); setManualUrl('');
    if (owner) void getCloudSessionState().then(s => {
      if (generation.current !== run) return;
      if (s.active) { setConnected(true); setOpen(false); onStatusChange?.(true); return; }
      // A new/manual-disconnected account has no login to refresh.
      if (!s.status || s.status === 'disconnected') { setOpen(true); onStatusChange?.(false); return; }
      // Existing profiles can be read without launching or stopping a browser.
      void supabase.functions.invoke('fb-session-vault', { body: { action: 'remote_check' } }).catch(() => null).then(() => getCloudSessionState()).then(again => {
        if (generation.current !== run) return;
        setConnected(again.active); setOpen(!again.active); onStatusChange?.(again.active);
      });
    });
    return () => { generation.current++; stop(); };
  }, [owner]);

  // A connection finished elsewhere in the app (quick-connect dialog, another
  // screen) has to reach this gate too, otherwise the publishing step stays
  // closed until a reload.
  const statusRef = useRef(onStatusChange);
  statusRef.current = onStatusChange;
  useEffect(() => {
    const refresh = () => {
      const run = generation.current;
      void getCloudSessionState().then(s => {
        if (generation.current !== run) return;
        if (s.readFailed) return;
        setConnected(s.active);
        if (s.active) { setOpen(false); statusRef.current?.(true); }
      });
    };
    window.addEventListener('realtyz:facebook-connection-changed', refresh);
    return () => window.removeEventListener('realtyz:facebook-connection-changed', refresh);
  }, []);

  const finish = async (run: number) => {
    if (generation.current !== run) return;
    stop(); setPhase('syncing'); setConnected(true); setErrorMessage('');
    if (connectionOnly) {
      onSynced?.(); onStatusChange?.(true);
      setPhase('idle'); setOpen(false); setGuidanceOpen(false); setManualUrl('');
      return;
    }
    const abort = new AbortController(); controller.current = abort;
    try {
      const groups = await fetchGroupsViaCloud('', { syncMemberships: true, signal: abort.signal });
      if (generation.current !== run) return;
      toast.success(`פייסבוק מחובר · ${groups.length} קבוצות נסרקו`);
      onSynced?.();
      if (!groups.length) { onDiscover?.(); setDiscoverOpen(true); }
      onStatusChange?.(true);
      setPhase('idle'); setOpen(false); setGuidanceOpen(false); setManualUrl('');
    } catch (e) {
      if (generation.current !== run || abort.signal.aborted) return;
      // Connection succeeded; group import can retry later, so continue to the wizard.
      const message = (e as Error)?.message || 'ייבוא הקבוצות יושלם מאוחר יותר';
      toast.warning(`פייסבוק מחובר. ${message} הקבוצות השמורות נשארות, ואפשר להוסיף קבוצה ידנית.`);
      onStatusChange?.(true);
      setPhase('idle'); setOpen(false); setGuidanceOpen(false); setManualUrl('');
    }
  };

  const checkConnection = async (run: number, manual = false) => {
    if (generation.current !== run || checking.current) return;
    checking.current = true; setCheckingStatus(true);
    try {
      const { data, error } = await supabase.functions.invoke('fb-session-vault', { body: { action: manual ? 'sync_gologin' : 'remote_check', flush: manual } });
      if (generation.current !== run) return;
      if (error || data?.error) {
        const msg = cloudSessionErrorMessage(data?.error, data?.message);
        setErrorMessage(msg);
        if (manual) toast.error(msg, { id: 'fb-cloud-session' });
        return;
      }
      const state = await getCloudSessionState();
      if (generation.current !== run) return;
      if (state.active) { await finish(run); return; }
      if (manual) setErrorMessage('החיבור עדיין לא זוהה. השלימו את הכניסה לפייסבוק בחלון שנפתח וחזרו לבדיקה.');
    } catch {
      if (generation.current === run) setErrorMessage('בדיקת החיבור נכשלה. נסו שוב.');
    } finally {
      if (generation.current === run) { checking.current = false; setCheckingStatus(false); }
    }
  };

  useEffect(() => {
    const checkOnReturn = () => {
      if (phase === 'waiting' && document.visibilityState !== 'hidden') void checkConnection(generation.current);
    };
    window.addEventListener('focus', checkOnReturn);
    document.addEventListener('visibilitychange', checkOnReturn);
    return () => { window.removeEventListener('focus', checkOnReturn); document.removeEventListener('visibilitychange', checkOnReturn); };
  }, [phase, owner]);

  useEffect(() => {
    if (guidanceOpen && !connected) void prepareUrl(); else prepareGen.current++;
  }, [guidanceOpen, owner]);

  const connect = async () => {
    const run = generation.current;
    if (connected) { await finish(run); return; }
    if (prepared.loading) { toast.info('חלון החיבור המאובטח בהכנה, נסו שוב בעוד רגע.', { id: 'fb-cloud-session' }); return; }
    const cloudUrl = prepared.url;
    if (!cloudUrl) {
      const msg = prepared.error || 'חלון החיבור המאובטח אינו זמין כרגע. נסו שוב בעוד מספר דקות.';
      setErrorMessage(msg); toast.error(msg, { id: 'fb-cloud-session' });
      return;
    }
    setErrorMessage('');
    let tab: Window | null = null;
    try { tab = window.open(cloudUrl, '_blank'); if (tab) tab.opener = null; } catch { tab = null; }
    setManualUrl(cloudUrl);
    // The remote URL is single-use: prepare a fresh one for any retry.
    setPrepared({ url: '', error: '', loading: false });
    setPhase('waiting');
    if (!tab) toast.warning('הדפדפן חסם פתיחת חלון חדש. לחצו "פתיחת חיבור לפייסבוק" כדי להמשיך.');
    deadline.current = Date.now() + 10 * 60_000;
    stop();
    timer.current = window.setInterval(() => {
      if (generation.current !== run) return;
      if (Date.now() > deadline.current) { stop(); setPhase('idle'); setErrorMessage('החיבור לא הושלם בזמן. אפשר לבדוק שוב או לפתוח חיבור חדש.'); return; }
      if (document.visibilityState !== 'hidden') void checkConnection(run);
    }, 15000);
  };

  if (((!open && !alwaysVisible) || skipped) && !discoverOpen) return null;
  const g = (female: string, male: string) => personal({ female, male, neutral: male });
  return <section dir="rtl" className="space-y-4 text-right" aria-label="חיבור לפייסבוק">
    <GroupDiscoveryDialog open={discoverOpen} onOpenChange={setDiscoverOpen} onJoined={onSynced} />
    {showConnectButton && <Button type="button" disabled={phase === 'syncing' || !owner} onClick={() => { if (connected) void finish(generation.current); else setGuidanceOpen(true); }}
      className="h-12 w-full gap-2 bg-social-facebook text-base font-semibold text-social-foreground hover:bg-social-facebook/90">
      {phase !== 'idle' ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" /> : <Facebook className="h-[30px] w-[30px]" />}
      {phase === 'waiting' ? 'ממתינים להשלמת החיבור…' : phase === 'syncing' ? 'משלימים את החיבור…' : connected ? connectionOnly ? 'בדיקת החיבור השמור' : 'ייבוא הקבוצות שלי' : 'חיבור באמצעות פייסבוק'}
    </Button>}
    {isSuperAdmin && <div className="rounded-md border-2 border-destructive p-2" aria-label="כלי מנהל־על">
      <Button type="button" variant="outline" className="h-auto min-h-11 w-full gap-2 whitespace-normal" disabled={!owner || checkingStatus || phase === 'syncing'} onClick={() => void checkConnection(generation.current, true)}>
        {checkingStatus ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <RefreshCw className="h-4 w-4 shrink-0" />}אימות וסנכרון סשן מ-GoLogin
      </Button>
    </div>}
    {phase === 'waiting' && <p role="status" className="text-sm leading-relaxed text-muted-foreground">השלימו את הכניסה לפייסבוק בחלון שנפתח.</p>}
    {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
    <Button type="button" variant="link" className="h-auto min-h-11 w-full text-base font-medium" disabled={phase === 'syncing'} onClick={() => { generation.current++; stop(); setGuidanceOpen(false); setManualUrl(''); setSkipped(true); onStatusChange?.(false); }}>אתחבר יותר מאוחר</Button>
    <Dialog open={guidanceOpen} onOpenChange={setGuidanceOpen}>
      <DialogContent dir="rtl" className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-lg text-right">
        <BrandIcon name="facebook" className="mx-auto h-9 w-9 text-social-facebook" />
        <DialogTitle className="text-center text-xl">חיבור מהיר לפייסבוק</DialogTitle>
        <DialogDescription className="text-base leading-relaxed">החיבור מתבצע בסביבה מאובטחת ומבודדת. סיסמת הפייסבוק שלך אינה נאספת או נשמרת במערכת שלנו.</DialogDescription>
        <ol className="list-inside list-decimal space-y-2 text-base leading-relaxed">
          <li>{g('לחצי', 'לחץ')} על הכפתור למטה לפתיחת חלון החיבור.</li>
          <li>{g('היכנסי לפייסבוק, התחברי והשלימי את האימות.', 'היכנס לפייסבוק, התחבר והשלם את האימות.')}</li>
          <li>לסריקת הקבוצות {g('הישארי', 'הישאר')} בפרופיל האישי שלך, ולא בדף העסקי. חיבור דף עסקי לפרסום מתבצע בנפרד.</li>
          <li>{g('חזרי', 'חזור')} לכאן לאחר מכן לסיום החיבור.</li>
        </ol>
        {phase !== 'idle' && <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />{phase === 'syncing' ? 'מייבאים את הקבוצות…' : 'ממתינים לאישור החיבור מפייסבוק…'}</p>}
        {(errorMessage || (!prepared.loading && prepared.error)) && <p role="alert" className="text-sm text-destructive">{errorMessage || prepared.error}</p>}
        <Button className="h-auto min-h-12 gap-2 whitespace-normal bg-social-facebook text-base text-social-foreground hover:bg-social-facebook/90" disabled={phase !== 'idle' || prepared.loading} onClick={() => void connect()}>{prepared.loading ? <Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" /> : <ExternalLink className="h-5 w-5 shrink-0" />}{prepared.loading ? 'מכינים את חלון החיבור…' : manualUrl ? 'פתיחת חיבור חדש לפייסבוק' : 'פתח חיבור לפייסבוק בלשונית חדשה'}</Button>
        {prepared.error && phase === 'idle' && <Button variant="outline" disabled={prepared.loading} onClick={() => void prepareUrl()}>ניסיון נוסף</Button>}
        {manualUrl && <>
          <a href={manualUrl} target="_blank" rel="noopener noreferrer" className="text-center text-base font-semibold text-primary underline underline-offset-4">פתיחת חיבור לפייסבוק</a>
          <Button variant="outline" disabled={checkingStatus || phase === 'syncing'} onClick={() => void checkConnection(generation.current, true)}><RefreshCw className={`me-2 h-4 w-4 ${checkingStatus ? 'animate-spin motion-reduce:animate-none' : ''}`} />בדיקת החיבור</Button>
        </>}
      </DialogContent>
    </Dialog>
  </section>;
}
