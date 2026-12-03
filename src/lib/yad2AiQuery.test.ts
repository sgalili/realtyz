import { describe, expect, it } from 'vitest';
import { buildYad2AiQuery } from './yad2AiQuery';

describe('Yad2 AI query composition', () => {
  it('includes the buyer core constraints and free-text preferences without CRM notes', () => {
    const query = buildYad2AiQuery({
      city: 'הרצליה', neighborhood: 'הרצליה הירוקה / נווה עובד', budget_max: 3400000,
      rooms: 4, floor_min: 1, floor_max: 3, parking: true, mamad: true,
      requirements: 'דירה חדשה לגמרי לא תמ״א', raw_details: 'טלפון 0500000000',
    });
    expect(query).toContain('הרצליה הירוקה / נווה עובד');
    expect(query).toContain('3,400,000');
    expect(query).toContain('לפחות 4 חדרים');
    expect(query).toContain('קומות 1 עד 3');
    expect(query).toContain('חניה');
    expect(query).toContain('ממ״ד');
    expect(query).toContain('לא תמ״א');
    expect(query).not.toContain('0500000000');
  });

  it('preserves a natural-language query when no structured criteria exist', () => {
    expect(buildYad2AiQuery({}, 'דירה עם נוף לים ברמת השרון')).toBe('דירה עם נוף לים ברמת השרון');
  });
});
