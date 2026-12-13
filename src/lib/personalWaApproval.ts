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
  return null;
}

const AUDIENCE_WORDS = {
  contacts: ['איש קשר אחד', 'אנשי קשר'],
  groups: ['קבוצה אחת', 'קבוצות'],
  clients: ['לקוח אחד', 'לקוחות'],
} as const;

/** One short sentence that says what is sent, to whom, and the action the button takes. */
export function personalWaSummarySentence(input: {
  sendNow: boolean;
  audience: 'contacts' | 'groups' | 'story' | 'clients' | null;
  count: number;
  message: string;
  media: 'file' | 'audio' | null;
  repeat?: { every: number; unit: 'hours' | 'days'; times: number } | null;
}) {
  const action = input.sendNow ? 'שליחה מיידית' : 'הוספה לתור';
  const line = input.message.trim().split('\n')[0]!.trim();
  const preview = line.length > 40 ? `${line.slice(0, 40).trim()}…` : line;
  const attached = input.media === 'audio' ? 'הקלטה' : 'קובץ';
  const what = preview ? `"${preview}"${input.media ? ` עם ${attached} מצורף` : ''}` : input.media === 'audio' ? 'הקלטה' : 'קובץ';
  const words = input.audience && input.audience !== 'story' ? AUDIENCE_WORDS[input.audience] : null;
  const target = input.audience === 'story' ? 'לסטורי' : words ? `אל ${input.count === 1 ? words[0] : `${input.count.toLocaleString('he-IL')} ${words[1]}`}` : '';
  const repeat = input.repeat ? `, ${input.repeat.times} פעמים כל ${input.repeat.every} ${input.repeat.unit === 'days' ? 'ימים' : 'שעות'}` : '';
  return `${action} של ${what} ${target}${repeat}.`.replace(/\s+\./, '.').replace(/\s{2,}/g, ' ');
}
