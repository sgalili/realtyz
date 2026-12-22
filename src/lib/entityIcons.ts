import { Building2, Home, KeyRound, KeySquare, SearchCheck, Tag, UserRoundSearch, UserSearch, Users, type LucideIcon } from 'lucide-react';

/** One icon and color per client type and property group, used wherever that entity appears. */
export const ENTITY_ICONS = {
  clients: { icon: Users, color: 'text-[hsl(var(--sale))]' },
  properties: { icon: Building2, color: 'text-success' },
  sellers: { icon: Home, color: 'text-success' },
  buyers: { icon: UserSearch, color: 'text-deal-blue' },
  landlords: { icon: KeySquare, color: 'text-warning' },
  renters: { icon: UserRoundSearch, color: 'text-sale' },
  saleProperties: { icon: Tag, color: 'text-success' },
  rentProperties: { icon: KeyRound, color: 'text-sale' },
  foundProperties: { icon: SearchCheck, color: 'text-primary' },
} satisfies Record<string, { icon: LucideIcon; color: string }>;

export type EntityIconKey = keyof typeof ENTITY_ICONS;
