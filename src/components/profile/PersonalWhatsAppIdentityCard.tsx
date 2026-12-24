import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { getPersonalWaProfile } from '@/lib/personalWhatsAppSetup.functions';
import { formatPhoneDisplay, normalizePhoneForStorage } from '@/lib/formatPhone';
import { cn } from '@/lib/utils';

export function PersonalWhatsAppIdentityCard({ phone, onOpen, className, action }: {
  phone?: string | null;
  /** Shown at the end of the name line, e.g. the disconnect button. */
  action?: React.ReactNode;
  onOpen?: () => void;
  className?: string;
}) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const readProfile = useServerFn(getPersonalWaProfile);
  const normalized = normalizePhoneForStorage(phone);
  const inputPhone = /^9725\d{8}$/.test(normalized) ? `0${normalized.slice(3)}` : undefined;
  const identity = useQuery({
    queryKey: ['personal-wa-identity', workspace, user?.id, inputPhone ?? 'pending-phone'],
    enabled: !!workspace && !!user,
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: () => {
      if (!workspace) throw new Error('יש לבחור חשבון');
      return readProfile({ data: { workspace, ...(inputPhone ? { phone: inputPhone } : {}) } });
    },
  });
  const fullName = identity.data?.fullName?.trim() || 'הפרופיל שלי';
  const shownPhone = inputPhone ? formatPhoneDisplay(inputPhone) : null;
  const content = <>
    {identity.data?.avatarUrl ? <img src={identity.data.avatarUrl} alt={`תמונת הפרופיל בוואטסאפ של ${fullName}`} className="h-14 w-14 shrink-0 rounded-full border border-border object-cover" /> : null}
    <span className="min-w-0 flex-1 text-right">
      <span className="flex items-center justify-between gap-2"><span className="min-w-0 truncate text-lg font-bold text-foreground">{fullName}</span>{action}</span>
      {shownPhone ? <span dir="ltr" className="mt-0.5 block text-base text-muted-foreground">{shownPhone}</span> : <span className="mt-0.5 block text-sm text-muted-foreground">מספר הוואטסאפ טרם הוזן</span>}
      {inputPhone && identity.isPending ? <span role="status" className="mt-1 block text-xs text-muted-foreground">טוען את תמונת WhatsApp…</span> : null}
      {inputPhone && (identity.isError || identity.data?.photoStatus === 'unavailable') ? <span role="status" className="mt-1 block text-xs text-muted-foreground">תמונת WhatsApp אינה זמינה</span> : null}
    </span>
  </>;
  if (!onOpen) return <div dir="rtl" className={cn('flex items-center gap-3 border-b border-border pb-3', className)}>{content}</div>;
  return <Button type="button" variant="ghost" onClick={onOpen} aria-label={`${fullName} · פתיחת חיבור הוואטסאפ האישי`} className={cn('h-auto w-full justify-start gap-3 rounded-none border-b border-border px-0 pb-3 text-right hover:bg-transparent', className)}>{content}</Button>;
}
