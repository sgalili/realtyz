import { clearAdminQueryCache } from '@/lib/adminQueryCache';
import { takeTermsSeen } from '@/lib/termsAcceptance';
import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabaseClient';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signOut: async () => {},
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const simulation = usePublicWorkspace();
  if (simulation) return <AuthContext.Provider value={{ user: simulation.user as User, session: null, loading: false, signOut: async () => { window.location.assign('/'); } }}>{children}</AuthContext.Provider>;
  return <LiveAuthProvider>{children}</LiveAuthProvider>;
};

const LiveAuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const apply = (session: Session | null) => {
      try {
        setSession(session);
        // Token refreshes deliver a NEW user object for the SAME account. Keeping
        // the previous reference stops every `useEffect([user])` in the app from
        // re-running (which produced an endless profiles/workspaces refetch loop).
        const nextUser = session?.user ?? null;
        setUser((prev) => (prev && nextUser && prev.id === nextUser.id ? prev : nextUser));
        window.localStorage.setItem('realtyz-authenticated-session', session?.user ? 'true' : 'false');
      } catch {
        /* private-mode storage etc. must never bubble into the auth client */
      } finally {
        setLoading(false);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => { if (event === 'SIGNED_OUT') clearAdminQueryCache(); apply(session); }
    );

    supabase.auth.getSession()
      .then(({ data: { session } }) => apply(session))
      .catch(() => apply(null));

    return () => { try { subscription.unsubscribe(); } catch { /* noop */ } };
  }, []);

  // A brand new account asks for its welcome WhatsApp right away (when set to immediately or one minute), every minute
  // for its first quarter hour until the server says it is done; the five minute run stays as the fallback.
  useEffect(() => {
    if (!user?.created_at) return;
    const age = Date.now() - new Date(user.created_at).getTime();
    if (age > 15 * 60_000) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const kick = async () => {
      if (stopped) return;
      const { data } = await supabase.functions.invoke('welcome-whatsapp', { body: { action: 'kick' } }).catch(() => ({ data: null }));
      if (!stopped && !data?.done && Date.now() - new Date(user.created_at).getTime() < 15 * 60_000) timer = setTimeout(() => void kick(), 60_000);
    };
    timer = setTimeout(() => void kick(), 3_000);
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [user?.id, user?.created_at]);


  // Records the terms version the user saw on the sign in screen (the line under the send code button), once per sign in.
  useEffect(() => {
    if (!user?.id) return;
    const version = takeTermsSeen();
    if (version) void (supabase.rpc as any)('accept_terms', { _version: version }).then(() => undefined, () => undefined);
  }, [user?.id]);

  // Never blocks the UI: release any dialog/menu scroll or pointer lock at once, cap the
  // network call at 2s, and always clear the local session so callers can redirect.
  const signOut = async () => {
    try {
      document.body.style.pointerEvents = '';
      document.body.style.overflow = '';
      document.body.removeAttribute('data-scroll-locked');
      (document.activeElement as HTMLElement | null)?.blur?.();
    } catch { /* noop */ }
    try {
      await Promise.race([
        supabase.auth.signOut(),
        new Promise(resolve => window.setTimeout(resolve, 2000)),
      ]);
    } catch { /* fall through to local cleanup */ }
    finally {
      try { await Promise.race([supabase.auth.signOut({ scope: 'local' }), new Promise(r => window.setTimeout(r, 500))]); } catch { /* noop */ }
      try {
        for (const key of Object.keys(window.localStorage)) if (/^sb-.*-auth-token/.test(key)) window.localStorage.removeItem(key);
        window.localStorage.setItem('realtyz-authenticated-session', 'false');
      } catch { /* noop */ }
      setSession(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
