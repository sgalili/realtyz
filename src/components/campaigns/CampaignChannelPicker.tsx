import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft } from 'lucide-react';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { Button } from '@/components/ui/button';
import { CampaignServiceIcon } from './CampaignServiceIcon';
import { FacebookPageSelector } from './FacebookPageSelector';
import { inventoryToolLocked, showInventoryComingSoon } from '@/lib/inventoryCollection';
import { BrandLogo } from '@/components/social/BrandLogo';
import { Link } from '@tanstack/react-router';
import { campaignChannelListUrl, type CampaignChannelId } from '@/lib/campaignChannels';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';

/** The arrow head alone (no shaft), light grey, like the tasks tiles. */
const ArrowHead = ({ className = '' }: { className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d="M14 6l-6 6 6 6" /></svg>;

/** Each tile's + wears its logo's colours: one colour, or the logo's gradient. */
const PLUS_TONE: Record<string, { stops: string[]; vertical?: boolean } | string> = {
  facebook: '#1877F2',
  instagram: { stops: ['#FEDA75', '#FA7E1E', '#D62976', '#962FBF', '#4F5BD5'] },
  whatsapp: '#25D366',
  sms: '#38B6F1',
  ivr: 'hsl(var(--recorded))',
  email: '#EA4335',
  'ai-call': 'hsl(var(--call))',
  monitoring: { stops: ['#25D366', '#1877F2'], vertical: true },
};
function TonePlus({ tone }: { tone: string }) {
  const t = PLUS_TONE[tone] ?? '#1877F2';
  const id = `plus-grad-${tone}`;
  return <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
    {typeof t !== 'string' && <defs><linearGradient id={id} x1="0" y1="0" x2={t.vertical ? '0' : '1'} y2="1">{t.stops.map((c, i) => <stop key={c} offset={`${(i / (t.stops.length - 1)) * 100}%`} stopColor={c} />)}</linearGradient></defs>}
    <path d="M12 5v14M5 12h14" fill="none" strokeWidth={2.5} strokeLinecap="round" stroke={typeof t === 'string' ? t : `url(#${id})`} />
  </svg>;
}

export const DISTRIBUTION_CHANNELS = [
  { id: 'facebook', label: 'פייסבוק' },
  { id: 'instagram', label: 'אינסטגרם' },
  { id: 'whatsapp', label: 'וואטסאפ' },
  { id: 'sms', label: 'מסרון' },
  { id: 'ivr', label: 'הודעה טלפונית מוקלטת' },
  { id: 'email', label: 'אימייל' },
  { id: 'ai-call', label: 'שיחת טלפון AI' },
] as const;
export type DistributionChannel = typeof DISTRIBUTION_CHANNELS[number]['id'];
export type WhatsAppCampaignSource = 'personal' | 'official';

export function CampaignChannelPicker({ selected, onSelect, onBack, backLabel = 'חזרה לבחירת ערוץ' }: {
  selected: DistributionChannel | null;
  onSelect: (channel: DistributionChannel) => void;
  onBack: () => void;
  backLabel?: string;
  whatsappSource?: WhatsAppCampaignSource;
}) {
  const { data: sidebarCounts } = useSidebarCounts();
  /** Live and scheduled campaigns of a tile's channel; WhatsApp joins personal and official. */
  const channelCount = (id: DistributionChannel) => {
    const keys = id === 'whatsapp' ? ['whatsapp-personal', 'whatsapp-official'] : [id];
    const live = sidebarCounts?.campaignChannels as Record<string, number> | undefined;
    const planned = (sidebarCounts as { campaignScheduled?: Record<string, number> } | undefined)?.campaignScheduled;
    return keys.reduce((sum, k) => sum + (live?.[k] ?? 0) + (planned?.[k] ?? 0), 0);
  };
  // The monitoring tile shows its active monitors the same way the channels show their campaigns.
  const ws = useActiveWorkspaceOwnerId();
  const { data: monitors = 0 } = useQuery({
    queryKey: ['campaign-tile-monitors', ws],
    enabled: !!ws,
    staleTime: 60_000,
    queryFn: async () => { const { count } = await supabase.from('fb_monitor_rules').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', ws!).eq('enabled', true); return count ?? 0; },
  });
  const channel = DISTRIBUTION_CHANNELS.find((item) => item.id === selected);
  const [heroHost, setHeroHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setHeroHost(document.getElementById('campaign-hero-back')); }, []);
  const back = channel ? <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label={backLabel} title={backLabel} className={heroHost ? 'h-10 w-10 shrink-0 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground' : 'shrink-0'}><ArrowLeft className={heroHost ? '!h-6 !w-6' : ''} strokeWidth={2.5} /></Button> : null;
  return (
    <section className="mx-auto w-full max-w-3xl space-y-6" dir="rtl">
      {heroHost ? back && createPortal(back, heroHost) : back}
      {/* The page is titled in the blue hero only; prices show when a campaign is confirmed, not in the header. */}
      {channel?.id === 'facebook' && <FacebookPageSelector hideConnectButton />}
      {!channel && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {DISTRIBUTION_CHANNELS.map((item) => {
          return <div key={item.id} className="relative"><Button type="button" variant="outline" onClick={() => { if (!showInventoryComingSoon(item.id)) onSelect(item.id); }} aria-label={`בחירת ${item.label}`}
            className="group relative h-auto min-h-36 w-full flex-col gap-3 whitespace-normal rounded-lg border-border bg-card p-4 text-center hover:border-primary hover:bg-accent focus-visible:ring-primary [&_svg]:size-7">
            <CampaignServiceIcon channel={item.id} className="h-7 w-7" />
            <span className="flex flex-col items-center justify-center gap-1"><span className="text-base font-semibold">{item.label}</span>
            <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">{inventoryToolLocked(item.id) ? 'ייפתח בקרוב' : ''}</span></span>
          </Button>
          {/* Only when the channel has campaigns: "43 קמפיינים" and an arrow head, leading to that channel's campaign history. */}
          {(() => { const n = sidebarCounts ? channelCount(item.id) : 0; if (n <= 0) return null; const url = new URL(campaignChannelListUrl((item.id === 'whatsapp' ? 'whatsapp-personal' : item.id) as CampaignChannelId), 'https://x');
            return <Link to="/campaigns" search={Object.fromEntries(url.searchParams) as never} aria-label={`היסטוריית קמפיינים ב${item.label}`} title="היסטוריית הקמפיינים" className="absolute left-2 top-1.5 flex items-center gap-0.5 text-xs font-semibold tabular-nums text-foreground/80 hover:underline">
              {n === 1 ? 'קמפיין אחד' : `${n.toLocaleString('he-IL')} קמפיינים`}<ArrowHead className="h-3.5 w-3.5 text-gray-400" />
            </Link>; })()}
          <button type="button" onClick={() => { if (!showInventoryComingSoon(item.id)) onSelect(item.id); }} aria-label={`קמפיין ${item.label} חדש`} title={`קמפיין ${item.label} חדש`} className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full after:absolute after:-inset-2 after:content-[''] hover:opacity-80"><TonePlus tone={item.id} /></button></div>;
        })}
        <div className="relative"><Button asChild variant="outline" className="group relative h-auto min-h-36 w-full flex-col gap-3 whitespace-normal rounded-lg border-border bg-card p-4 text-center hover:border-primary hover:bg-accent [&_svg]:size-7"><Link to="/monitoring" aria-label="ניטור והתערבות בקבוצות"><span className="flex items-center gap-3"><BrandLogo platform="whatsapp" className="h-7 w-7" /><BrandLogo platform="facebook" className="h-7 w-7" /></span><span className="text-base font-semibold">ניטור והתערבות בקבוצות</span></Link></Button>{monitors > 0 && <Link to="/monitoring" aria-label="הניטורים הפעילים" title="הניטורים הפעילים" className="absolute left-2 top-1.5 flex items-center gap-0.5 text-xs font-semibold tabular-nums text-foreground/80 hover:underline">{monitors === 1 ? 'ניטור אחד' : `${monitors.toLocaleString('he-IL')} ניטורים`}<ArrowHead className="h-3.5 w-3.5 text-gray-400" /></Link>}<Link to="/monitoring" aria-label="ניטור חדש בקבוצות" title="ניטור חדש בקבוצות" className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full after:absolute after:-inset-2 after:content-[''] hover:opacity-80"><TonePlus tone="monitoring" /></Link></div>
      </div>}
    </section>
  );
}
