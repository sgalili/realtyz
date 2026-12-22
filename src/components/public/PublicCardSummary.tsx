import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { normalizeListing } from '@/pages/PublicListingPage';
import BrokerAttribution from '@/components/properties/BrokerAttribution';
import PublicAdHeading from './PublicAdHeading';
import { publicAdTitle } from '@/lib/publicAdPresentation';
import type { PublicCard } from '@/pages/PublicListingsBoard';
import { useAuth } from '@/hooks/useAuth';
import PropertyCommissionIcons from './PropertyCommissionIcons';
import { useWorkspace } from '@/hooks/useWorkspace';
import { listingDetailIdentifier } from '@/lib/publicListingLookup';

export function PublicCardPublisher({ card }: { card: PublicCard }) {
  const { user } = useAuth();
  const { activeWorkspaceId, loading } = useWorkspace();
  const { data } = useQuery({
    queryKey: ['public-listing-expanded', listingDetailIdentifier(card), user?.id, activeWorkspaceId],
    enabled: (!user || !loading) && !String(listingDetailIdentifier(card)).includes(':'),
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const { data: payload, error } = await supabase.functions.invoke(`public-listing-view?id=${encodeURIComponent(listingDetailIdentifier(card))}`, { method: 'GET' });
      if (error || !payload?.property) return null;
      return { listing: normalizeListing(payload.property, payload.attribution), raw: payload.property as Record<string, unknown> };
    },
  });
  const publisher = card.attribution;
  return <BrokerAttribution listingId={card.id} table compact brokerName={data ? data.listing.brokerName : publisher?.broker_name} officeName={data ? data.listing.officeName : publisher?.office_name} logoUrl={data ? data.listing.agencyLogoUrl : publisher?.agency_logo_url} brokerAvatarUrl={data ? data.listing.brokerAvatarUrl : (publisher as { broker_avatar_url?: string | null } | undefined)?.broker_avatar_url} publisherKind={publisher?.publisher_kind ?? data?.listing.publisherKind} dealType={card.deal_type} />;
}

export default function PublicCardSummary({ card, price, showBroker = true, showCommissions: showCommissionsProp = true, dense = false }: { card: PublicCard; price?: string; showBroker?: boolean; showCommissions?: boolean; dense?: boolean }) {
  // Brokers-only mode never shows partner reward icons.
  const showCommissions = showCommissionsProp && !useBrokersOnly();
  const { user } = useAuth();
  const { activeWorkspaceId, loading } = useWorkspace();
  const { data } = useQuery({
    queryKey: ['public-listing-expanded', listingDetailIdentifier(card), user?.id, activeWorkspaceId],
    enabled: (!user || !loading) && !String(listingDetailIdentifier(card)).includes(':'),
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const { data: payload, error } = await supabase.functions.invoke(`public-listing-view?id=${encodeURIComponent(listingDetailIdentifier(card))}`, { method: 'GET' });
      if (error || !payload?.property) return null;
      return { listing: normalizeListing(payload.property, payload.attribution), raw: payload.property as Record<string, unknown> };
    },
  });
  const publisher = card.attribution;
  return <div className="space-y-2">
    <PublicAdHeading compact dense={dense} title={data?.listing.title || publicAdTitle(card)} price={price} dealType={card.deal_type} />
    {showBroker && <BrokerAttribution listingId={card.id} compact brokerName={data ? data.listing.brokerName : publisher?.broker_name} officeName={data ? data.listing.officeName : publisher?.office_name} licenceNumber={publisher?.broker_license_number ?? data?.listing.brokerLicenceNumber} logoUrl={data ? data.listing.agencyLogoUrl : publisher?.agency_logo_url} brokerAvatarUrl={data ? data.listing.brokerAvatarUrl : (publisher as { broker_avatar_url?: string | null } | undefined)?.broker_avatar_url} publisherKind={publisher?.publisher_kind ?? data?.listing.publisherKind} dealType={card.deal_type} trailing={showCommissions ? <PropertyCommissionIcons listingId={card.id} raw={data?.raw ?? { reward_types: card.reward_types, closing_level: card.closing_level }} facts={{ reward_levels: card.reward_levels, closing_level: card.closing_level, reward_types: card.reward_types }} /> : undefined} />}
  </div>;
}