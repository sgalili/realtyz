import { describe, expect, it } from 'vitest';
import { clientPageKindFromPath, clientTypePresentation } from './clientTypePresentation';

describe('isolated client-type presentation', () => {
  it.each([
    ['seller', '/clients/sellers', 'הוספת מוכר', 'ייבוא מוכרים', 'מוכר חדש', 'מחיר מבוקש ₪'],
    ['buyer', '/clients/buyers', 'הוספת קונה', 'ייבוא קונים', 'קונה חדש', 'תקציב מבוקש ₪'],
    ['landlord', '/clients/landlords', 'הוספת משכיר', 'ייבוא משכירים', 'משכיר חדש', 'שכר דירה מבוקש ₪'],
    ['renter', '/clients/renters', 'הוספת שוכר', 'ייבוא שוכרים', 'שוכר חדש', 'שכר דירה מקסימלי ₪'],
  ] as const)('uses only %s terminology on its locked page', (kind, path, addLabel, importLabel, dialogTitle, moneyLabel) => {
    expect(clientPageKindFromPath(path)).toBe(kind);
    expect(clientTypePresentation(kind)).toMatchObject({ addLabel, importLabel, dialogTitle, moneyLabel });
  });

  it('keeps generic terminology only outside the four locked pages', () => {
    expect(clientPageKindFromPath('/lead-crm')).toBeNull();
    expect(clientTypePresentation(undefined).addLabel).toBe('הוספת ליד');
  });
});
