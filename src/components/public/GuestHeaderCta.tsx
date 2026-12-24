import { useEffect, useState } from 'react';
import { Link } from '@/lib/router-compat';
import { isInvitedVisitor } from '@/lib/demoLinkTracking';

/** Inline, so no theme or global style can turn it grey. */
const GREEN = { backgroundColor: '#29a845', color: '#ffffff', opacity: 1 } as const;

/** The guest's main button in the header: free signup, or sign in only for a broker whose account we already made. */
export function GuestHeaderCta() {
  const [invited, setInvited] = useState(false);
  useEffect(() => { setInvited(isInvitedVisitor()); }, []);
  return <Link to={invited ? '/auth' : '/auth?mode=signup'} style={GREEN} className="inline-flex h-9 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">{invited ? 'התחברות' : 'הרשמה חינם'}</Link>;
}
