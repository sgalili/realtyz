import { AudioLines, Phone } from 'lucide-react';
import { BrandLogo } from '@/components/social/BrandLogo';
import { cn } from '@/lib/utils';

/** AI phone calls always use the red handset; recorded phone messages always use the orange sound wave. */
export function CampaignServiceIcon({ channel, className = 'h-4 w-4' }: { channel: string; className?: string }) {
  if (channel === 'ai-call') return <Phone className={cn('shrink-0 text-call', className)} />;
  if (channel === 'ivr' || channel === 'voice') return <AudioLines className={cn('shrink-0 text-recorded', className)} />;
  return <BrandLogo platform={channel} className={className} />;
}
