import { Activity, BadgePercent, Bell, Bot, Building2, Compass, Gift, Globe2, Handshake, Home, LayoutDashboard, Megaphone, MessageCircle, Newspaper, PencilLine, Radar, Send, Share2, Trophy, UserPlus, UserRound, Users, UsersRound, Wallet, type LucideIcon } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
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
  campaigns: { Icon: Megaphone, color: 'hsl(var(--brand-red))' },
  distribution: { Icon: Send, color: 'hsl(var(--brand-red))' },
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
  signatures: { Icon: HandSignature, color: 'hsl(var(--signature))' },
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
/** Standing poses only (cut out on a clear background), so Rita can step out of the coin. */
export const STANDING_POSES: RitaPose[] = ['intro', 'client', 'groups', 'inquiries', 'properties', 'signature', 'pointing'];
const ROTATION = STANDING_POSES;
export const ritaPoseFor = (seed: number): RitaPose => ROTATION[Math.abs(Math.floor(seed)) % ROTATION.length];
/** The pose that fits each screen: holding contacts for clients, the social icons for campaigns, a house for properties. */
const POSE_FOR_ICON: Partial<Record<TutorialIcon, RitaPose>> = {
  clients: 'client', leads: 'client', users: 'client', owner: 'properties', properties: 'properties', board: 'properties', ads: 'properties', developer: 'properties',
  campaigns: 'groups', distribution: 'groups', whatsapp: 'groups', facebook: 'groups', monitoring: 'groups', groups: 'groups', share: 'groups',
  inbox: 'inquiries', tasks: 'inquiries', alert: 'inquiries', semi: 'inquiries', auto: 'inquiries',
  signatures: 'signature', deal: 'signature', commissions: 'signature', wallet: 'signature',
  dashboard: 'intro', guide: 'intro', profile: 'pointing', affiliate: 'pointing', invite: 'pointing', rewards: 'pointing', activity: 'pointing',
};
/** One pose per step: the step's own choice or the one that fits its screen, never the same as the step before it. */
export function posesForSlides(slides: { icon?: TutorialIcon; medallion?: string }[]): RitaPose[] {
  const out: RitaPose[] = [];
  slides.forEach((slide, i) => {
    const own = slide.medallion && STANDING_POSES.includes(slide.medallion as RitaPose) ? slide.medallion as RitaPose : undefined;
    let pose = own ?? (slide.icon && POSE_FOR_ICON[slide.icon]) ?? ritaPoseFor(i);
    // Avoid repeats: the step before, and when possible the two before it.
    for (let k = 0; k < ROTATION.length && (pose === out[i - 1] || pose === out[i - 2]); k++) pose = ROTATION[(ROTATION.indexOf(pose) + 1) % ROTATION.length];
    out.push(pose);
  });
  return out;
}

const MIRRORABLE: RitaPose[] = ['intro', 'pointing', 'signature', 'properties'];

/** The round medallion above the card: Rita stands inside the gold coin and her head rises above its rim. */
export function ExplainerMedallion({ pose, step = 0 }: { pose?: RitaPose; icon?: TutorialIcon; step?: number }) {
  const chosen = pose && STANDING_POSES.includes(pose) ? pose : 'pointing';
  // Poses with nothing written on them face the other way on every other step, so she turns from step to step.
  const flip = step % 2 === 1 && MIRRORABLE.includes(chosen);
  return (
    <div className="explainer-medallion explainer-medallion-rita" aria-hidden>
      <div className="explainer-medallion-inner" />
      <div className="explainer-rita-pop" data-pose={chosen} data-flip={flip ? '' : undefined}>
        <img src={RITA_POSES[chosen]} onError={(e) => { e.currentTarget.src = RITA_POSES.pointing; }} alt="" draggable={false} />
      </div>
    </div>
  );
}
