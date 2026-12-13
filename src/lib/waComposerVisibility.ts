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

/** The follow-up area appears only after an actual pick in the menu right before it. */
export function canShowFollowupAfterChoice(mode: string, picked: { property: boolean; template: boolean; savedItem: boolean; activeRecipients: boolean; content: string; recording: boolean }) {
  if (!mode) return false;
  if (mode === 'property') return picked.property;
  if (mode === 'templates') return picked.template;
  if (mode === 'drafts' || mode === 'sent') return picked.savedItem;
  if (mode === 'active') return picked.activeRecipients;
  if (mode === 'recorded') return picked.recording;
  return !!picked.content.trim();
}
