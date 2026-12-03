import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { writeAppMode } from '@/hooks/useAppMode';
import { usePublicWorkspace, switchPublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { readAllPages } from '@/lib/readAllPages';
import { isTransientReadError, withReadRetry } from '@/lib/readResilience';

export type Workspace = {
  workspace_owner_id: string;
  user_id: string;
  role: string;
  workspace_name: string;
  workspace_logo_url: string | null;
  /** Square office logo (white-label square, then the stored membership logo). */
  workspace_logo_square_url?: string | null;
  /** Rectangular (landscape) office logo. */
  workspace_logo_landscape_url?: string | null;
  account_type: string | null;
  last_accessed_at: string | null;
  owner_full_name: string | null;
  owner_email: string | null;
  owner_avatar_url: string | null;
  /** Owner mobile — only returned to the owner themselves or a super admin. */
  owner_phone?: string | null;
  /** True when the workspace carries real office/company/agency branding. */
  is_office?: boolean;
  is_self: boolean;
};

type WorkspaceContextType = {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  activeWorkspace: Workspace | null;
  setActiveWorkspace: (ownerId: string) => Promise<void>;
  refresh: () => Promise<void>;
  loading: boolean;
  mustChoose: boolean;
  selectorOpen: boolean;
  openSelector: () => void;
  closeSelector: () => void;
};

const STORAGE_KEY = 'realtyz-active-workspace';
const workspaceStorageKey = (userId: string) => `${STORAGE_KEY}:${userId}`;
const workspaceListCacheKey = (userId: string) => `realtyz-workspaces-cache:${userId}`;
const workspaceLastActiveKey = (userId: string) => `${STORAGE_KEY}:${userId}:last`;

function dedupeWorkspaces(rows: Workspace[], currentUserId?: string): Workspace[] {
  const byOwner = new Map<string, Workspace>();

  for (const workspace of rows) {
    const previous = byOwner.get(workspace.workspace_owner_id);
    if (!previous) {
      byOwner.set(workspace.workspace_owner_id, workspace);
      continue;
    }

    const workspaceIsCurrentUser = workspace.user_id === currentUserId;
    const previousIsCurrentUser = previous.user_id === currentUserId;
    const workspaceAccessedAt = workspace.last_accessed_at ? Date.parse(workspace.last_accessed_at) : 0;
    const previousAccessedAt = previous.last_accessed_at ? Date.parse(previous.last_accessed_at) : 0;

    if (
      (workspaceIsCurrentUser && !previousIsCurrentUser)
      || (workspaceIsCurrentUser === previousIsCurrentUser && workspaceAccessedAt > previousAccessedAt)
    ) {
      byOwner.set(workspace.workspace_owner_id, workspace);
    }
  }

  return Array.from(byOwner.values());
}

/**
 * Workspaces (name + logo) are cached locally so the sidebar/header brand
 * paints on the FIRST frame after a refresh instead of flashing the default
 * TORAFF logo for ~2s while get_my_workspaces() round-trips.
 */
function readWorkspaceCache(userId: string | null): { list: Workspace[]; activeId: string | null } {
  if (!userId) return { list: [], activeId: null };
  try {
    const list = JSON.parse(localStorage.getItem(workspaceListCacheKey(userId)) ?? '[]') as Workspace[];
    const activeId = localStorage.getItem(workspaceLastActiveKey(userId));
    return { list: Array.isArray(list) ? dedupeWorkspaces(list) : [], activeId: activeId || null };
  } catch {
    return { list: [], activeId: null };
  }
}

function writeWorkspaceCache(userId: string, list: Workspace[], activeId: string | null) {
  try {
    localStorage.setItem(workspaceListCacheKey(userId), JSON.stringify(list));
    if (activeId) localStorage.setItem(workspaceLastActiveKey(userId), activeId);
  } catch { /* storage unavailable */ }
}


const WorkspaceContext = createContext<WorkspaceContextType>({
  workspaces: [],
  activeWorkspaceId: null,
  activeWorkspace: null,
  setActiveWorkspace: async () => {},
  refresh: async () => {},
  loading: true,
  mustChoose: false,
  selectorOpen: false,
  openSelector: () => {},
  closeSelector: () => {},
});

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const simulation = usePublicWorkspace();
  const [selectorOpen, setSelectorOpen] = useState(false);
  if (simulation) return <WorkspaceContext.Provider value={{ workspaces: simulation.workspaces, activeWorkspaceId: simulation.owner, activeWorkspace: simulation.workspaces.find(w => w.workspace_owner_id === simulation.owner) ?? null, setActiveWorkspace: async owner => switchPublicWorkspace(owner), refresh: async () => {}, loading: false, mustChoose: false, selectorOpen, openSelector: () => setSelectorOpen(true), closeSelector: () => setSelectorOpen(false) }}>{children}</WorkspaceContext.Provider>;
  return <LiveWorkspaceProvider>{children}</LiveWorkspaceProvider>;
}

function LiveWorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // Disk branding is not proof of membership. Only live, same-session reads can be reused.
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const initializedUserRef = useRef<string | null>(null);
  const currentUserRef = useRef(user?.id ?? null);
  currentUserRef.current = user?.id ?? null;
  const requestVersion = useRef(0);
  const validatedUser = useRef<string | null>(null);
  const validatedOwner = useRef<string | null>(null);


  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    const accountId = user?.id ?? null;
    const current = () => version === requestVersion.current && accountId === currentUserRef.current;
    if (!user) {
      validatedUser.current = null;
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setLoading(false);
      return;
    }
    const background = validatedUser.current === accountId;
    if (!background) {
      validatedUser.current = null;
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setLoading(true);
    }
    try {
      // Never wait forever on a stalled backend: the loading screen must always resolve.
      const [{ data, error }, { data: profile }] = await withReadRetry(async () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const controller = new AbortController();
        return await Promise.race([
        Promise.all([
          readAllPages((from, to) => supabase.rpc('get_my_workspaces').order('workspace_owner_id').order('user_id').range(from, to).abortSignal(controller.signal)).then(data => ({ data, error: null })),
          supabase.from('profiles').select('active_workspace_owner_id').eq('id', user.id).abortSignal(controller.signal).maybeSingle().then(result => { if (result.error) throw Object.assign(result.error, { status: result.status }); return result; }),
        ]),
        new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('workspace_bootstrap_timeout')); }, 15_000); }),
      ]).finally(() => clearTimeout(timer));
      });
      if (!current()) return;
      if (error) throw error;
      const rows = dedupeWorkspaces((data ?? []) as Workspace[], user.id).sort((a, b) =>
        Number(b.workspace_owner_id === user.id) - Number(a.workspace_owner_id === user.id)
        || (b.last_accessed_at ? Date.parse(b.last_accessed_at) : 0) - (a.last_accessed_at ? Date.parse(a.last_accessed_at) : 0));
      setWorkspaces(rows);

      const stored = window.localStorage.getItem(workspaceStorageKey(user.id));
      const validStored = stored && rows.some((r) => r.workspace_owner_id === stored) ? stored : null;
      const profileActive = (profile as any)?.active_workspace_owner_id as string | null | undefined;
      const validProfileActive = profileActive && rows.some((r) => r.workspace_owner_id === profileActive)
        ? profileActive
        : null;
      const fallback = rows.find((r) => r.is_self)?.workspace_owner_id ?? rows[0]?.workspace_owner_id ?? user.id;
      // Trust the server selection only after proving the signed-in member can
      // access it. This preserves invited tenant assignments without accepting
      // stale or foreign workspace ids.
      const nextActive = validProfileActive ?? validStored ?? fallback;
      if (background && validatedOwner.current !== nextActive) {
        setLoading(true);
        validatedUser.current = null;
        await queryClient.cancelQueries();
        queryClient.clear();
      }
      if (profileActive !== nextActive) {
        const { error: switchError } = await supabase.rpc('set_active_workspace', { _owner: nextActive });
        if (!current()) return;
        if (switchError) throw switchError;
      }
      setActiveWorkspaceId(nextActive);
      validatedUser.current = accountId;
      validatedOwner.current = nextActive;
      if (nextActive) {
        window.localStorage.setItem(workspaceStorageKey(user.id), nextActive);
      }
      writeWorkspaceCache(user.id, rows, nextActive);
    } catch (err) {
      if (!current()) return;
      if (background && validatedUser.current === accountId && isTransientReadError(err)) return;
      // Cached branding never authorizes a tenant after membership validation fails.
      validatedUser.current = null;
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      queryClient.clear();
    } finally {
      if (current()) setLoading(false);
    }
    // Keyed by the user id only: a refreshed session object must never retrigger
    // the whole workspace fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);


  useEffect(() => {
    const userId = user?.id ?? null;
    if (!userId) {
      initializedUserRef.current = null;
      void refresh();
      return;
    }
    // Auth token refreshes and parent renders must not repeat the profile and
    // workspace initialization queries for the same signed-in account.
    if (initializedUserRef.current === userId) return;
    initializedUserRef.current = userId;
    void refresh();
  }, [user?.id, refresh]);

  // The "reconnect your social networks" toast was removed by request — it
  // fired on public/affiliate screens where the connection check isn't useful.

  const setActiveWorkspace = useCallback(async (ownerId: string) => {
    if (!user) return;
    const accountId = user.id;
    const version = ++requestVersion.current;
    setLoading(true);
    await queryClient.cancelQueries();
    // Change the server-side workspace first. Refetching before this completes
    // can briefly return rows from the previous tenant under the new UI label.
    const { error } = await supabase.rpc('set_active_workspace', { _owner: ownerId });
    if (version !== requestVersion.current || accountId !== currentUserRef.current) return;
    if (error) {
      setLoading(false);
      toast.error('לא ניתן לעבור למרחב העבודה שנבחר');
      throw error;
    }

    queryClient.clear();
    setActiveWorkspaceId(ownerId);
    validatedOwner.current = ownerId;
    setLoading(false);
    window.localStorage.setItem(workspaceStorageKey(user.id), ownerId);
    writeWorkspaceCache(user.id, workspaces, ownerId);

    // Reset only the display preference; destination roles determine core identity.
    writeAppMode('broker', user.id);

    // Remove old tenant results before any observer can repaint, then refetch
    // active screens and sidebar counters against the newly committed scope.
    try {
      queryClient.removeQueries();
      // Mounted observers are re-created after removal; invalidation schedules
      // their reads while preserving a fully empty cache during the handoff.
      await queryClient.invalidateQueries({ refetchType: 'active' });
    } catch { /* non-fatal */ }

    // Every screen listening for a tenant change repaints from scratch.
    window.dispatchEvent(new CustomEvent('realtyz:workspace-changed', { detail: { ownerId } }));
  }, [user, workspaces, queryClient]);


  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.workspace_owner_id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId],
  );

  const mustChoose = useMemo(() => {
    if (loading || !user) return false;
    if (workspaces.length <= 1) return false;
    return !window.localStorage.getItem(workspaceStorageKey(user.id));
  }, [workspaces, loading, user]);

  // Auto-open selector when login leaves the user with no active workspace and multiple options.
  useEffect(() => {
    if (mustChoose) setSelectorOpen(true);
  }, [mustChoose]);

  const openSelector = useCallback(() => setSelectorOpen(true), []);
  const closeSelector = useCallback(() => setSelectorOpen(false), []);
  const value = useMemo<WorkspaceContextType>(() => ({
    workspaces: initializedUserRef.current === user?.id && !loading ? workspaces : [],
    activeWorkspaceId: initializedUserRef.current === user?.id && !loading ? activeWorkspaceId : null,
    activeWorkspace: initializedUserRef.current === user?.id && !loading ? activeWorkspace : null,
    setActiveWorkspace,
    refresh,
    loading,
    mustChoose,
    selectorOpen,
    openSelector,
    closeSelector,
  }), [workspaces, activeWorkspaceId, activeWorkspace, setActiveWorkspace, refresh, loading, mustChoose, selectorOpen, openSelector, closeSelector, user?.id]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export const useWorkspace = () => useContext(WorkspaceContext);

/** Tenant reads wait for the server-validated selection; never fall back to the caller. */
export function useActiveWorkspaceOwnerId(): string | null {
  const { activeWorkspaceId } = useWorkspace();
  return activeWorkspaceId;
}
