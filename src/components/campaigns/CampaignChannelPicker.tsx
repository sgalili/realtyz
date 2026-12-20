import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft } from 'lucide-react';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { Button } from '@/components/ui/button';
import { CampaignServiceIcon } from './CampaignServiceIcon';
import { useCampaignPricing } from '@/hooks/useCampaignPricing';
import { campaignServicePrice, formatCampaignCredits } from '@/lib/campaignServicePricing';
import { FacebookPageSelector } from './FacebookPageSelector';
import { inventoryToolLocked, showInventoryComingSoon } from '@/lib/inventoryCollection';
import { BrandLogo } from '@/components/social/BrandLogo';
import { Link } from '@tanstack/react-router';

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
  const { data: prices = [], isLoading, isError, refetch } = useCampaignPricing();
  const { data: sidebarCounts } = useSidebarCounts();
  /** Live and scheduled campaigns of a tile's channel; WhatsApp joins personal and official. */
  const channelCount = (id: DistributionChannel) => {
    const keys = id === 'whatsapp' ? ['whatsapp-personal', 'whatsapp-official'] : [id];
    const live = sidebarCounts?.campaignChannels as Record<string, number> | undefined;
    const planned = (sidebarCounts as { campaignScheduled?: Record<string, number> } | undefined)?.campaignScheduled;
    return keys.reduce((sum, k) => sum + (live?.[k] ?? 0) + (planned?.[k] ?? 0), 0);
  };
  const channel = DISTRIBUTION_CHANNELS.find((item) => item.id === selected);
  const price = channel ? campaignServicePrice(channel.id, prices) : null;
  const priceLabel = price ? <><span className="text-base font-bold text-foreground">{formatCampaignCredits(price.credits)}</span> ל{price.unit}</> : 'המחירון אינו זמין';
  const [heroHost, setHeroHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setHeroHost(document.getElementById('campaign-hero-back')); }, []);
  const back = channel ? <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label={backLabel} title={backLabel} className={heroHost ? 'h-10 w-10 shrink-0 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground' : 'shrink-0'}><ArrowLeft className={heroHost ? '!h-6 !w-6' : ''} strokeWidth={2.5} /></Button> : null;
  return (
    <section className="mx-auto w-full max-w-3xl space-y-6" dir="rtl">
      {heroHost ? back && createPortal(back, heroHost) : back}
      {channel && channel.id !== 'whatsapp' && <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="flex min-w-0 flex-1 items-center gap-2 text-xl font-bold text-foreground">
            <CampaignServiceIcon channel={channel.id} className="h-6 w-6 shrink-0" />
            <span className="min-w-0">{`קמפיין · ${channel.label}`}</span>
            <span className="ms-auto shrink-0 whitespace-nowrap text-sm font-normal text-muted-foreground">{priceLabel}</span>
          </h2>
        </div>
        {channel.id === 'facebook' && <FacebookPageSelector hideConnectButton />}
      </div>}
      {!channel && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {DISTRIBUTION_CHANNELS.map((item) => {
          const configured = campaignServicePrice(item.id, prices);
          return <Button key={item.id} type="button" variant="outline" onClick={() => { if (!showInventoryComingSoon(item.id)) onSelect(item.id); }} aria-label={`בחירת ${item.label}`}
            className="group relative h-auto min-h-36 flex-col gap-3 whitespace-normal rounded-lg border-border bg-card p-4 text-center hover:border-primary hover:bg-accent focus-visible:ring-primary [&_svg]:size-7">
            <CampaignServiceIcon channel={item.id} className="h-7 w-7" />
            <span className="flex flex-col items-center justify-center gap-1"><span className="text-base font-semibold">{item.label}</span>
            <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">{inventoryToolLocked(item.id) ? 'ייפתח בקרוב' : configured ? `${formatCampaignCredits(configured.credits)} ל${configured.unit}` : isLoading ? 'טוען מחיר…' : 'המחירון אינו זמין'}</span></span>
            {/* The arrow stays in its corner; the channel count sits right beside it, with no gap. */}
            <span dir="ltr" className="absolute left-2 top-1.5 flex items-center"><ArrowLeft className="!size-4 text-muted-foreground/60 transition-transform motion-safe:group-hover:-translate-x-1" aria-hidden />{sidebarCounts && <span className="text-sm font-extrabold tabular-nums text-foreground" title="קמפיינים פעילים ומתוזמנים בערוץ">{channelCount(item.id)}</span>}</span>
          </Button>;
        })}
        <Button asChild variant="outline" className="group relative h-auto min-h-36 flex-col gap-3 whitespace-normal rounded-lg border-border bg-card p-4 text-center hover:border-primary hover:bg-accent [&_svg]:size-7"><Link to="/monitoring" aria-label="ניטור והתערבות בקבוצות"><span className="flex items-center gap-3"><BrandLogo platform="whatsapp" className="h-7 w-7" /><BrandLogo platform="facebook" className="h-7 w-7" /></span><span className="text-base font-semibold">ניטור והתערבות בקבוצות</span><ArrowLeft className="absolute left-2 top-2 !size-4 text-muted-foreground/60" /></Link></Button>
      </div>}
      {isError && <Button variant="link" onClick={() => void refetch()}>טעינת המחירון מחדש</Button>}
    </section>
  );
}
