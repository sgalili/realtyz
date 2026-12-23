import { describe, expect, it } from 'vitest';
import { ALL_CLIENTS_PRESENTATION, CLIENT_TYPE_NAVIGATION, clientPageKindFromPath, clientPropertyOwnerKind, clientTypeCount, clientTypePresentation } from './clientTypePresentation';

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

  it('keeps the quick type switcher in the requested order', () => {
    expect(CLIENT_TYPE_NAVIGATION.map(item => item.label)).toEqual(['מוכרים', 'קונים', 'משכירים', 'שוכרים']);
  });

  it('uses actual client counts in the all-clients type switcher', () => {
    const counts = { sellerClients: 7, buyers: 11, landlordClients: 4, renters: 9 };
    expect(CLIENT_TYPE_NAVIGATION.map(item => clientTypeCount(item.kind, counts))).toEqual([7, 11, 4, 9]);
    expect(ALL_CLIENTS_PRESENTATION.plural).toBe('לקוחות');
  });

  it('uses the generated seller category when an existing card has no saved kind', () => {
    expect(clientPropertyOwnerKind(undefined, 'seller')).toBe('seller');
    expect(clientPropertyOwnerKind(null, 'landlord')).toBe('landlord');
  });

  it('does not infer property ownership from another saved client kind', () => {
    expect(clientPropertyOwnerKind('buyer', 'seller')).toBeNull();
    expect(clientPropertyOwnerKind(undefined, 'buyer')).toBeNull();
  });

  it('keeps generic terminology only outside the four locked pages', () => {
    expect(clientPageKindFromPath('/lead-crm')).toBeNull();
    expect(clientTypePresentation(undefined).addLabel).toBe('הוספת לקוח');
  });
});
