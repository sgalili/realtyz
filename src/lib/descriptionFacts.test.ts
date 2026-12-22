import { describe, expect, it } from 'vitest';
import { factsFromDescription, mergeDescriptionFacts } from '../../supabase/functions/_shared/descriptionFacts';
import { rowHasFeature } from './leadTypeFilter';

describe('free text of an ad', () => {
  it('reads values and features, and respects negation', () => {
    const f = factsFromDescription('דירת 4.5 חדרים, 110 מ"ר, קומה 3 מתוך 8, שתי חניות בטאבו, ממ״ד, ללא מעלית, משופצת, כניסה מיידית');
    expect(f.rooms).toBe(4.5); expect(f.sqm).toBe(110); expect(f.floor).toBe(3); expect(f.totalFloors).toBe(8);
    expect(f.parkingSpacesCount).toBe(2);
    expect(f.features).toMatchObject({ parking: true, safe_room: true, elevator: false, renovated: true });
    expect(f.entranceImmediate).toBe(true);
  });
  it('never overrides structured values', () => {
    const row = mergeDescriptionFacts({ rooms: 3, sqm: null, floor: null, attributes: { elevator: true }, additional_details: {} }, factsFromDescription('4 חדרים 90 מטר ללא מעלית'));
    expect(row.rooms).toBe(3); expect(row.sqm).toBe(90); expect(row.attributes?.elevator).toBe(true);
  });
  it('filters see features written only in the text', () => {
    expect(rowHasFeature({ description: 'יש מחסן וחניה' }, 'storage')).toBe(true);
    expect(rowHasFeature({ description: 'אין מחסן' }, 'storage')).toBe(false);
  });
});
