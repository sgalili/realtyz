/** "מה שולחים?" opens Rita tools in the sibling actions panel without prop threading. */
export const RITA_ACTION_EVENT = 'toraff:wa-rita-action';
export type RitaActionKey = 'call' | 'ivr' | 'chat' | 'close';
export function openRitaAction(key: RitaActionKey) {
  window.dispatchEvent(new CustomEvent<RitaActionKey>(RITA_ACTION_EVENT, { detail: key }));
}
