import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { readAllPages } from '@/lib/readAllPages';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { useNavigate } from '@/lib/router-compat';
import { NEW_SIGNUPS_PATH, readSignupsSeenAt } from '@/lib/adminSignupsSeen';

/** In-app alert for the Super Admin: "N נרשמים חדשים" since the last visit to the users page; a tap opens it. */
const toastedKey = (id: string) => `toraff-admin-signups-toasted:${id}`;
function readToastedAt(id: string) { try { return Number(window.localStorage.getItem(toastedKey(id))) || 0; } catch { return 0; } }
function markToasted(id: string | undefined) { if (!id) return; try { window.localStorage.setItem(toastedKey(id), String(Date.now())); } catch { /* private mode */ } }

export function NewSignupsNotifier() {
  const { user } = useAuth();
  const { isSuperAdmin } = useUserRole();
  const navigate = useNavigate();
  const shown = useRef(0);
  const count = useQuery({
    queryKey: ['admin-new-signups', user?.id],
    enabled: !!user?.id && isSuperAdmin,
    refetchInterval: 600_000,
    queryFn: async () => {
      // Only people who signed up by themselves (the "חדשים" tab), since the last alert or visit; accounts we opened for imported brokers wait in their own tab.
      const since = new Date(Math.max(readSignupsSeenAt(user!.id), readToastedAt(user!.id))).toISOString();
      const { count, error } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).gt('created_at', since).or('created_by_super_admin.is.null,created_by_super_admin.eq.false');
      if (error) throw error;
      // Brokers whose account we opened and who signed in since then: they also join the working tabs.
      let joined = 0;
      try {
        const activity = await readAllPages<{ user_id: string; last_sign_in_at: string | null }>((from, to) => (supabase.rpc as any)('super_admin_users_last_activity').order('user_id').range(from, to), 1000);
        const fresh = activity.filter(r => r.last_sign_in_at && r.last_sign_in_at > since).map(r => r.user_id);
        for (let i = 0; i < fresh.length; i += 300) {
          const { count: c } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).in('id', fresh.slice(i, i + 300)).eq('created_by_super_admin', true).lte('created_at', since);
          joined += c ?? 0;
        }
      } catch { /* the signups alone still count */ }
      return (count ?? 0) + joined;
    },
  });
  useEffect(() => {
    const reset = () => { shown.current = 0; toast.dismiss('admin-new-signups'); void count.refetch(); };
    window.addEventListener('admin-signups:seen', reset);
    return () => window.removeEventListener('admin-signups:seen', reset);
  }, [count]);
  const n = count.data ?? 0;
  useEffect(() => {
    if (!n || n <= shown.current || window.location.search.includes('section=users')) return;
    shown.current = n;
    // Shown once: the next entry counts only people who joined after this alert.
    markToasted(user?.id);
    toast(n === 1 ? 'מצטרף חדש אחד' : `${n} מצטרפים חדשים`, {
      id: 'admin-new-signups',
      description: 'נרשמו או נכנסו לראשונה מאז ההתראה הקודמת',
      duration: 8000,
      action: { label: 'צפייה', onClick: () => navigate(NEW_SIGNUPS_PATH) },
    });
  }, [n, navigate, user?.id]);
  return null;
}
