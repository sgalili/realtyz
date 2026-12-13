import type { CampaignFollowup } from '@/lib/campaignFollowup';
import { activityModeToFollowup, followupToActivityMode } from '@/lib/activityMode';
import { ActivityModeCubes } from './ActivityModeCubes';

export function CampaignFollowupControls({value,onChange}:{value:CampaignFollowup;onChange:(value:CampaignFollowup)=>void}){
 return <section aria-label="המשך ואופן הפעילות" className="space-y-2 border-b border-border pb-3 pt-1" dir="rtl"><h3 className="text-base font-semibold">המשך ואופן הפעילות</h3><ActivityModeCubes compact value={followupToActivityMode(value)} onChange={mode=>onChange(activityModeToFollowup(mode))}/></section>;
}
