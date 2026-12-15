import { describe, expect, it } from 'vitest';
import { cityFromText } from '../../supabase/functions/_shared/israelCities';
import { mapContact } from '../../supabase/functions/_shared/crmJsonImport';

describe('import keeps the buyer city', () => {
  it('reads a city from free text', () => {
    expect(cityFromText('3-4 חדרים הרצליה')).toBe('הרצליה');
    expect(cityFromText('מחפש בהוד השרון עד 2 מיליון')).toBe('הוד השרון');
    expect(cityFromText('פינוי בינוי עד 2.3 מיליון')).toBeNull();
  });
  it('fills the card city from the requirements when the row has none', () => {
    const { fields, preferences } = mapContact({ 'שם': 'ירדן שובל', 'טלפון': '0502001714', 'דרישות': '3-4 חדרים הרצליה עד 2600000' });
    expect(fields.city).toBe('הרצליה');
    expect(preferences).toEqual({ requirements: ['3-4 חדרים הרצליה עד 2600000'] });
    expect(mapContact({ name: 'x', phone: '0501111111', preferences: { requirements: ['3 חדרים רעננה'] } }).fields.city).toBe('רעננה');
    expect(mapContact({ name: 'x', phone: '0501111111', city: 'כפר סבא', notes: 'גם הרצליה' }).fields.city).toBe('כפר סבא');
  });
});
