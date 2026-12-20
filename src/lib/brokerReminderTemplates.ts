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

/** v2: the next step is signing in (no recorded message offer), with a tracked login button under the text. */
export const BROKER_REMINDER_V2 = {
  male: { language: 'he', body: 'היי {{1}}, כאן ריטה מצוות TORAFF. שמתי לב שעוד לא נכנסת לחשבון שפתחנו לך. הנכסים שלך כבר מחכים שם, ונשאר רק להיכנס ולראות. נכנסים בלחיצה למטה.' },
  female: { language: 'he', body: 'היי {{1}}, כאן ריטה מצוות TORAFF. שמתי לב שעוד לא נכנסת לחשבון שפתחנו לך. הנכסים שלך כבר מחכים שם, ונשאר רק להיכנס ולראות. נכנסים בלחיצה למטה.' },
} as const;
export const BROKER_REMINDER_V2_BUTTON = { text: 'כניסה למערכת', url: 'https://toraff.co.il/l/{{1}}', example: 'abc123def' } as const;
export const brokerReminderV2Name = (gender: unknown) => `toraff_broker_nonresponse_${normalizeRitaGender(gender)}_v2`;

/** Request body to submit v2 to Meta for one gender. */
export function prepareBrokerReminderV2Submission(gender: unknown) {
  const resolved = normalizeRitaGender(gender);
  const draft = BROKER_REMINDER_V2[resolved];
  return {
    name: brokerReminderV2Name(resolved), language: draft.language, category: 'MARKETING',
    components: [
      { type: 'BODY', text: draft.body, example: { body_text: [[resolved === 'female' ? 'ישראלה' : 'ישראל']] } },
      { type: 'BUTTONS', buttons: [{ type: 'URL', text: BROKER_REMINDER_V2_BUTTON.text, url: BROKER_REMINDER_V2_BUTTON.url, example: [`https://toraff.co.il/l/${BROKER_REMINDER_V2_BUTTON.example}`] }] },
    ],
  };
}

/** The approved v2 for this gender, with exactly the body and the one login URL button. */
export function verifiedBrokerReminderV2(templates: BrokerReminderMetaTemplate[], gender: RitaGender) {
  const name = brokerReminderV2Name(gender);
  const draft = BROKER_REMINDER_V2[gender];
  return templates.find(t => t.name === name && t.status === 'APPROVED' && t.language === draft.language
    && t.components?.length === 2 && t.components[0]?.type === 'BODY' && t.components[0]?.text === draft.body
    && t.components[1]?.type === 'BUTTONS');
}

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