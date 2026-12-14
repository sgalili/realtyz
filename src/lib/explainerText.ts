// Explainer text that follows the signed-in user's gender: a plain string, or male and female forms.
// Male is the default whenever the gender is unknown.
export type Gendered = string | { m: string; f: string };
export type ExplainerGender = 'male' | 'female';

export const genderText = (text: Gendered, gender: ExplainerGender | null | undefined): string =>
  typeof text === 'string' ? text : gender === 'female' ? text.f : text.m;

export const normalizeGender = (raw: unknown): ExplainerGender => (String(raw ?? '').toLowerCase().startsWith('f') || raw === 'נקבה' || raw === 'אישה' ? 'female' : 'male');

/** Fixed button labels of every explainer. */
export const EXPLAINER_BUTTONS = {
  next: 'הבא',
  prev: 'הקודם',
  done: 'הבנתי, יאללה',
  skip: { m: 'דלג', f: 'דלגי' },
  /** Ends the automatic guide for good; the question mark still brings it back. */
  never: 'הבנתי',
  start: { m: 'בוא נתחיל', f: 'בואי נתחיל' },
  soundOn: 'הפעלת צלילים',
  soundOff: 'השתקת צלילים',
  faq: 'שאלות ותשובות',
} as const;
