export type PersonalWaEntryIntent = 'personal' | 'contact' | 'group' | 'status';
export type PersonalWaEntryStage = 'trial_offer' | 'unpaid' | 'payment_pending' | 'link' | 'connected' | undefined;

export function personalWaEntryAction(stage: PersonalWaEntryStage, intent: PersonalWaEntryIntent) {
  return { intent, openSetup: stage !== 'connected' } as const;
}

export function personalWaRecipientKey(
  kind: 'groups' | 'contacts',
  workspace: string,
  userId: string | undefined,
  instanceId: string | null | undefined,
) {
  return [`personal-wa-${kind}`, workspace, userId, instanceId] as const;
}
