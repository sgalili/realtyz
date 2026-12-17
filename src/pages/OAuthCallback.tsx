import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { googleOAuthRedirectUri, returnOriginFromOAuthState, storePendingOAuth } from '@/lib/oauthRedirect';
import { isOAuthPopup, notifyOAuthOpener } from '@/lib/oauthPopupBridge';
import { Button } from '@/components/ui/button';
import { FullPageLoading } from '@/components/ui/full-page-loading';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { friendlyGoogleError } from '@/lib/googleApiErrors';
import { readEdgeError } from '@/lib/edgeError';
import { startMetaPageConnect } from '@/lib/facebookPageConnect';

/**
 * Full-page OAuth landing page for Facebook / Google.
 *
 * There is NO popup and NO postMessage handshake any more: the provider
 * redirects the main window here with `?code=...&state=platform:nonce` (or an
 * implicit `#access_token=...` when the user just confirms an existing grant),
 * the code is exchanged for a page binding right here in the app context, and
 * the user is then redirected back to the connections screen with an explicit
 * success/error state in the query string.
 */
/** Page-binding logins are exchanged here; other flows stash and hand back. */
const FACEBOOK_PAGE_STATE_PREFIX = 'facebook_page';
const CONNECTIONS_PATH = '/profile?tab=connections';
/**
 * Ceiling for the server-side exchange. It must stay ABOVE the edge function's
 * own 8s budget, otherwise the client timer fires first and masks the real
 * Facebook reason (empty Page list, reused code) behind a generic timeout.
 */
const EXCHANGE_TIMEOUT_MS = 15_000;
/** Absolute ceiling for the whole callback: never sit on the loader. */

/** Google states we can exchange right here in the callback. */
const GOOGLE_STATE_PREFIXES = ['gmail', 'google_calendar', 'youtube', 'google_drive', 'google_all'] as const;

/**
 * A Facebook authorization code can be exchanged exactly once. The marker is
 * written to sessionStorage BEFORE the request leaves the browser, so a reload,
 * a StrictMode remount or a second tab can never re-send the same grant and
 * trigger `code 100 / subcode 36009`.
 */
const CONSUMED_KEY_PREFIX = 'realtyz-oauth-consumed:';
function grantKey(raw: string) {
  return `${CONSUMED_KEY_PREFIX}${raw.slice(0, 64)}`;
}
function isGrantConsumed(raw: string): boolean {
  try { return !!window.sessionStorage.getItem(grantKey(raw)); } catch { return false; }
}
function markGrantConsumed(raw: string) {
  try { window.sessionStorage.setItem(grantKey(raw), String(Date.now())); } catch { /* private mode */ }
}

/**
 * In-memory de-dupe for the CURRENT page load. A StrictMode remount (or any
 * second render of this screen) must reuse the very same exchange promise
 * instead of being told the code was already used — otherwise the flow dies
 * before `/me/accounts` is read and the Page is never saved.
 */
let inFlightGrant: string | null = null;
let inFlightExchange: Promise<any> | null = null;

type OAuthError = {
  title: string;
  detail: string | null;
  /** Plain-Hebrew guidance shown above the technical line. */
  hint?: string | null;
  /** The verbatim exception / server message, printed bold on the screen. */
  raw?: string | null;
  /** Google Cloud Console link that fixes a disabled API. */
  enableUrl?: string | null;
  /** Primary recovery action label, e.g. back to Facebook's Page picker. */
  actionLabel?: string | null;
  /** True when the only way forward is a brand-new Facebook login. */
  restartLogin?: boolean;
} | null;

/**
 * Render-crash safety net: if the callback UI itself throws while rendering,
 * the user still sees a bold fallback with the EXACT exception message —
 * never a blank white page.
 */
class CallbackCrashBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[oauth-callback] render crash', error, info.componentStack?.slice(0, 1000));
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div dir="rtl" className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
        <div className="text-center space-y-4 max-w-md w-full" role="alert">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="text-lg font-bold text-destructive">שגיאת דפדפן במסך האימות</h1>
          <div
            dir="ltr"
            className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-left text-sm font-mono font-bold break-all text-destructive"
          >
            {String(this.state.error?.message ?? this.state.error)}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onClick={() => window.location.reload()}>נסה שוב</Button>
            <Button variant="outline" onClick={() => window.location.replace('/profile?tab=connections')}>
              חזרה למערכת
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (v) => { window.clearTimeout(timer); resolve(v); },
      (e) => { window.clearTimeout(timer); reject(e); },
    );
  });
}

/**
 * Ends the callback: when we were opened in a popup / separate tab, hand the
 * result to the original app window and close. Otherwise (or if closing was
 * blocked) redirect this window to the connections screen.
 */
function finish(
  path: string,
  result: { ok: boolean; name?: string | null; reason?: string | null; provider?: string },
  onCloseBlocked?: () => void,
) {
  if (isOAuthPopup()) {
    notifyOAuthOpener({ provider: result.provider ?? 'facebook_page', ...result });
    // If the browser refused to close the window, fall back to a redirect so
    // the user never stares at a spinner.
    window.setTimeout(() => {
      if (!window.closed) {
        if (onCloseBlocked) onCloseBlocked();
        else window.location.replace(path);
      }
    }, 800);
    return;
  }
  window.location.replace(path);
}

