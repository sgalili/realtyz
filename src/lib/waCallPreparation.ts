/** UI readiness never grants recipient consent or initiates a call. */
export function waCallPreparationReady(topic: string, approvedConsentSelected: boolean) {
  return topic.trim().length > 0 && approvedConsentSelected;
}

export function canShowCampaignCallTechnicalDetails(authenticated: boolean, simulated: boolean, rolesResolved: boolean, isSuperAdmin: boolean) {
  return authenticated && !simulated && rolesResolved && isSuperAdmin;
}