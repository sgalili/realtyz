import { z } from 'zod';
export const campaignFollowupSchema=z.object({mode:z.enum(['off','semi','autopilot']),identity:z.enum(['self','rita'])});
export type CampaignFollowup=z.infer<typeof campaignFollowupSchema>;
export const DEFAULT_CAMPAIGN_FOLLOWUP:CampaignFollowup={mode:'off',identity:'self'};
/** Configuration is never consent to a new external message. */
export function campaignFollowupRequiresApproval(value:CampaignFollowup){return value.mode!=='off';}