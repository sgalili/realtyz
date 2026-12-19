import { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { captureRefFromLocation, getStoredRefCode } from '@/lib/referralAttribution';
import { readSignupSource, readPendingLinkClick, clearPendingLinkClick } from '@/lib/signupSource';

const db = supabase as any;

/**
 * Captures ?ref=CODE / /ref/CODE into localStorage + cookie (30 days) and, once a
 * user session exists, attributes the signup once via register_referral().
 */
export function ReferralCapture() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const attributed = useRef<string | null>(null);

  useEffect(() => {
    const code = captureRefFromLocation();
    if (code && /^\/ref\//i.test(location.pathname)) {
      navigate(user ? '/' : '/auth', { replace: true });
    }
  }, [location.pathname, navigate, user]);

  useEffect(() => {
    if (!user?.id) { attributed.current = null; return; }
    if (attributed.current === user.id) return;
    const code = getStoredRefCode();
    if (!code) return;
    attributed.current = user.id;
    void (async () => {
      try {
        const { error } = await db.rpc('register_referral', { _code: code });
        if (error) attributed.current = null;
      } catch {
        attributed.current = null;
      }
    })();
  }, [user?.id]);

  // Where the new account came from: saved once, and only on a fresh account (the server checks both).
  useEffect(() => {
    if (!user?.id) return;
    const done = `toraff_signup_source_sent:${user.id}`;
    try { if (localStorage.getItem(done)) return; } catch { return; }
    const source = readSignupSource() ?? { at: new Date().toISOString() };
    void db.rpc('record_signup_source', { _source: source }).then(({ error }: { error: unknown }) => { if (!error) try { localStorage.setItem(done, '1'); } catch { /* noop */ } });
  }, [user?.id]);

  // A click on our tracked link before this sign in: tied to the account once, so we know how it arrived and what it did next.
  useEffect(() => {
    if (!user?.id) return;
    const click = readPendingLinkClick();
    if (!click) return;
    void db.rpc('claim_link_click', { _click: click }).then(({ error }: { error: unknown }) => { if (!error) clearPendingLinkClick(); });
  }, [user?.id]);

  return null;
}

export default ReferralCapture;
