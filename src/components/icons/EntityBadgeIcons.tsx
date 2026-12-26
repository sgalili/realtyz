import type { ComponentType } from 'react';
import { Home, KeySquare, Search, SearchCheck, Tag, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';

type IconProps = { className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' };
type Glyph = ComponentType<{ className?: string; strokeWidth?: number; 'data-entity-badge'?: boolean }>;

/**
 * A main line icon with a small second icon in one corner (physical right, so it sits the same in RTL and LTR).
 * The badge sits on a background-coloured disc so the lines underneath never cross it. On a coloured surface
 * (white icon, as in the blue hero) the disc disappears and the badge turns white too, set in styles.css.
 */
function badged(Main: Glyph, Badge: Glyph, corner: 'top' | 'bottom', badgeColor?: string) {
  const Icon = ({ className, strokeWidth = 1.8, ...rest }: IconProps) => (
    <span {...rest} className={cn('relative inline-block shrink-0', className)}>
      <Main className="absolute inset-0 h-full w-full" strokeWidth={strokeWidth} />
      <span data-entity-badge-disc className={cn('absolute right-[-12%] flex h-[56%] w-[56%] items-center justify-center rounded-full bg-background', corner === 'top' ? 'top-[-12%]' : 'bottom-[-12%]')}>
        <Badge data-entity-badge className="h-[82%] w-[82%]" strokeWidth={Math.max(2, strokeWidth + 0.2)} {...(badgeColor ? { style: { color: badgeColor } } as object : {})} />
      </span>
    </span>
  );
  return Icon;
}

/** The buyers' blue, for the sale tag. */
const BLUE = 'hsl(214 90% 48%)';
const YELLOW = '#eab308';
/** Properties for sale: a house with the sale tag in its top right corner. */
export const SalePropertyIcon = badged(Home, Tag, 'top', BLUE);
/** Properties for rent: a house with the landlords' yellow key in its top right corner. */
export const RentPropertyIcon = badged(Home, KeySquare, 'top', YELLOW);
/** Renters: the client figure with the landlords' yellow key in its bottom right corner. */
export const RenterIcon = badged(UserRound, KeySquare, 'bottom', YELLOW);
/** Found properties: a house with the check magnifier in its top right corner, all in the hero's blue. */
export const FoundPropertyIcon = badged(Home, SearchCheck, 'top');
/** Sellers: the client figure in green with the blue sale tag in its bottom right corner. */
export const SellerIcon = badged(UserRound, Tag, 'bottom', BLUE);
/** Buyers: the client figure in blue with a green magnifier in its bottom right corner. */
export const BuyerIcon = badged(UserRound, Search, 'bottom', 'hsl(var(--success))');
/** Landlords: the client figure in yellow with an orange house in its bottom right corner. */
export const LandlordIcon = badged(UserRound, Home, 'bottom', 'hsl(var(--sale))');
