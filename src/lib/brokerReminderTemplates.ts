import { normalizeRitaGender, type RitaGender } from './ritaVoice';

/** Submission-ready drafts only. No template name here implies Meta approval. */
export const BROKER_REMINDER_DRAFTS = {
  male: {
    language: 'he',
    body: 'היי {{1}}, כאן ריטה מ-TORAFF. שמתי לב שעוד לא הספקת להמשיך את ההצטרפות שלך. מוכן שאשלח לך הודעה מוקלטת קצרה להדגמה ולהראות איך זה עובד עבורך?',
  },
  female: {
    language: 'he',
    body: 'היי {{1}}, כאן ריטה מ-TORAFF. שמתי לב שעוד לא הספקת להמשיך את ההצטרפות שלך. מוכנה שאשלח לך הודעה מוקלטת קצרה להדגמה ולהראות איך זה עובד עבורך?',
  },
} as const;

export function brokerReminderDraft(gender: unknown) {
  return BROKER_REMINDER_DRAFTS[normalizeRitaGender(gender)];
}

/** Prepared request body for the existing authorized Meta creation pattern; never executes a request. */
export function prepareBrokerReminderSubmission(gender: unknown) {
  const resolved = normalizeRitaGender(gender);
  const draft = brokerReminderDraft(resolved);
  return {
    name: `toraff_broker_nonresponse_${resolved}_v1`,
    language: draft.language,
    category: 'MARKETING',
    components: [{ type: 'BODY', text: draft.body, example: { body_text: [[resolved === 'female' ? 'ישראלה' : 'ישראל']] } }],
  };
}

export type BrokerReminderMetaTemplate = {
  name?: string;
  status?: string;
  language?: string;
  components?: { type?: string; text?: string }[];
};

/** Fail closed for placeholders, unapproved templates, wrong gender or extra media/buttons. */
export function verifiedBrokerReminderTemplate(
  templates: BrokerReminderMetaTemplate[], name: string, gender: RitaGender,
) {
  if (!/^[a-z][a-z0-9_]{0,511}$/.test(name) || /placeholder|approved_template_name/i.test(name)) return undefined;
  const draft = brokerReminderDraft(gender);
  return templates.find(template => template.name === name && template.status === 'APPROVED'
    && template.language === draft.language && template.components?.length === 1
    && template.components[0]?.type === 'BODY' && template.components[0]?.text === draft.body);
}