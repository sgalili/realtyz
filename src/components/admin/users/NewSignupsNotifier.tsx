import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { useNavigate } from '@/lib/router-compat';
import { NEW_SIGNUPS_PATH, readSignupsSeenAt } from '@/lib/adminSignupsSeen';

/** In-app alert for the Super Admin: "N נרשמים חדשים" since the last visit to the users page; a tap opens it. */
export function NewSignupsNotifier() {
  const { user } = useAuth();
  const { isSuperAdmin } = useUserRole();
  const navigate = useNavigate();
  const shown = useRef(0);
  const count = useQuery({
    queryKey: ['admin-new-signups', user?.id],
    enabled: !!user?.id && isSuperAdmin,
    refetchInterval: 120_000,
    queryFn: async () => {
      const since = new Date(readSignupsSeenAt(user!.id)).toISOString();
      const { count, error } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).gt('created_at', since);
      if (error) throw error;
      return count ?? 0;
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
    toast(n === 1 ? 'נרשם משתמש חדש' : `${n} נרשמים חדשים`, {
      id: 'admin-new-signups',
      description: 'מאז הכניסה האחרונה לניהול משתמשים',
      duration: Infinity,
      action: { label: 'צפייה', onClick: () => navigate(NEW_SIGNUPS_PATH) },
    });
  }, [n, navigate]);
  return null;
}
