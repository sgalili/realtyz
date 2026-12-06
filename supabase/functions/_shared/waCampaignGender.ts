/** Approved literals are immutable: choose a matching approved variant, never rewrite its body. */
export type ApprovedGenderTemplate = { name: string; language: string; status: string; body_text: string };
const family = (name: string) => name.replace(/_(male|female)$/, '');
const keys = (body: string) => [...new Set([...body.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(match => match[1]?.trim() ?? ''))].join('|');
export function approvedCampaignGenderTemplate<T extends ApprovedGenderTemplate>(selected: T, templates: T[], gender: unknown): T | null {
  const target = gender === 'female' ? 'female' : 'male';
  const variant = templates.find(row => row.name === `${family(selected.name)}_${target}` && row.language === selected.language && row.status === 'APPROVED' && keys(row.body_text) === keys(selected.body_text));
  if (variant) return variant;
  if (selected.status !== 'APPROVED') return null;
  if (/_female$/.test(selected.name) && target !== 'female' || /_male$/.test(selected.name) && target !== 'male') return null;
  // Clearly gendered approved wording needs the opposite approved variant.
  const opposite = target === 'female' ? /(?:^|[\s.,!?])(?:אתה|תרצה|מחפש|מעוניין|מוזמן)(?=[\s.,!?]|$)/u : /(?:^|[\s.,!?])(?:את|תרצי|מחפשת|מעוניינת|מוזמנת)(?=[\s.,!?]|$)/u;
  return opposite.test(selected.body_text) ? null : selected;
}
