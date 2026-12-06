import { z } from 'zod';

export const TEMPLATE_GENDER_PAIR_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    male: { type: 'string', description: 'The original masculine Hebrew message, unchanged in meaning.' },
    female: { type: 'string', description: 'The same message with every recipient-facing form adapted to feminine Hebrew.' },
  },
  required: ['male', 'female'],
} as const;

const pairSchema = z.object({
  male: z.string().trim().min(30).max(1024),
  female: z.string().trim().min(30).max(1024),
}).strict();

/** AI drafts are validated before anything is submitted to Meta. */
export function parseTemplateGenderPair(value: unknown) {
  const pair = pairSchema.parse(value);
  if (/\{\{/.test(pair.male) || /\{\{/.test(pair.female)) throw new Error('בתבנית חדשה יש להזין טקסט מלא ללא משתנים');
  return pair;
}
