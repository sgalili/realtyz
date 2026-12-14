import {
  Activity, BadgePercent, Bell, Bot, Building2, Compass, FileSignature, Gift, Globe2, Handshake,
  Home, LayoutDashboard, Megaphone, MessageCircle, Newspaper, PencilLine, Radar, Send, Share2,
  Trophy, UserPlus, UserRound, Users, UsersRound, Wallet, type LucideIcon,
} from 'lucide-react';
import { AffiliateFlowchartIcon } from '@/components/icons/AffiliateFlowchartIcon';
import { BrandLogo } from '@/components/social/BrandLogo';
import type { TutorialIcon } from '@/lib/tutorials';
import ritaPointing from '@/assets/rita-pointing.webp';
import ritaAvatar from '@/assets/rita-avatar.jpg';
import ritaClient from '@/assets/rita-hero/rita-client.webp.asset.json';
import ritaDay from '@/assets/rita-hero/rita-day.webp.asset.json';
import ritaGroups from '@/assets/rita-hero/rita-groups.webp.asset.json';
import ritaInquiries from '@/assets/rita-hero/rita-inquiries.webp.asset.json';
import ritaIntro from '@/assets/rita-hero/rita-intro.webp.asset.json';
import ritaProperties from '@/assets/rita-hero/rita-properties.webp.asset.json';
import ritaSignature from '@/assets/rita-hero/rita-signature.webp.asset.json';

/** The same icon and color the screen itself uses, so a guide never shows a different symbol. */
export const EXPLAINER_ICONS: Record<TutorialIcon, { Icon: LucideIcon | typeof AffiliateFlowchartIcon; color: string; brand?: 'whatsapp' | 'facebook' }> = {
  guide: { Icon: Compass, color: 'hsl(var(--brand-gold))' },
  board: { Icon: Globe2, color: 'hsl(var(--brand-gold))' },
  tasks: { Icon: Bell, color: 'hsl(var(--tasks-purple))' },
  dashboard: { Icon: LayoutDashboard, color: 'hsl(var(--brand-gold))' },
  campaigns: { Icon: Megaphone, color: 'hsl(var(--recorded))' },
  distribution: { Icon: Send, color: 'hsl(var(--recorded))' },
  leads: { Icon: Users, color: 'hsl(var(--sale))' },
  clients: { Icon: Building2, color: 'hsl(var(--sale))' },
  users: { Icon: UserPlus, color: 'hsl(var(--brand-gold))' },
  properties: { Icon: Home, color: 'hsl(var(--success))' },
  ads: { Icon: Newspaper, color: 'hsl(var(--brand-gold))' },
  commissions: { Icon: BadgePercent, color: 'hsl(var(--brand-gold))' },
  inbox: { Icon: MessageCircle, color: 'hsl(189 94% 45%)' },
  groups: { Icon: UsersRound, color: 'hsl(var(--brand-gold))' },
  deal: { Icon: Handshake, color: 'hsl(347 77% 55%)' },
  affiliate: { Icon: AffiliateFlowchartIcon, color: 'hsl(263 70% 65%)' },
  activity: { Icon: Activity, color: 'hsl(var(--brand-gold))' },
  developer: { Icon: Building2, color: 'hsl(215 25% 70%)' },
  wallet: { Icon: Wallet, color: 'hsl(var(--brand-gold))' },
  profile: { Icon: UserRound, color: 'hsl(var(--brand-gold))' },
  owner: { Icon: Home, color: 'hsl(var(--success))' },
  rewards: { Icon: Trophy, color: 'hsl(var(--brand-gold))' },
  signatures: { Icon: FileSignature, color: 'hsl(var(--signature))' },
  invite: { Icon: Gift, color: 'hsl(175 77% 40%)' },
  share: { Icon: Share2, color: 'hsl(var(--brand-gold))' },
  monitoring: { Icon: Radar, color: 'hsl(var(--brand-gold))' },
  auto: { Icon: Bot, color: '#16a34a' },
  semi: { Icon: PencilLine, color: '#f97316' },
  alert: { Icon: Bell, color: '#e2e8f0' },
  whatsapp: { Icon: MessageCircle, color: '#25D366', brand: 'whatsapp' },
  facebook: { Icon: MessageCircle, color: '#1877F2', brand: 'facebook' },
};

export type RitaPose = 'pointing' | 'avatar' | 'client' | 'day' | 'groups' | 'inquiries' | 'intro' | 'properties' | 'signature';
const src = (a: string | { url: string }) => (typeof a === 'string' ? a : a.url);
export const RITA_POSES: Record<RitaPose, string> = {
  pointing: src(ritaPointing), avatar: src(ritaAvatar), client: src(ritaClient), day: src(ritaDay), groups: src(ritaGroups),
  inquiries: src(ritaInquiries), intro: src(ritaIntro), properties: src(ritaProperties), signature: src(ritaSignature),
};
const ROTATION: RitaPose[] = ['pointing', 'intro', 'day', 'client', 'inquiries', 'properties', 'groups', 'signature'];
export const ritaPoseFor = (seed: number): RitaPose => ROTATION[seed % ROTATION.length];

/** The round medallion above the card: a Rita portrait or the screen's own icon in its own color. */
export function ExplainerMedallion({ pose, icon }: { pose?: RitaPose; icon?: TutorialIcon }) {
  const visual = icon ? EXPLAINER_ICONS[icon] : null;
  return (
    <div className="explainer-medallion" aria-hidden>
      <div className="explainer-medallion-inner">
        {visual ? (
          visual.brand ? <BrandLogo platform={visual.brand} size={40} /> : <visual.Icon className="h-9 w-9" style={{ color: visual.color }} strokeWidth={1.8} />
        ) : (
          <img src={RITA_POSES[pose ?? 'pointing']} onError={(e) => { e.currentTarget.src = RITA_POSES.pointing; }} alt="" className="h-full w-full object-cover object-top" draggable={false} />
        )}
      </div>
    </div>
  );
}
