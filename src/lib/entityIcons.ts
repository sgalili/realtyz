import type { ComponentType } from 'react';
import { Home, Users } from 'lucide-react';
import { SellerIcon, BuyerIcon, LandlordIcon, RenterIcon, RentPropertyIcon, SalePropertyIcon, FoundPropertyIcon } from '@/components/icons/EntityBadgeIcons';

/** One icon and color per client type and property group, used wherever that entity appears. */
export const ENTITY_ICONS = {
  clients: { icon: Users, color: 'text-[hsl(var(--sale))]' },
  properties: { icon: Home, color: 'text-success' },
  sellers: { icon: SellerIcon, color: 'text-success' },
  buyers: { icon: BuyerIcon, color: 'text-deal-blue' },
  landlords: { icon: LandlordIcon, color: 'text-warning' },
  renters: { icon: RenterIcon, color: 'text-sale' },
  saleProperties: { icon: SalePropertyIcon, color: 'text-success' },
  rentProperties: { icon: RentPropertyIcon, color: 'text-sale' },
  foundProperties: { icon: FoundPropertyIcon, color: 'text-[hsl(var(--page-hero-bg))]' },
} satisfies Record<string, { icon: ComponentType<{ className?: string; strokeWidth?: number }>; color: string }>;

export type EntityIconKey = keyof typeof ENTITY_ICONS;
