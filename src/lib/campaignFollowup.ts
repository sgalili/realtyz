import { z } from 'zod';
export const campaignFollowupSchema=z.object({mode:z.enum(['off','semi','autopilot']),identity:z.enum(['self','rita'])});
export type CampaignFollowup=z.infer<typeof campaignFollowupSchema>;
export const DEFAULT_CAMPAIGN_FOLLOWUP:CampaignFollowup={mode:'off',identity:'self'};
export const FOLLOWUP_LABELS={off:'ללא המשך',semi:'חצי אוטומטי',autopilot:'אוטומטי מלא'} as const;
export const FOLLOWUP_IDENTITY_LABELS={self:'בשמי',rita:'בשם ריטה שתייצג אותי'} as const;
/** Configuration is never consent to a new external message. */
export function campaignFollowupRequiresApproval(value:CampaignFollowup){return value.mode!=='off';}