import { useEffect, useMemo, useState } from 'react';
import { Building2, Check, ChevronsUpDown, Settings, User } from 'lucide-react';
import { useNavigate } from '@/lib/router-compat';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspace, useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useUserRole } from '@/hooks/useUserRole';
import { resolveWorkspaceCardIdentity, resolveWorkspaceCardImage, resolveWorkspaceIdentity, workspaceInitial } from '@/lib/workspaceIdentity';
import { useWhiteLabel } from '@/hooks/useWhiteLabel';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useSidebar } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { DemoRoleSwitcher } from '@/components/admin/DemoRoleSwitcher';
import { useWorkspaceInventoryCounts } from '@/hooks/useWorkspaceInventoryCounts';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { useAccountIdentity } from '@/hooks/useAccountIdentity';
import { genderedAccountRole } from '@/lib/accountMode';
import { profileGender, type PersonalGender } from '@/i18n/personalLanguage';
import { matchesSearch } from '@/lib/searchMatch';

/**
 * Sidebar workspace switcher. The left circle shows the signed-in user's
 * personal profile picture and navigates to /profile; the right side keeps the
 * active workspace branding and lets users with several workspaces switch.
 */
export function WorkspaceSwitcher({ className, showSettings = false }: { className?: string; showSettings?: boolean }) {
  const demo = usePublicWorkspace();
  const { workspaces, activeWorkspace, activeWorkspaceId, setActiveWorkspace } = useWorkspace();
  const { settings, masterBrand } = useWhiteLabel();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { data: inventoryCounts } = useWorkspaceInventoryCounts(open);
  const countsByOwner = useMemo(() => new Map((inventoryCounts ?? []).map(row => [row.workspace_owner_id, row])), [inventoryCounts]);
  const [busy, setBusy] = useState(false);
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null);
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(null);
  const [ownerGender, setOwnerGender] = useState<PersonalGender>(null);
  const account = useAccountIdentity();
  const { setOpen: setSidebarOpen, setOpenMobile } = useSidebar();

  // Avatar always belongs to the active workspace owner, never the viewer (e.g. a Super Admin).
  const avatarOwnerId = useActiveWorkspaceOwnerId();
  useEffect(() => {
    setProfileAvatarUrl(null);
    setOwnerGender(null);
    if (!user?.id || !avatarOwnerId) {
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('avatar_url, gender')
      .eq('id', avatarOwnerId)
      .maybeSingle()
      .then(async ({ data }) => {
        const saved = (data as any)?.avatar_url ?? null;
        if (cancelled) return;
        setOwnerGender(profileGender((data as any)?.gender));
        if (saved) { setProfileAvatarUrl(saved); return; }
        // No stored photo yet: resolve the owner's WhatsApp picture server-side.
        const { data: res } = await supabase.functions
          .invoke('sync-owner-wa-avatar', { body: { owner_id: avatarOwnerId } })
          .catch(() => ({ data: null as any }));
        if (!cancelled) setProfileAvatarUrl((res as any)?.avatar_url ?? null);
      });
    return () => { cancelled = true; };
  }, [user?.id, avatarOwnerId]);

  const { isSuperAdmin } = useUserRole();
  const [query, setQuery] = useState('');

  const identity = resolveWorkspaceIdentity(activeWorkspace, settings, masterBrand);

  const visibleWorkspaces = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return workspaces;
    return workspaces.filter((w) =>
      matchesSearch(q, [w.workspace_name, w.owner_full_name, w.owner_email, w.owner_phone], [w.owner_phone]),
    );
  }, [workspaces, query]);

  // Super admins always get the switcher, even with a single own workspace.
  const multi = isSuperAdmin || workspaces.length > 1;

  const pick = async (ownerId: string, label: string) => {
    if (ownerId === activeWorkspaceId) { setOpen(false); return; }
    setBusy(true);
    try {
      await setActiveWorkspace(ownerId);
      setOpen(false);
      window.dispatchEvent(new CustomEvent('realtyz:workspace-changed', { detail: { ownerId } }));
      toast.success(`מרחב העבודה הוחלף ל${label}`);
    } catch {
      // The workspace provider already surfaces a friendly error.
    } finally {
      setBusy(false);
    }
  };

  const goProfile = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenMobile(false);
    setSidebarOpen(false);
    if (avatarOwnerId) navigate(`/broker/${avatarOwnerId}`);
  };

  const goSettings = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(false);
    setOpenMobile(false);
    setSidebarOpen(false);
    navigate('/profile');
  };

  // The card leads with the office/company name, or with the owner's full name.
  // Without an office, the second line is the owner's gender-aware role.
  const card = resolveWorkspaceCardIdentity(activeWorkspace, settings, masterBrand);
  const personalRole = genderedAccountRole(account.label, ownerGender);

  // Account image, shown on the side opposite the name + owner line.
  // Private people show their personal profile picture; companies show the
  // square logo, then the rectangular logo, then the owner's photo.
  const cardImage = resolveWorkspaceCardImage(activeWorkspace, settings);

  const profilePic = (
    <span
      role="link"
      tabIndex={0}
      onClick={goProfile}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goProfile(e as unknown as React.MouseEvent); } }}
      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-slate-900 text-white ring-1 ring-slate-200 hover:opacity-90"
      aria-label="הפרופיל שלי"
      title="הפרופיל שלי"
    >
      {profileAvatarUrl ? <img src={profileAvatarUrl} alt="הפרופיל שלי" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : <User className="h-5 w-5" strokeWidth={1.5} />}
    </span>
  );

  const workspaceInfo = (
    <div className="min-w-0 flex-1 text-right">
              <div className="truncate text-sm font-bold text-foreground">{demo ? activeWorkspace?.owner_full_name : (card.isOffice && card.subtitle ? card.subtitle : card.title)}</div>
              <div className="truncate text-xs text-muted-foreground">{demo ? activeWorkspace?.workspace_name : (card.isOffice && card.subtitle ? card.title : card.isOffice ? '\u00a0' : personalRole)}</div>
    </div>
  );

  // Office branding only: a personal profile picture never fills this slot, and
  // an account with neither an office/company nor its logo shows no image at all.
  const officeLogo = cardImage.isAvatar ? null : cardImage.url;

  const workspaceLogoSquare = officeLogo || card.isOffice ? (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-background">
      {officeLogo ? (
        <img
          src={officeLogo}
          alt={identity.name}
          className="h-full w-full object-contain p-0.5"
          referrerPolicy="no-referrer"
        />
      ) : (
        /^\d$/.test(workspaceInitial(card.title)) ? <Building2 className="h-4 w-4 text-primary" /> : <span className="text-xs font-bold text-primary">{workspaceInitial(card.title)}</span>
      )}
    </span>
  ) : null;

  return (
    <div ref={setPortalContainer} className={cn('relative flex w-full items-center gap-2', className)}>

      {multi ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={busy}
              onClick={(e) => e.stopPropagation()}
              className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-background px-2.5 py-2 text-right transition-colors hover:bg-slate-50", showSettings && "pl-12")}
            >
              {profilePic}
              {workspaceInfo}
              {workspaceLogoSquare}
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          </PopoverTrigger>
          <PopoverContent portalContainer={portalContainer} dir="rtl" align="end" side="bottom" sideOffset={6} className="flex max-h-[var(--radix-popover-content-available-height)] w-72 flex-col overflow-hidden p-1.5" onWheel={event => event.stopPropagation()}>
            <p className="px-2 py-1.5 text-[11px] font-semibold text-muted-foreground">
              {isSuperAdmin ? '\n' : 'מרחבי עבודה'}
            </p>
            {isSuperAdmin && (
              <div className="px-1.5 pb-1.5">
                <Input
                  dir="rtl"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="חיפוש לפי שם או אימייל"
                  className="h-8 text-xs"
                />
              </div>
            )}
            {isSuperAdmin && <DemoRoleSwitcher onEntered={() => setOpen(false)} />}
            <div role="region" aria-label="רשימת מרחבי עבודה" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y">
              {visibleWorkspaces.length === 0 && (
                <p className="px-2 py-3 text-xs text-muted-foreground">לא נמצאו חשבונות</p>
              )}
              {visibleWorkspaces.map((w) => {
                const workspaceCard = resolveWorkspaceCardIdentity(w, undefined, masterBrand);
                const rowImage = resolveWorkspaceCardImage(w);
                const label = workspaceCard.title;
                const hasOfficeAndOwner = workspaceCard.isOffice && !!workspaceCard.subtitle;
                const primaryLine = hasOfficeAndOwner ? workspaceCard.subtitle : label;
                const secondaryLine = hasOfficeAndOwner ? label : workspaceCard.subtitle;
                const active = w.workspace_owner_id === activeWorkspaceId;
                const inventory = countsByOwner.get(w.workspace_owner_id);
                return (
                  <Button
                    variant="ghost"
                    key={w.workspace_owner_id}
                    type="button"
                    onClick={event => { event.stopPropagation(); void pick(w.workspace_owner_id, label); }}
                    className={cn(
                      'flex h-auto w-full shrink-0 items-center justify-start gap-2.5 rounded-md px-2 py-2 text-right text-sm transition-colors hover:bg-primary/10',
                      active && 'bg-primary/5 font-semibold text-primary',
                    )}
                  >
                    <span className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden border bg-background',
                      rowImage.isAvatar ? 'rounded-full' : 'rounded-md',
                    )}>
                      {rowImage.url
                        ? <img src={rowImage.url} alt={label} className={rowImage.isAvatar ? 'h-full w-full object-cover' : 'h-full w-full object-contain p-0.5'} />
                        : workspaceCard.isOffice
                          ? <Building2 className="h-3.5 w-3.5 text-primary" />
                          : <User className="h-3.5 w-3.5 text-primary" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <span data-workspace-account-line className="block truncate text-xs">{primaryLine}</span>
                      {isSuperAdmin && secondaryLine && (
                        <span data-workspace-account-line dir="auto" className="block truncate text-[8px] font-normal text-muted-foreground">
                          {secondaryLine}
                        </span>
                      )}
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                    {inventory && (
                      <span data-workspace-inventory-count className="flex shrink-0 flex-col items-center text-xs font-normal leading-tight text-muted-foreground">
                        <span className="text-sm font-semibold tabular-nums text-foreground">{inventory.inventory_count.toLocaleString('he-IL')}</span>
                      </span>
                    )}
                  </Button>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      ) : (
        <Button variant="outline"
          onClick={goProfile}
          className={cn("flex h-auto min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-right", showSettings && "pl-12")}
        >
          {profilePic}
          {workspaceInfo}
          {workspaceLogoSquare}
        </Button>
      )}
      {showSettings && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={goSettings}
          onPointerDown={(event) => event.stopPropagation()}
          title="הגדרות"
          aria-label="הגדרות"
          className="absolute left-1.5 top-1/2 z-10 h-8 w-8 -translate-y-1/2 rounded-md text-[hsl(var(--nav-settings))] hover:bg-muted"
        >
          <Settings className="h-5 w-5" />
        </Button>
      )}
    </div>
  );
}

export default WorkspaceSwitcher;
