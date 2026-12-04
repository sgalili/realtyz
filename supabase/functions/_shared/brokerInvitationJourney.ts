export type BrokerInvitationJourneyState = {
  broker_id: string;
  enabled: boolean;
  opted_out_at: string | null;
  outreach_message_id: string | null;
};

/** Only a missing journey may be restored from an accepted Meta invitation. */
export function canRestoreAcceptedBrokerInvitation(
  journey: BrokerInvitationJourneyState | null,
  acceptedInvitation: { broker_id: string; message_id: string | null } | null,
): acceptedInvitation is { broker_id: string; message_id: string } {
  return !journey && !!acceptedInvitation?.message_id;
}

/** A pre-existing opted-out/disabled journey is never revived by a reply. */
export function canAttachAcceptedInvitationToJourney(journey: BrokerInvitationJourneyState): boolean {
  return journey.enabled && !journey.opted_out_at && !journey.outreach_message_id;
}
