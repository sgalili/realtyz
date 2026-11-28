import { z } from 'zod';
import { normalizePhoneForStorage } from './formatPhone';

const phone = z.string().trim().max(30).transform(normalizePhoneForStorage).refine(value => value === '' || /^972(?:5\d{8}|7\d{8}|[2-489]\d{7})$/.test(value), 'מספר הטלפון אינו תקין');
export const manualPendingOfficeSchema = z.object({
  requestId: z.string().uuid(),
  office: z.string().trim().min(2).max(120),
  name: z.string().trim().max(120),
  city: z.string().trim().max(100),
  license: z.string().trim().regex(/^$|^[1-9]\d{3,9}$/, 'מספר הרישיון אינו תקין'),
  phone,
  whatsapp: phone.refine(value => value === '' || /^9725\d{8}$/.test(value), 'יש להזין מספר וואטסאפ נייד תקין'),
  email: z.union([z.literal(''), z.string().trim().email('כתובת האימייל אינה תקינה').max(254)]).transform(value => value.toLowerCase()),
  gender: z.enum(['male', 'female']).default('male'),
});