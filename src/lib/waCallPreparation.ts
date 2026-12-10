/** UI readiness never initiates a call. */
export function waCallPreparationReady(topic: string, approvedConsentSelected: boolean, account: 'official' | 'personal' = 'official') {
  return topic.trim().length > 0 && (account === 'personal' || approvedConsentSelected);
}

export function canShowCampaignCallTechnicalDetails(authenticated: boolean, simulated: boolean, rolesResolved: boolean, isSuperAdmin: boolean) {
  return authenticated && !simulated && rolesResolved && isSuperAdmin;
}