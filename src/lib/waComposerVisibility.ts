/** Keep the free-message draft verbatim without adopting another option's content. */
export function rememberWaFreeMessage(mode: string, body: string, previous: string) {
  return mode === 'free' ? body : previous;
}

/** One content editor per mode; active sessions must be loaded before showing their editor. */
export function canShowWaContentEditor(mode: string, activeRecipientsAvailable: boolean, propertySelected: boolean) {
  if (mode === 'active') return activeRecipientsAvailable;
  if (mode === 'property') return propertySelected;
  return mode === 'sent' || mode === 'free' || mode === 'drafts' || mode === 'precall' || mode === 'deal_update' || mode === 'brand';
}
