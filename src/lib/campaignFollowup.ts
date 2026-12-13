import { z } from 'zod';
export const campaignFollowupSchema=z.object({mode:z.enum(['off','semi','autopilot']),identity:z.enum(['self','rita'])});
export type CampaignFollowup=z.infer<typeof campaignFollowupSchema>;
/** Semi automatic (a draft for the user's approval) is the default everywhere. */
export const DEFAULT_CAMPAIGN_FOLLOWUP:CampaignFollowup={mode:'semi',identity:'self'};
/** Configuration is never consent to a new external message. */
export function campaignFollowupRequiresApproval(value:CampaignFollowup){return value.mode!=='off';}