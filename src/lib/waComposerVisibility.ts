/** One content editor per mode; active sessions must be loaded before showing their editor. */
export function canShowWaContentEditor(mode: string, activeRecipientsAvailable: boolean, propertySelected: boolean) {
  if (mode === 'active') return activeRecipientsAvailable;
  if (mode === 'property') return propertySelected;
  return mode === 'free' || mode === 'recorded' || mode === 'drafts' || mode === 'precall' || mode === 'deal_update' || mode === 'brand';
}
