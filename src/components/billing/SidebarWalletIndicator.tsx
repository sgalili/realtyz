import { useAutoTopupTrigger } from '@/components/billing/WalletAutoTopup';
import { AlertTriangle, HelpCircle, Wallet } from 'lucide-react';
import { useNavigate } from '@/lib/router-compat';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useCreditWallet } from '@/hooks/useSubscription';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { cn } from '@/lib/utils';
import { useUserRole } from '@/hooks/useUserRole';
import { useAppMode } from '@/hooks/useAppMode';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { Button } from '@/components/ui/button';
import { useSidebar } from '@/components/ui/sidebar';
import { fmtCompactCredits, ilsToCredits } from '@/lib/credits';
import { useAuth } from '@/hooks/useAuth';
import { APP_TOUR_EVENT } from '@/lib/appWalkthrough';

/** Incoming leads = inquiries that arrived here. A partner's own sent leads never count as incoming. */
export function useIncomingLeadsCount(scope: 'current-mode' | 'workspace' = 'current-mode') {
  const { isPartnerMode } = useAppMode();
  const ws = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const { isTeamMember, isDeveloper, isAffiliateOnly, isPropertyOwnerOnly, isPropertySeekerOnly, loading, error } = useUserRole();
  const partner = scope === 'current-mode' && (isPartnerMode || isAffiliateOnly);
  const allowed = !loading && !error && (scope === 'workspace' || (!isPropertySeekerOnly && (partner || isTeamMember || isDeveloper || isPropertyOwnerOnly)));
  return useQuery({
    queryKey: ['incoming-leads-count', ws, user?.id, scope, partner, isPropertyOwnerOnly],
    enabled: !!user && (scope === 'workspace' || !!ws) && allowed,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (partner) {
        const { data, error } = await supabase.rpc('get_affiliate_contacts');
        if (error) throw error;
        return (data ?? []).filter((lead: { submission_status?: string | null }) => !lead.submission_status).length;
      }
      if (scope === 'current-mode' && isPropertyOwnerOnly) {
        const { count, error } = await supabase.from('public_listing_interest').select('id', { count: 'exact', head: true });
        if (error) throw error;
        return count ?? 0;
      }
      // Same scope as the lead list: RLS (ws_current_access) limits rows to the active workspace.
      const { count, error } = await supabase
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('is_demo', false);
      if (error) throw error;
      return count ?? 0;
    },
  }).data ?? 0;
}

const bareIconButtonClass = 'h-5 w-5 shrink-0 rounded-full border-0 bg-transparent p-0 shadow-none hover:border-0 hover:bg-primary/10 active:border-0 active:bg-transparent';

/** Top of the sidebar: wallet balance and incoming leads. Super Admin access lives in the site header. */
export function SidebarWalletIndicator() {
  const { isPartnerMode } = useAppMode();
  const brokersOnly = useBrokersOnly();
  const navigate = useNavigate();
  const { setOpen, setOpenMobile } = useSidebar();
  const go = (path: string) => { setOpenMobile(false); setOpen(false); navigate(path); };
  const { data, isLoading } = useCreditWallet();
  const incoming = useIncomingLeadsCount();
  const balance = Number(data?.balance ?? 0);
  // The daily bonus is spent first; it shows beside the rest and shrinks live as it is used.
  const daily = Math.max(0, Math.min(balance, Number(data?.dailyBonus ?? 0)));
  const main = balance - daily;
  useAutoTopupTrigger(balance, !isLoading && !!data);
  const locked = !!data?.lockedAt;
  const { isTeamMember, isDeveloper, isAffiliateOnly, isPropertyOwnerOnly, isPropertySeekerOnly, loading, error } = useUserRole();
  // Every account except pure seekers sees the leads shortcut, even with zero leads or while roles load.
  void loading; void error; void isTeamMember; void isDeveloper;
  const showContacts = !isPropertySeekerOnly;
  const leadsPath = isPartnerMode || isAffiliateOnly ? '/partner/contacts' : isPropertyOwnerOnly ? '/owner/leads' : '/clients/buyers';

  const walletButton = (
    <Button
      data-walkthrough="wallet"
      variant="outline"
      onClick={() => go('/wallet')}
      className={cn(
        'flex items-center justify-center gap-2 rounded-lg border px-2 py-2 transition-colors',
        brokersOnly && 'min-w-0 flex-1',
        locked ? 'border-destructive/50 bg-destructive/10' : 'border-border bg-card hover:border-primary',
      )}
      aria-label={locked ? 'ארנק · נדרש תשלום' : 'ארנק ותשלומים'}
      title={locked ? 'נדרש תשלום' : 'ארנק ותשלומים'}
    >
      {locked ? <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" /> : <Wallet className="h-4 w-4 shrink-0 text-[hsl(var(--nav-wallet))]" />}
      <span className={cn('min-w-0 whitespace-normal font-bold leading-tight', brokersOnly ? 'text-sm' : 'text-[6px]', balance <= 0 && 'text-destructive')}>
        {isLoading ? '…' : <>{fmtCompactCredits(ilsToCredits(main)).replace(' קרדיטים', '')} <span className="font-normal">קרדיטים</span>{daily > 0 && <span className="ms-1.5 font-normal text-muted-foreground">+<b className="font-bold text-primary">{fmtCompactCredits(ilsToCredits(daily)).replace(' קרדיטים', '')}</b> ק׳ בונוס יומי</span>}</>}
      </span>
    </Button>
  );

  if (brokersOnly) {
    return (
      <>
        <div data-sidebar="balance-controls" className="mx-3 mb-2 flex items-center gap-2" dir="rtl">
          {walletButton}
          <Button
            variant="ghost"
            type="button"
            disabled={loading || !!error}
            onClick={() => {
              window.dispatchEvent(new Event(APP_TOUR_EVENT));
              setOpenMobile(false);
              setOpen(false);
            }}
            title="הדרכה"
            aria-label="הדרכה"
            className={bareIconButtonClass}
          >
            <HelpCircle className="h-3.5 w-3.5 text-[hsl(var(--nav-help))]" />
          </Button>
        </div>
        <div aria-hidden="true" className="mx-3 h-px bg-border/60" />
      </>
    );
  }

  return (
    <div data-sidebar="balance-controls" className={cn(
      'mx-3 mb-[10px] grid gap-2',
      showContacts ? 'grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]' : 'grid-cols-1',
    )}>
      {walletButton}
      {showContacts && <Button
        variant="outline"
        onClick={() => go(leadsPath)}
        className="flex min-w-0 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-1 py-2 text-[6px] font-semibold transition-colors hover:border-primary"
        aria-label={`לקוחות שהתקבלו: ${incoming}`}
        title="לקוחות שהתקבלו"
      >
        <span aria-label="מספר לקוחות שהתקבלו" className={cn('flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[5px] font-bold', incoming > 0 ? 'bg-destructive text-destructive-foreground' : 'bg-muted text-muted-foreground')}>{incoming > 99 ? '99+' : incoming}</span>
        <span className="min-w-0 whitespace-normal leading-tight">לקוחות</span>
      </Button>}
    </div>
  );
}
