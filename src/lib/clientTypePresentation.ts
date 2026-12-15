export const CLIENT_PAGE_KINDS = ['seller', 'buyer', 'landlord', 'renter'] as const;
export type ClientPageKind = typeof CLIENT_PAGE_KINDS[number];

export const CLIENT_TYPE_NAVIGATION = [
  { kind: 'seller', label: 'מוכרים', path: '/clients/sellers' },
  { kind: 'buyer', label: 'קונים', path: '/clients/buyers' },
  { kind: 'landlord', label: 'משכירים', path: '/clients/landlords' },
  { kind: 'renter', label: 'שוכרים', path: '/clients/renters' },
] as const;

const PRESENTATION = {
  seller: {
    singular: 'מוכר', plural: 'מוכרים', addLabel: 'הוספת מוכר', importLabel: 'ייבוא מוכרים',
    dialogTitle: 'מוכר חדש', searchPlaceholder: 'חיפוש מוכרים', loadingLabel: 'טוען מוכרים...',
    emptyLabel: 'לא קיבלת מוכרים עדיין', noResultsLabel: 'לא נמצאו מוכרים', detailsTitle: 'פרטי הנכס', moneyLabel: 'מחיר מבוקש ₪',
  },
  buyer: {
    singular: 'קונה', plural: 'קונים', addLabel: 'הוספת קונה', importLabel: 'ייבוא קונים',
    dialogTitle: 'קונה חדש', searchPlaceholder: 'חיפוש קונים', loadingLabel: 'טוען קונים...',
    emptyLabel: 'לא קיבלת קונים עדיין', noResultsLabel: 'לא נמצאו קונים', detailsTitle: 'דרישות הקונה', moneyLabel: 'תקציב מבוקש ₪',
  },
  landlord: {
    singular: 'משכיר', plural: 'משכירים', addLabel: 'הוספת משכיר', importLabel: 'ייבוא משכירים',
    dialogTitle: 'משכיר חדש', searchPlaceholder: 'חיפוש משכירים', loadingLabel: 'טוען משכירים...',
    emptyLabel: 'לא קיבלת משכירים עדיין', noResultsLabel: 'לא נמצאו משכירים', detailsTitle: 'פרטי הנכס', moneyLabel: 'שכר דירה מבוקש ₪',
  },
  renter: {
    singular: 'שוכר', plural: 'שוכרים', addLabel: 'הוספת שוכר', importLabel: 'ייבוא שוכרים',
    dialogTitle: 'שוכר חדש', searchPlaceholder: 'חיפוש שוכרים', loadingLabel: 'טוען שוכרים...',
    emptyLabel: 'לא קיבלת שוכרים עדיין', noResultsLabel: 'לא נמצאו שוכרים', detailsTitle: 'דרישות השוכר', moneyLabel: 'שכר דירה מקסימלי ₪',
  },
} as const;

export const ALL_CLIENTS_PRESENTATION = {
  singular: 'לקוח', plural: 'לקוחות', addLabel: 'הוספת לקוח', importLabel: 'ייבוא לקוחות',
  dialogTitle: 'לקוח חדש', searchPlaceholder: 'חיפוש לקוחות', loadingLabel: 'טוען לקוחות...',
  emptyLabel: 'לא קיבלת לקוחות עדיין', noResultsLabel: 'לא נמצאו לקוחות', detailsTitle: 'פרטי הלקוח', moneyLabel: 'תקציב',
} as const;

export type ClientTypeCounts = {
  sellerClients?: number;
  buyers?: number;
  landlordClients?: number;
  renters?: number;
};

export function clientTypeCount(kind: ClientPageKind, counts?: ClientTypeCounts): number | undefined {
  if (!counts) return undefined;
  if (kind === 'seller') return counts.sellerClients;
  if (kind === 'buyer') return counts.buyers;
  if (kind === 'landlord') return counts.landlordClients;
  return counts.renters;
}

const GENERIC = {
  singular: 'ליד', plural: 'לידים', addLabel: 'הוספת ליד', importLabel: 'ייבוא לידים',
  dialogTitle: 'ליד חדש', searchPlaceholder: 'חיפוש לידים ואנשי קשר', loadingLabel: 'טוען לידים...',
  emptyLabel: 'לא קיבלת לידים עדיין', noResultsLabel: 'לא נמצאו לידים', detailsTitle: 'דרישות', moneyLabel: 'תקציב',
} as const;

export function isClientPageKind(value: unknown): value is ClientPageKind {
  return typeof value === 'string' && (CLIENT_PAGE_KINDS as readonly string[]).includes(value);
}

export function clientPropertyOwnerKind(savedKind: unknown, category: unknown): 'seller' | 'landlord' | null {
  if (savedKind === 'seller' || savedKind === 'landlord') return savedKind;
  if (savedKind !== null && savedKind !== undefined && savedKind !== '') return null;
  return category === 'seller' || category === 'landlord' ? category : null;
}

export function clientPageKindFromPath(pathname: string): ClientPageKind | null {
  if (pathname.startsWith('/clients/sellers')) return 'seller';
  if (pathname.startsWith('/clients/buyers')) return 'buyer';
  if (pathname.startsWith('/clients/landlords')) return 'landlord';
  if (pathname.startsWith('/clients/renters')) return 'renter';
  return null;
}

export function clientTypePresentation(kind?: unknown) {
  return isClientPageKind(kind) ? PRESENTATION[kind] : GENERIC;
}

/** Gendered singular client type label, e.g. משכירה for a woman who rents out a property. */
export function clientKindLabel(kind: string | null | undefined, female: boolean): string {
  const labels: Record<string, [string, string]> = {
    buyer: ['קונה', 'קונה'], seller: ['מוכר', 'מוכרת'], landlord: ['משכיר', 'משכירה'], renter: ['שוכר', 'שוכרת'],
    trader: ['משקיע', 'משקיעה'], broker: ['מתווך', 'מתווכת'], affiliate: ['שותף', 'שותפה'],
  };
  const pair = labels[String(kind ?? '')];
  return pair ? pair[female ? 1 : 0] : (female ? 'לקוחה' : 'לקוח');
}

/** Client types a card can switch to, labeled for the client's gender. */
export function clientKindOptions(female: boolean, brokersOnly: boolean): { kind: string; label: string }[] {
  return ['buyer', 'seller', 'renter', 'landlord', 'trader', 'broker', ...(brokersOnly ? [] : ['affiliate'])]
    .map(kind => ({ kind, label: clientKindLabel(kind, female) }));
}
