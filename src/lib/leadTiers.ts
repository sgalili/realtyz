// Lead tiers for partner marketing.
//
// A tier is ACTIVE purely because the publisher typed a price into it — there
// are no manual toggles. The contact methods shown on the public property page
// are derived from those prices:
//
//   Level 1 (mandatory)  digital lead  — name + phone form
//   Level 2 (optional)   WhatsApp chat with Rita (hides the name/phone form)
//   Level 3 (optional)   phone conversation
//   Level 4 (optional)   deal closing — licensed real-estate agents only

/** Extra screening questions beyond the first three cost this much each. */
export const EXTRA_QUESTION_COST = 10;

export type LeadFormFieldType = 'text' | 'yesno' | 'single' | 'multi' | 'number' | 'date';
export type LeadFormField = { id: string; label: string; type: LeadFormFieldType; required: boolean; options?: string[] };
export const FORM_FIELD_TYPE_LABELS: Record<LeadFormFieldType, string> = {
  text: 'טקסט חופשי', yesno: 'כן / לא', single: 'בחירה יחידה', multi: 'בחירה מרובה', number: 'מספר', date: 'תאריך',
};

/** Keep only complete fields (label, and at least two options for choices). */
export function cleanFormFields(fields: LeadFormField[] | undefined | null): LeadFormField[] {
  return (fields ?? []).map((f) => ({ ...f, label: f.label.trim(), options: (f.options ?? []).map((o) => o.trim()).filter(Boolean) }))
    .filter((f) => f.label && (!(f.type === 'single' || f.type === 'multi') || (f.options?.length ?? 0) >= 2))
    .slice(0, 20);
}

export type LeadContactOptions = {
  digital?: boolean;
  whatsapp?: boolean;
  phone?: boolean;
  questions?: string[];
  questions_phone?: string[];
  form_fields?: LeadFormField[];
  /** Set when the owner chose the visible buttons by hand; only then may a false hide a button. */
  manual_visibility?: boolean;
  /** Rita's handling per contact button of this property: mode, the WhatsApp it answers from, and in whose name. */
  automation?: Partial<Record<'digital' | 'whatsapp' | 'phone', { mode: 'off' | 'semi' | 'autopilot'; account: 'self' | 'rita'; identity: 'self' | 'rita' }>>;
};

export function defaultQuestions(dealType: string | null | undefined): string[] {
  return dealType === 'rent'
    ? ['מתי תרצו להיכנס לנכס?', 'מה התקציב החודשי שלכם?', 'כמה נפשות יגורו בנכס?']
    : ['מה התקציב שלכם לרכישה?', 'האם יש לכם אישור עקרוני למשכנתה?', 'מתי תרצו להיכנס לנכס?'];
}

/** Missing configuration gets defaults; an explicitly emptied list stays empty. */
export function resolveLeadQuestions(questions: unknown, dealType: string | null | undefined): string[] {
  return Array.isArray(questions) ? questions.filter((question): question is string => typeof question === 'string') : defaultQuestions(dealType);
}

/** How much a lead of this tier costs the publisher, questions included. */
export function leadCost(base: number, questions: string[]): number {
  const extra = Math.max(questions.filter((q) => q.trim()).length - 3, 0);
  return (Number(base) || 0) + extra * EXTRA_QUESTION_COST;
}

/**
 * Contact methods the public property page should show, derived from prices.
 * Level 2 replaces the name/phone form with the Rita WhatsApp button.
 */
export function deriveContactOptions(input: {
  tier1: number;
  tier2: number;
  tier3: number;
  questions: string[];
  questionsPhone: string[];
}): LeadContactOptions {
  const hasTier2 = input.tier2 > 0;
  return {
    digital: input.tier1 > 0,
    whatsapp: hasTier2,
    phone: input.tier3 > 0,
    questions: input.questions.filter((q) => q.trim()),
    questions_phone: input.questionsPhone.filter((q) => q.trim()),
  };
}
