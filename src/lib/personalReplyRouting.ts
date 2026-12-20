import { resolveRitaMode, workspaceRitaMode } from './ritaMode';
import { ritaIdentityFor, type RitaIdentity } from './ritaIdentity';

/**
 * Who answers a private message that arrived on a workspace's personal WhatsApp line, and how.
 * One rule for every send path (campaigns, single sends, shares, reminders, nudges), so the reply
 * always follows what the user chose and what the UI shows (LeadRitaModeBadge, RitaModeSelector):
 * 1. Rita paused for the workspace, or the client opted out: no answer.
 * 2. The client card says notify only (rita_mode off, or the legacy switch off): no answer, even after a campaign.
 * 3. A follow-up saved for the campaign message this chat answered (chosen at send time) decides.
 * 4. Otherwise the client card's mode (card, else workspace) and identity (card, else workspace) decide.
 * 5. No card and no saved choice: nothing is invented, no answer.
 * The answer always goes back on the same personal line; the line and identity are never switched here.
 */
export type PersonalReplyLead = { id: string; rita_mode: string | null; ai_autopilot: boolean | null; wa_opt_out?: boolean | null };
export type PersonalReplySettings = { rita_mode?: string | null; enable_ai_autopilot?: boolean | null; ai_paused?: boolean | null; extra?: unknown };
export type PersonalReplyCampaign = { batch: string; mode: string; identity: string };
export type PersonalReplyDecision =
  | { act: false; reason: 'paused' | 'opted_out' | 'lead_off' | 'campaign_off' | 'workspace_off' | 'no_choice' }
  | { act: true; mode: 'semi' | 'autopilot'; identity: RitaIdentity; batch: string; source: 'campaign' | 'lead' | 'inbox' };

export const LEAD_REPLY_BATCH_PREFIX = 'lead:';
/** A private message from someone who is not a client, when the owner chose to answer everyone on the personal line. */
export const INBOX_REPLY_BATCH_PREFIX = 'inbox:';

function extraOf(settings: PersonalReplySettings | null): Record<string, unknown> | undefined {
  const extra = settings?.extra;
  return extra && typeof extra === 'object' && !Array.isArray(extra) ? extra as Record<string, unknown> : undefined;
}

export function decidePersonalReply(input: { campaign: PersonalReplyCampaign | null; lead: PersonalReplyLead | null; settings: PersonalReplySettings | null; chatKey?: string }): PersonalReplyDecision {
  const { campaign, lead, settings, chatKey } = input;
  if (settings?.ai_paused) return { act: false, reason: 'paused' };
  if (lead?.wa_opt_out) return { act: false, reason: 'opted_out' };
  // An explicit notify only on the card is the strictest choice and wins over any older send-time choice.
  if (lead && resolveRitaMode(lead.rita_mode, lead.ai_autopilot, 'semi') === 'off') return { act: false, reason: 'lead_off' };
  if (campaign) {
    if (campaign.mode !== 'semi' && campaign.mode !== 'autopilot') return { act: false, reason: 'campaign_off' };
    return { act: true, mode: campaign.mode, identity: campaign.identity === 'rita' ? 'rita' : 'self', batch: campaign.batch, source: 'campaign' };
  }
  if (!lead) {
    // Off by default; once the owner turns it on, everyone who writes to the personal line is answered by the workspace mode.
    if (extraOf(settings)?.['personal_inbox_all'] !== true) return { act: false, reason: 'no_choice' };
    const inboxMode = workspaceRitaMode(settings ?? {});
    if (inboxMode === 'off') return { act: false, reason: 'workspace_off' };
    return { act: true, mode: inboxMode, identity: 'self', batch: `${INBOX_REPLY_BATCH_PREFIX}${chatKey ?? ''}`, source: 'inbox' };
  }
  const mode = resolveRitaMode(lead.rita_mode, lead.ai_autopilot, workspaceRitaMode(settings ?? {}));
  if (mode === 'off') return { act: false, reason: 'workspace_off' };
  return { act: true, mode, identity: ritaIdentityFor(extraOf(settings), [`lead:${lead.id}`]), batch: `${LEAD_REPLY_BATCH_PREFIX}${lead.id}`, source: 'lead' };
}

/** Last 9 digits of an Israeli phone or chat id ("972501234567@c.us", "050-123-4567"), or '' when too short. */
export function phoneLast9(value: string | null | undefined): string {
  const digits = String(value ?? '').split('@')[0]!.replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : '';
}

/** PostgREST ilike pattern that finds a phone ending in these digits even with dashes or spaces between them. */
export function phoneLast9Pattern(last9: string): string {
  return `%${last9.split('').join('%')}`;
}

/**
 * True when the user is in a live chat himself: within the window he typed on his phone after the contact wrote.
 * Then an automatic answer waits for approval instead (as after a campaign once he wrote himself).
 * A message he typed before the contact's first reply (a reminder sent from his phone) does not count.
 */
export function userIsChatting(rows: { direction: string; event_type: string; created_at: string }[], incomingAt: string, windowMs = 12 * 3_600_000): boolean {
  const since = Date.parse(incomingAt) - windowMs;
  let contactWrote = false;
  for (const row of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const at = Date.parse(row.created_at);
    if (at < since || at >= Date.parse(incomingAt)) continue;
    if (row.direction === 'in') contactWrote = true;
    else if (contactWrote && row.direction === 'out' && row.event_type === 'outgoingMessageReceived') return true;
  }
  return false;
}
