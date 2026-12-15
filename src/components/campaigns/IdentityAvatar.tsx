import { useContext, useEffect } from 'react';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { UserRound } from 'lucide-react';
import { getPersonalWaProfile } from '@/lib/personalWhatsAppSetup.functions';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import ritaAvatar from '@/assets/rita-avatar.jpg';
import { supabase } from '@/integrations/supabase/client';

const syncTried = new Set<string>();

const SIZE = 'h-7 w-7 shrink-0 rounded-full object-cover';

/** Small photo on the "בשמי / בשם ריטה" buttons: the personal WhatsApp photo, or Rita. */
export function IdentityAvatar({ who, className = SIZE }: { who: 'self' | 'rita'; className?: string }) {
  const client = useContext(QueryClientContext);
  if (who === 'rita') return <img src={ritaAvatar} alt="" className={className} />;
  return client ? <SelfAvatar className={className} /> : <Fallback className={className} />;
}

function Fallback({ className = SIZE }: { className?: string }) {
  return <span className={`${className} flex items-center justify-center bg-muted text-muted-foreground`} aria-hidden><UserRound className="h-4 w-4" /></span>;
}

function SelfAvatar({ className = SIZE }: { className?: string }) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const read = useServerFn(getPersonalWaProfile);
  const profile = useQuery({ queryKey: ['personal-wa-identity', workspace, user?.id, 'primary'], enabled: !!workspace && !!user, staleTime: 300000, retry: false, refetchOnWindowFocus: false, queryFn: () => read({ data: { workspace: workspace ?? '' } }) });
  // The same read as the profile card (any workspace the user works in), then the user's own saved photo.
  const own = useQuery({ queryKey: ['own-profile-avatar', user?.id], enabled: !!user, staleTime: 300000, queryFn: async () => (await supabase.from('profiles').select('avatar_url').eq('id', user!.id).maybeSingle()).data?.avatar_url ?? null });
  const image = profile.data?.avatarUrl || own.data || (user?.user_metadata as { avatar_url?: string } | undefined)?.avatar_url;
  // No photo from the connection: fetch the WhatsApp photo once into the profile, then read again.
  useEffect(() => {
    if (!profile.isFetched || !own.isFetched || image || !user || syncTried.has(user.id)) return;
    syncTried.add(user.id);
    void supabase.functions.invoke('sync-owner-wa-avatar', { body: {} }).then(({ data }) => {
      if ((data as { updated?: boolean; avatar_url?: string } | null)?.updated || (data as { avatar_url?: string } | null)?.avatar_url) { void profile.refetch(); void own.refetch(); }
    }).catch(() => {});
  }, [profile.isFetched, own.isFetched, image, user]); // eslint-disable-line react-hooks/exhaustive-deps
  return image ? <img src={image} alt="" referrerPolicy="no-referrer" className={className} /> : <Fallback className={className} />;
}
