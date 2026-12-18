import { Award } from 'lucide-react';
import type { ReactNode } from 'react';
import { Avatar, AvatarImage } from '@/components/ui/avatar';
import { advertiserText } from '@/lib/advertiserIdentity';
import { ListingIdentityLink } from '@/components/community/ListingIdentityLink';

type BrokerAttributionProps = {
  listingId?: string | null;
  brokerName?: string | null;
  officeName?: string | null;
  licenceNumber?: string | null;
  logoUrl?: string | null;
  /** The broker's own photo, shown small and round beside the broker's name. */
  brokerAvatarUrl?: string | null;
  compact?: boolean;
  exclusive?: boolean;
  publisherKind?: string | null;
  dealType?: string | null;
  trailing?: ReactNode;
  table?: boolean;
  /** Signed-out layout: exclusivity label top-left with icon-only rewards in one row below it. */
  guestStack?: boolean;
};

export default function BrokerAttribution({
  listingId,
  brokerName,
  officeName,
  licenceNumber,
  logoUrl,
  brokerAvatarUrl,
  compact = false,
  exclusive = false,
  publisherKind,
  dealType,
  trailing,
  table = false,
  guestStack = false,
}: BrokerAttributionProps) {
  const broker = advertiserText(brokerName);
  const office = advertiserText(officeName);
  const isPrivate = publisherKind === 'private' || (!publisherKind && officeName === 'מפרסם פרטי');
  const license = !isPrivate && /^[1-9]\d{0,7}$/.test(licenceNumber?.trim() ?? '') ? licenceNumber?.trim() : '';

  return (
    <div data-publisher-attribution className={`flex min-w-0 items-center gap-2 ${table ? '' : 'border-y bg-muted/30'} ${compact ? 'px-2 py-2' : 'px-4 py-3'}`}>
      {isPrivate && logoUrl ? <Avatar className={`${compact ? 'h-9 w-9' : 'h-12 w-12'} rounded-full`}><AvatarImage src={logoUrl} alt={broker} className="object-cover" /></Avatar> : null}
      {/* One row: the broker with photo and licence, the office with its square logo, and exclusivity at the far end. */}
      <div className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-right ${compact ? 'text-xs' : 'text-sm'}`}>
        {/* The broker with photo and licence number stay together; when the office does not fit beside them it wraps to its own row. */}
        {(broker || office) && <span className="inline-flex min-w-0 items-center gap-2">
          <span title={broker || office} className="inline-flex min-w-0 items-center gap-1.5 whitespace-normal break-words font-bold text-foreground">{isPrivate ? broker || office : <>{broker ? <PersonPhoto url={brokerAvatarUrl} name={broker} size={compact ? 22 : 26} /> : <OfficeLogo url={logoUrl} name={office} size={compact ? 22 : 26} />}<ListingIdentityLink listingId={listingId} office={!broker && !!office}>{broker || office}</ListingIdentityLink></>}</span>
          {license && <bdi dir="ltr" title="מספר רישיון" className="shrink-0 whitespace-nowrap text-xs font-medium text-muted-foreground">{license}</bdi>}
        </span>}
        {!isPrivate && office && broker && <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground"><OfficeLogo url={logoUrl} name={office} size={compact ? 20 : 22} /><ListingIdentityLink listingId={listingId} office className="min-w-0 whitespace-normal break-words">{office}</ListingIdentityLink></span>}
        {exclusive && !guestStack && <span className="ms-auto flex shrink-0 items-center gap-1 text-xs font-semibold text-foreground"><Award className="h-3.5 w-3.5 text-primary" />בבלעדיות</span>}
      </div>
      {guestStack && (exclusive || trailing) && <div className="ms-auto flex shrink-0 flex-col items-end gap-1.5 self-start">
        {exclusive && <span className="flex w-fit items-center gap-1 text-xs font-semibold text-foreground"><Award className="h-3.5 w-3.5 text-primary" />בבלעדיות</span>}
        {trailing && <div data-guest-reward-row className="[&_[data-commission-icons]]:justify-end [&_.grid]:flex [&_.grid]:flex-nowrap [&_.grid]:items-center [&_.grid]:gap-2 [&_bdi]:hidden [&_span.text-xs]:hidden [&_svg]:h-4 [&_svg]:w-4">{trailing}</div>}
      </div>}
      {!guestStack && trailing && <div className="ms-auto max-w-[45%] shrink-0 [&_[data-commission-icons]]:justify-end">{trailing}</div>}
    </div>
  );
}
/** The broker's photo beside their name; the first letter when there is no photo. */
export function PersonPhoto({ url, name, size }: { url?: string | null; name: string; size: number }) {
  return url
    ? <img src={url} alt="" loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary" style={{ width: size, height: size }}>{name.trim().charAt(0)}</span>;
}

/** The office logo in a small square beside the office name. */
export function OfficeLogo({ url, name, size }: { url?: string | null; name: string; size: number }) {
  return url
    ? <span className="grid shrink-0 place-items-center overflow-hidden rounded-[4px] border bg-background" style={{ width: size, height: size }}><img src={url} alt={`לוגו ${name}`} loading="lazy" className="h-full w-full object-contain" /></span>
    : <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-[4px] border bg-muted text-[9px] font-bold text-muted-foreground" style={{ width: size, height: size }}>{name.trim().charAt(0)}</span>;
}
