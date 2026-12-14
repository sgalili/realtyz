import { useContext } from 'react';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { UserRound } from 'lucide-react';
import { getPersonalWaProfile } from '@/lib/personalWhatsAppSetup.functions';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import ritaAvatar from '@/assets/rita-avatar.jpg';

const SIZE = 'h-7 w-7 shrink-0 rounded-full object-cover';

/** Small photo on the "בשמי / בשם ריטה" buttons: the personal WhatsApp photo, or Rita. */
export function IdentityAvatar({ who }: { who: 'self' | 'rita' }) {
  const client = useContext(QueryClientContext);
  if (who === 'rita') return <img src={ritaAvatar} alt="" className={SIZE} />;
  return client ? <SelfAvatar /> : <Fallback />;
}

function Fallback() {
  return <span className={`${SIZE} flex items-center justify-center bg-muted text-muted-foreground`} aria-hidden><UserRound className="h-4 w-4" /></span>;
}

function SelfAvatar() {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const read = useServerFn(getPersonalWaProfile);
  const profile = useQuery({ queryKey: ['personal-wa-identity', workspace, user?.id, 'primary'], enabled: !!workspace && !!user && user.id === workspace, staleTime: 300000, retry: false, refetchOnWindowFocus: false, queryFn: () => read({ data: { workspace: workspace ?? '' } }) });
  const image = profile.data?.avatarUrl;
  return image ? <img src={image} alt="" referrerPolicy="no-referrer" className={SIZE} /> : <Fallback />;
}