export default function OAuthCallback() {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<OAuthError>(null);
  const [success, setSuccess] = useState(false);
  const [message, setMessage] = useState('מסיים אימות...');
  const exchangeDoneRef = useRef(false);
  const exchangeStartedRef = useRef(false);
  const [restarting, setRestarting] = useState(false);

  const returnToApp = () => {
    window.location.replace(CONNECTIONS_PATH);
  };

  // Last-resort page capture: any window error or unhandled promise rejection
  // during the OAuth redirect must land ON THE SCREEN with its exact message —
  // never disappear into the console as a silent crash.
  useEffect(() => {
    const show = (err: unknown) => {
      const text = err instanceof Error ? err.message : String(err ?? 'unknown');
      console.error('[oauth-callback] uncaught page error', err);
      setIsLoading(false);
      setError((prev) => prev ?? {
        title: 'שגיאת דפדפן במהלך האימות',
        detail: text,
        hint: 'אירעה שגיאה לא צפויה בדפדפן. ההודעה המדויקת מוצגת למטה.',
        raw: text,
      });
    };
    const onError = (e: ErrorEvent) => show(e.error ?? e.message);
    const onRejection = (e: PromiseRejectionEvent) => show(e.reason);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  /**
   * Starts a brand-new Facebook login (fresh code + the Page-selection step),
   * which is the only valid recovery from a used code or an empty Page list.
   */
  const restartFacebookLogin = async () => {
    setRestarting(true);
    try {
      const url = await startMetaPageConnect();
      window.location.replace(url);
    } catch (e: any) {
      console.error('[oauth-callback] restart login failed', e);
      setRestarting(false);
      setError((prev) => ({
        title: prev?.title ?? 'החיבור לפייסבוק נכשל',
        detail: String(e?.message ?? e),
        hint: 'לא ניתן להתחיל חיבור חדש כרגע. אפשר לחזור למערכת ולנסות מההגדרות.',
      }));
    }
  };

  // No artificial timeout: the UI waits passively for the real OAuth
  // redirect / server response. The edge function caps its own Graph calls
  // and always returns a definitive success or error.

  // Token exchange logic. Completely separate from the UI safety timer.
  useEffect(() => {
    // State updates must never restart a one-time authorization-code exchange.
    // The module-level promise below additionally covers React development
    // remounts, where component refs are intentionally recreated.
    if (exchangeStartedRef.current) return;
    exchangeStartedRef.current = true;
    let cancelled = false;

    const run = async () => {
      try {
      const search = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const pick = (key: string) => search.get(key) ?? hash.get(key);

      const code = pick('code');
      const accessToken = pick('access_token') ?? pick('long_lived_token');
      const state = pick('state') ?? '';
      const providerError = pick('error') ?? pick('error_code');
      const errorDescription = pick('error_description') ?? pick('error_message');
      const returnOrigin = returnOriginFromOAuthState(state);
      // Exactly the URI Meta returned to — the exchange requires byte-for-byte
      // equality with the URI used to start the login.
      const redirectUri = pick('_oauth_redirect_uri') || `${window.location.origin}/oauth/callback`;
      // Some provider round-trips (implicit re-confirm, custom-domain hops)
      // drop `state`. Treat a bare grant that came from Facebook as the page
      // flow so the exchange still happens instead of silently stashing.
      const isFacebook =
        state.startsWith(FACEBOOK_PAGE_STATE_PREFIX) ||
        (!state && !!(code || accessToken) && /facebook\.com/i.test(document.referrer || ''));
      const backPath =
        state.startsWith('facebook') || GOOGLE_STATE_PREFIXES.some((p) => state.startsWith(p))
          ? CONNECTIONS_PATH
          : '/profile';

      // Meta may require a canonical whitelisted callback. Bounce from there to
      // the origin that initiated login before touching anything else, so the
      // preview / custom-domain session stays intact.
      if (returnOrigin && returnOrigin !== window.location.origin) {
        const forward = new URLSearchParams(search);
        if (code) forward.set('code', code);
        if (accessToken) forward.set('access_token', accessToken);
        if (state) forward.set('state', state);
        forward.set('_oauth_redirect_uri', redirectUri);
        window.location.replace(`${returnOrigin}/oauth/callback?${forward.toString()}`);
        return;
      }

      const hasGrant = !!(code || accessToken);
      const googlePlatform = GOOGLE_STATE_PREFIXES.find((p) => state.startsWith(p)) ?? null;

      // The provider refused, the user cancelled, or nothing usable arrived.
      if (providerError || !hasGrant) {
        const reason = errorDescription || providerError || 'הספק לא החזיר קוד אימות. נסה להתחבר שוב.';
        if (isFacebook) {
          console.error('[oauth-callback] facebook provider rejected callback', { providerError, reason });
          setIsLoading(false);
          setError({
            title: 'החיבור לפייסבוק לא אושר',
            detail: reason,
            hint: 'אפשר לנסות שוב או לחזור למערכת.',
          });
          return;
        }
        if (googlePlatform) {
          if (!cancelled) {
            const friendly = friendlyGoogleError(reason, googlePlatform);
            setIsLoading(false);
            setError({
              title: friendly.title,
              detail: friendly.raw,
              hint: friendly.message,
              enableUrl: friendly.enableUrl,
            });
          }
          return;
        }
        storePendingOAuth({
          code,
          accessToken,
          state,
          error: providerError || 'missing_code',
          errorDescription: reason,
          redirectUri: googleOAuthRedirectUri(),
        });
        finish(backPath, { ok: false, reason, provider: googlePlatform ?? 'oauth' });
        return;
      }

      // Google (Gmail / Calendar): exchange the code right here so the flow
      // completes even when the card never remounts, then close / redirect.
      if (googlePlatform && code) {
        setMessage('שומר את חיבור Google...');
        try {
          const { data, error: fnError } = await withTimeout(
            supabase.functions.invoke('google-oauth-exchange', {
              body: { platform: googlePlatform, code, redirect_uri: redirectUri },
            }),
            EXCHANGE_TIMEOUT_MS,
            'החיבור ל-Google לא הושלם בזמן. נסה שוב.',
          );
          if (fnError) {
            const real = await readEdgeError(fnError, 'exchange_failed');
            console.error('[oauth-callback] google exchange transport error', {
              platform: googlePlatform, redirectUri, real,
            });
            throw new Error(real);
          }
          const payload = (data as any) ?? {};
          if (payload.error || payload.ok === false) {
            console.error('[oauth-callback] google exchange rejected by server', {
              platform: googlePlatform,
              redirectUri,
              code: payload.code,
              stage: payload.stage,
              google_status: payload.google_status,
              redirect_uri_used: payload.redirect_uri_used,
              error: payload.error,
            });
            throw new Error(String(payload.error || 'exchange_failed'));
          }
          if (payload.workspace_owner_id) {
            console.info('[oauth-callback] google connection stored', {
              platform: googlePlatform,
              workspace_owner_id: payload.workspace_owner_id,
              platforms_synced: payload.platforms_synced,
            });
          }
          if (cancelled || exchangeDoneRef.current) return;
          exchangeDoneRef.current = true;
          const email = String(payload?.identity?.email ?? '');
          // Clear the post-sign-in auto-link flag so we don't loop.
          try { window.sessionStorage.removeItem('realtyz-google-services-pending'); } catch { /* */ }
          finish(
            `${CONNECTIONS_PATH}&google=connected${email ? `&google_account=${encodeURIComponent(email)}` : ''}`,
            { ok: true, name: email || null, provider: googlePlatform },
            () => {
              if (cancelled || exchangeDoneRef.current) return;
              setIsLoading(false);
              setSuccess(true);
              setMessage('החיבור הושלם בהצלחה.');
            },
          );
        } catch (e: any) {
          if (cancelled) return;
          // Clear the auto-link flag on failure so the user isn't trapped in a loop.
          try { window.sessionStorage.removeItem('realtyz-google-services-pending'); } catch { /* */ }
          const reason = String(e?.message ?? 'unknown');
          const friendly = friendlyGoogleError(reason, googlePlatform);
          console.error('[oauth] google exchange failed', reason);
          // Never leave the user on a spinner: hand them straight back to the
          // connections screen, which shows the failure as a toast.
          finish(
            `${CONNECTIONS_PATH}&google=error&google_reason=${encodeURIComponent(friendly.message || reason)}`,
            { ok: false, reason, provider: googlePlatform },
            () => {
              setIsLoading(false);
              setError({
                title: friendly.title,
                detail: friendly.raw,
                hint: friendly.message,
                enableUrl: friendly.enableUrl,
              });
            },
          );
        }
        return;
      }

      // Personal-profile / other providers keep the stash-and-return contract:
      // their own card performs the exchange after the redirect.
      if (!isFacebook) {
        storePendingOAuth({ code, accessToken, state, error: null, errorDescription: null, redirectUri });
        finish(backPath, { ok: true, provider: state.split(':')[0] || 'oauth' });
        return;
      }

      // A grant is exchanged exactly once. Within this page load the in-flight
      // promise is reused (StrictMode remounts, re-renders), so the flow always
      // reaches `/me/accounts` and the Page save. Only a NEW page load on an
      // already-exchanged code hits the "code used" card.
      const grantId = state || String(code || accessToken);
      if (isGrantConsumed(grantId) && inFlightGrant !== grantId) {
        console.warn('[oauth-callback] grant already exchanged in this session', { state });
        setIsLoading(false);
        setError({
          title: 'קוד ההתחברות של פייסבוק כבר נוצל',
          detail: 'authorization code already exchanged (Facebook allows a single use per code)',
          hint: 'זהו קוד חד-פעמי. יש להתחיל חיבור חדש לפייסבוק.',
          actionLabel: 'התחברות מחדש לפייסבוק',
          restartLogin: true,
        });
        return;
      }

      setMessage('שומר את חיבור עמוד הפייסבוק...');
      try {
        if (inFlightGrant !== grantId || !inFlightExchange) {
          inFlightGrant = grantId;
          markGrantConsumed(grantId);
          inFlightExchange = supabase.functions.invoke('meta-page-connect', {
            body: {
              action: 'exchange',
              code: code ?? undefined,
              user_access_token: accessToken ?? undefined,
              redirect_uri: redirectUri,
              state,
            },
          });
        }
        // No arbitrary frontend timeout: the edge function caps every Graph call
        // at 8s and always answers, so we await its real response and surface the
        // exact error body instead of a generic "timed out" message.
        const { data, error: fnError } = await inFlightExchange;
        if (fnError) {
          // Non-2xx responses hide the JSON body behind error.context — read it
          // so the screen shows Facebook's real reason, not "non-2xx status code".
          let raw = String(fnError.message ?? fnError);
          try {
            const ctx: any = (fnError as any)?.context;
            const body = ctx && typeof ctx.json === 'function' ? await ctx.json() : null;
            if (body) {
              const parts = [body.error, body.fb_message, body.error_detail?.message, body.fb_raw]
                .filter((p: any) => typeof p === 'string' && p.trim());
              if (parts.length) raw = Array.from(new Set(parts)).join(' — ');
              console.error('[oauth-callback] facebook exchange transport error body', body);
            }
          } catch { /* keep transport message */ }
          throw new Error(raw);
        }
        const payload = (data as any) ?? {};
        if (payload.error) {
          // Surface Facebook's own wording (message / code / fbtrace_id / HTTP
          // status / verbatim body) instead of a generic failure sentence.
          const d = payload.error_detail ?? {};
          const parts = [String(payload.error)];
          if (d.message && !String(payload.error).includes(String(d.message))) parts.push(String(d.message));
          if (d.user_title) parts.push(String(d.user_title));
          if (d.user_msg) parts.push(String(d.user_msg));
          if (d.code) parts.push(`code ${d.code}${d.subcode ? `/${d.subcode}` : ''}`);
          if (d.trace) parts.push(`trace ${d.trace}`);
          if (payload.http_status) parts.push(`HTTP ${payload.http_status}`);
          if (payload.stage) parts.push(`stage ${payload.stage}`);
          console.error('[oauth-callback] facebook exchange failed', {
            payload,
            fb_raw: payload.fb_raw ?? null,
            http_status: payload.http_status ?? null,
          });
          if (cancelled || exchangeDoneRef.current) return;
          exchangeDoneRef.current = true;
          setIsLoading(false);
          // `/me/accounts` came back `{"data":[]}`: the login succeeded but no
          // Page was approved. Send the user back to the Page-selection step.
          if (payload.no_pages_selected) {
            setError({
              title: 'לא נבחר עמוד פייסבוק',
              detail: parts.join(' · '),
              hint: 'ההתחברות הצליחה, אבל לא אושר אף עמוד. חוזרים למסך ההרשאות של פייסבוק — יש לבחור את העמוד ולסמן "אישור".',
              actionLabel: 'בחירת עמוד בפייסבוק',
              restartLogin: true,
            });
            return;
          }
          if (payload.stage === 'code_reused' || Number(d.subcode) === 36009) {
            setError({
              title: 'קוד ההתחברות של פייסבוק כבר נוצל',
              detail: parts.join(' · '),
              hint: 'זהו קוד חד-פעמי. יש להתחיל חיבור חדש לפייסבוק.',
              actionLabel: 'התחברות מחדש לפייסבוק',
              restartLogin: true,
            });
            return;
          }
          setError({
            title: 'החיבור לפייסבוק נכשל',
            detail: parts.join(' · '),
            hint: String(payload.error),
            actionLabel: payload.restart_basic || payload.retry_basic ? 'התחברות מחדש לפייסבוק' : null,
            restartLogin: !!(payload.restart_login || payload.retry_basic),
          });
          return;
        }
        // Automatic page selection failed — hand off to the picker in the card
        // instead of aborting the connection (the user token is already saved).
        if (payload.needs_page_selection) {
          if (exchangeDoneRef.current) return;
          exchangeDoneRef.current = true;
          finish(`${CONNECTIONS_PATH}&fb=choose`, { ok: false, reason: 'needs_page_selection' });
          return;
        }
        const pageName = String((data as any)?.page?.name ?? '');
        if (cancelled || exchangeDoneRef.current) return;
        exchangeDoneRef.current = true;
        // Best-effort group import so the publishing targets list is populated.
        void supabase.functions.invoke('fb-groups-import', { body: {} }).catch(() => undefined);
        finish(
          `${CONNECTIONS_PATH}&fb=choose${pageName ? `&fb_page=${encodeURIComponent(pageName)}` : ''}`,
          { ok: true, name: pageName || null },
        );
      } catch (e: any) {
        if (cancelled || exchangeDoneRef.current) return;
        const reason = String(e?.message ?? 'unknown');
        console.error('[oauth-callback] facebook callback failed', e);
        setIsLoading(false);
        setError({
          title: 'החיבור לפייסבוק נכשל',
          detail: reason,
          hint: 'לא ניתן היה להשלים את החיבור. אפשר לנסות שוב או לחזור למערכת.',
          raw: reason,
        });
      }
      } catch (e: any) {
        if (cancelled || exchangeDoneRef.current) return;
        const reason = String(e?.message ?? e ?? 'unknown');
        console.error('[oauth-callback] callback failed', e);
        setIsLoading(false);
        setError({
          title: 'החיבור לא הושלם',
          detail: reason,
          hint: 'אירעה שגיאה במהלך האימות. אפשר לנסות שוב או לחזור למערכת.',
          raw: reason,
        });
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  // Only a real failure shows the error state. A slow exchange keeps spinning.
  const showFallback = !!error;

  return (
    <CallbackCrashBoundary>
    <div dir="rtl" className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
      <div className="text-center space-y-4 max-w-md w-full">
        {isLoading && !showFallback && (
          <FullPageLoading />
        )}
        {showFallback && (
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
        )}
        {success && !showFallback && (
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
            <span className="text-lg">✓</span>
          </div>
        )}
        <h1 className="text-lg font-semibold">
          {showFallback
            ? error?.title || 'החיבור לא הושלם'
            : success
              ? 'החיבור הושלם'
              : 'מסיים אימות...'}
        </h1>
        <p className="text-sm text-muted-foreground break-words">
          {showFallback
            ? error?.hint || error?.detail || 'ניתן לחזור למערכת ולנסות שוב.'
            : message}
        </p>

        {error?.enableUrl && (
          <a
            href={error.enableUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 text-sm font-medium text-primary underline underline-offset-4"
          >
            <ExternalLink className="h-4 w-4" />
            פתיחת הקונסולה של Google להפעלת ה-API
          </a>
        )}
        {error?.hint && error?.detail && (
          <details className="text-right">
            <summary className="cursor-pointer text-xs text-muted-foreground">פרטים טכניים</summary>
            <div
              dir="ltr"
              className="mt-2 rounded-md bg-muted p-3 text-left text-xs font-mono break-all text-muted-foreground"
            >
              {error.detail}
            </div>
          </details>
        )}
        {!error?.hint && error?.detail && (
          <div
            dir="ltr"
            className="rounded-md bg-muted p-3 text-left text-xs font-mono break-all text-muted-foreground"
          >
            {error.detail}
          </div>
        )}
        {error?.raw && (
          <div
            dir="ltr"
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-left text-sm font-mono font-bold break-all text-destructive"
          >
            {error.raw}
          </div>
        )}
        {showFallback && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {error?.restartLogin ? (
              <Button onClick={() => void restartFacebookLogin()} disabled={restarting} variant="default">
                {restarting ? 'פותח את פייסבוק...' : error?.actionLabel || 'התחברות מחדש לפייסבוק'}
              </Button>
            ) : (
              <Button onClick={() => window.location.reload()} variant="default">
                נסה שוב
              </Button>
            )}
            <Button onClick={returnToApp} variant="outline">
              חזרה למערכת
            </Button>
          </div>
        )}
      </div>
    </div>
    </CallbackCrashBoundary>
  );
}
