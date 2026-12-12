export const PERSONAL_WA_MESSAGE_CREDITS = 0;

/** Content validation is visible only after an attempted skip or an incomplete return. */
export function personalWaContentWarningVisible(attempted: boolean, hasContent: boolean) {
  return attempted && !hasContent;
}

export function personalWaSummaryVisible(step: number) {
  return step === 3;
}

export function confirmedPersonalWaChoice<T>(current: T, requested: T, confirmed: boolean): T {
  return confirmed ? requested : current;
}

export function personalWaEstimatedCredits(messages: number) {
  return Math.max(0, messages) * PERSONAL_WA_MESSAGE_CREDITS;
}

export type PersonalWaReadiness = { connected: boolean; source: boolean; story: boolean; recipientsReady: boolean; ownSources: boolean; content: boolean; uploading: boolean; callReady: boolean | null; paused: boolean };

/** The single first missing detail and the slide that completes it, or null when nothing is missing. */
export function personalWaMissing(state: PersonalWaReadiness): { text: string; step: number } | null {
  if (!state.connected) return { text: 'יש להשלים את חיבור הוואטסאפ האישי', step: 0 };
  if (!state.source) return { text: 'יש לבחור למי שולחים', step: 0 };
  if (!state.recipientsReady) return { text: 'יש לבחור לפחות נמען אחד', step: 1 };
  if (!state.ownSources) return { text: 'בבחירת כמה חשבונות אפשר לשלוח לאנשי קשר, לקבוצות או לסטורי בלבד', step: 1 };
  if (state.uploading) return { text: 'יש להמתין לסיום העלאת הקובץ', step: 2 };
  if (!state.content) return { text: 'יש להשלים את תוכן ההודעה', step: 2 };
  if (state.callReady === false) return { text: 'יש להשלים את נושא השיחה והתוכן לריטה', step: 3 };
  if (state.paused) return { text: 'התור מושהה. יש לבדוק את החיבור', step: 3 };
  return null;
}
