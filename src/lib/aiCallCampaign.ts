import { campaignServiceEstimate, type CampaignPrice } from './campaignServicePricing';

export function aiCallCampaignEstimate(prices: CampaignPrice[], recipients: number, minutes: number) {
  return campaignServiceEstimate('ai-call', prices, recipients, minutes * 60);
}

export function aiCallCampaignReady(voice: string, topic: string, points: string, goal: string, recipients: number, minutes: number) {
  return !!voice && !!topic.trim() && !!points.trim() && !!goal.trim() && recipients > 0 && Number.isInteger(minutes) && minutes >= 1 && minutes <= 30;
}