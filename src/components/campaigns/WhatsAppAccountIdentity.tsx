import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { demoPersonas } from '@/lib/demoIdentities';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { getOfficialWaCampaignAvatar, getPersonalWaProfile } from '@/lib/personalWhatsAppSetup.functions';
import { getOfficialWaNumber, OFFICIAL_WABA_PHONE } from '@/lib/officialWa';
import { formatPhoneDisplay, normalizePhoneForStorage } from '@/lib/formatPhone';
import { useAuth } from '@/hooks/useAuth';
import ritaAvatar from '@/assets/rita-avatar.jpg';

export function WhatsAppAccountIdentity({ workspace, phone, accountId, official = false, hideName = false, label }: { workspace: string; phone?: string | null; accountId?: string | undefined; official?: boolean; hideName?: boolean; label?: string }) {
  const { user } = useAuth();
  // In the demo the broker's own WhatsApp is already connected: it shows Yoav, the demo broker.
  const demo = usePublicWorkspace();
  const read = useServerFn(getPersonalWaProfile);
  const readOfficialAvatar = useServerFn(getOfficialWaCampaignAvatar);
  const officialAvatar = useQuery({ queryKey: ['official-wa-campaign-avatar'], enabled: official, staleTime: 300000, retry: false, queryFn: () => readOfficialAvatar() });
  const normalized = normalizePhoneForStorage(phone);
  const local = /^9725\d{8}$/.test(normalized) ? `0${normalized.slice(3)}` : undefined;
  const profile = useQuery({ queryKey: ['personal-wa-identity', workspace, user?.id, accountId ?? 'primary'], enabled: !official && !demo && !!user && !!workspace, staleTime: 300000, retry: false, refetchInterval: false, refetchOnWindowFocus: false, queryFn: () => read({ data: { workspace, ...(accountId ? { accountId } : {}), ...(local ? { phone: local } : {}) } }) });
  const number = useQuery({ queryKey: ['official-wa-number'], enabled: official, staleTime: 300000, queryFn: getOfficialWaNumber });
  const demoBroker = demo && !official ? demoPersonas.broker : null;
  const name = demoBroker ? demoBroker.name : label ?? (official ? 'ריטה' : profile.data?.fullName || 'הפרופיל שלי');
  const image = demoBroker ? demoBroker.avatar : official ? officialAvatar.data?.avatarUrl || ritaAvatar : profile.data?.avatarUrl;
  const shownPhone = demoBroker ? demoBroker.phone : official ? number.data ?? OFFICIAL_WABA_PHONE : phone;
  return <span className="flex w-full min-w-0 items-center justify-start gap-2 text-right">
    {image ? <img src={image} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full object-cover" /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground" aria-hidden>{(profile.data?.fullName || '').split(/\s+/).map(part => part[0] ?? '').join('').slice(0, 2)}</span>}
    <span className="min-w-0">{!hideName && <span className="block whitespace-nowrap text-sm font-semibold">{name}</span>}<span dir="ltr" className="block text-xs font-normal text-muted-foreground">{(shownPhone || profile.data?.phone) ? formatPhoneDisplay(shownPhone || profile.data?.phone || '') : 'מספר לא נשמר'}</span></span>
  </span>;
}

/** The official TORAFF WhatsApp's profile photo (Rita's face until Meta returns it). */
export function OfficialWaAvatar({ className = 'h-6 w-6' }: { className?: string }) {
  const readOfficialAvatar = useServerFn(getOfficialWaCampaignAvatar);
  const officialAvatar = useQuery({ queryKey: ['official-wa-campaign-avatar'], staleTime: 300000, retry: false, queryFn: () => readOfficialAvatar() });
  return <img src={officialAvatar.data?.avatarUrl || ritaAvatar} alt="" referrerPolicy="no-referrer" className={`${className} shrink-0 rounded-full object-cover`} />;
}
