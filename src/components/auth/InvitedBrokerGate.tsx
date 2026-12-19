import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from '@/lib/router-compat';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { FullPageLoading as RealtyzLoader } from '@/components/ui/full-page-loading';

import { BROKER_HOME } from '@/lib/brokerHome';

const RoleChoiceStep = lazy(() => import('@/components/auth/RoleChoiceStep'));

/**
 * A broker invited by a Super Admin already has every detail on file and proved the phone with the code:
 * the account becomes a broker at once and opens all clients, on my properties. Anyone else picks the account type.
 */
export default function InvitedBrokerGate({ userId }: { userId: string }) {
  const [state, setState] = useState<'checking' | 'choose'>('checking');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await (supabase.rpc as unknown as (n: string) => Promise<{ data: { ok?: boolean } | null; error: unknown }>)('activate_invited_broker');
      if (cancelled) return;
      if (error || !data?.ok) { setState('choose'); return; }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['user-roles', userId] }),
        queryClient.invalidateQueries({ queryKey: ['workspace-owner-roles', userId] }),
        queryClient.invalidateQueries({ queryKey: ['profile'] }),
      ]);
      navigate(BROKER_HOME, { replace: true });
    })();
    return () => { cancelled = true; };
  }, [userId, navigate, queryClient]);
  if (state === 'checking') return <div className="flex min-h-[100dvh] items-center justify-center bg-background"><RealtyzLoader size="lg" label="נכנסים לחשבון..." /></div>;
  return <Suspense fallback={null}><RoleChoiceStep /></Suspense>;
}
