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
    emptyLabel: 'עדיין אין מוכרים', emptyHint: 'כאן יופיעו בעלי הנכסים שמוכרים דרכך. אפשר להוסיף מוכר או לייבא רשימה.', noResultsLabel: 'לא נמצאו מוכרים', detailsTitle: 'פרטי הנכס', moneyLabel: 'מחיר מבוקש ₪',
  },
  buyer: {
    singular: 'קונה', plural: 'קונים', addLabel: 'הוספת קונה', importLabel: 'ייבוא קונים',
    dialogTitle: 'קונה חדש', searchPlaceholder: 'חיפוש קונים', loadingLabel: 'טוען קונים...',
    emptyLabel: 'עדיין אין קונים', emptyHint: 'כאן יופיעו הלקוחות שמחפשים לקנות, וריטה תמצא להם נכסים מתאימים.', noResultsLabel: 'לא נמצאו קונים', detailsTitle: 'דרישות הקונה', moneyLabel: 'תקציב מבוקש ₪',
  },
  landlord: {
    singular: 'משכיר', plural: 'משכירים', addLabel: 'הוספת משכיר', importLabel: 'ייבוא משכירים',
    dialogTitle: 'משכיר חדש', searchPlaceholder: 'חיפוש משכירים', loadingLabel: 'טוען משכירים...',
    emptyLabel: 'עדיין אין משכירים', emptyHint: 'כאן יופיעו בעלי הנכסים שמשכירים דרכך. אפשר להוסיף משכיר או לייבא רשימה.', noResultsLabel: 'לא נמצאו משכירים', detailsTitle: 'פרטי הנכס', moneyLabel: 'שכר דירה מבוקש ₪',
  },
  renter: {
    singular: 'שוכר', plural: 'שוכרים', addLabel: 'הוספת שוכר', importLabel: 'ייבוא שוכרים',
    dialogTitle: 'שוכר חדש', searchPlaceholder: 'חיפוש שוכרים', loadingLabel: 'טוען שוכרים...',
    emptyLabel: 'עדיין אין שוכרים', emptyHint: 'כאן יופיעו הלקוחות שמחפשים לשכור, וריטה תמצא להם נכסים מתאימים.', noResultsLabel: 'לא נמצאו שוכרים', detailsTitle: 'דרישות השוכר', moneyLabel: 'שכר דירה מקסימלי ₪',
  },
} as const;

export const ALL_CLIENTS_PRESENTATION = {
  singular: 'לקוח', plural: 'לקוחות', addLabel: 'הוספת לקוח', importLabel: 'ייבוא לקוחות',
  dialogTitle: 'לקוח חדש', searchPlaceholder: 'חיפוש לקוחות', loadingLabel: 'טוען לקוחות...',
  emptyLabel: 'עדיין אין לקוחות', emptyHint: 'כאן יופיעו כל הלקוחות שלך: מוכרים, קונים, משכירים ושוכרים.', noResultsLabel: 'לא נמצאו לקוחות', detailsTitle: 'פרטי הלקוח', moneyLabel: 'תקציב',
} as const;

export type ClientTypeCounts = {
  sellerClients?: number;
  buyers?: number;
  landlordClients?: number;
  renters?: number;
  sellers?: number;
  landlords?: number;
  clients?: number;
};

/** Sellers or landlords with a client card: the same number the page's clients tab and list show (properties are counted apart). */
export function ownerPeopleCount(kind: 'seller' | 'landlord', counts?: ClientTypeCounts): number | undefined {
  if (!counts) return undefined;
  return kind === 'seller' ? counts.sellerClients ?? 0 : counts.landlordClients ?? 0;
}

/** All clients with a card, the same number the all clients list shows. */
export function allClientsCount(counts?: ClientTypeCounts): number | undefined {
  if (!counts) return undefined;
  return counts.clients ?? 0;
}

/** "clients/properties" for pages that hold both, a plain number otherwise. */
export function clientTypeCountLabel(kind: ClientPageKind | 'all', counts?: ClientTypeCounts): string {
  if (!counts) return '0';
  if (kind === 'all') return `${allClientsCount(counts) ?? 0}/${(counts.sellers ?? 0) + (counts.landlords ?? 0)}`;
  if (kind === 'seller') return `${ownerPeopleCount('seller', counts) ?? 0}/${counts.sellers ?? 0}`;
  if (kind === 'landlord') return `${ownerPeopleCount('landlord', counts) ?? 0}/${counts.landlords ?? 0}`;
  return String(clientTypeCount(kind, counts) ?? 0);
}

export function clientTypeCount(kind: ClientPageKind, counts?: ClientTypeCounts): number | undefined {
  if (!counts) return undefined;
  if (kind === 'seller') return ownerPeopleCount('seller', counts);
  if (kind === 'buyer') return counts.buyers;
  if (kind === 'landlord') return ownerPeopleCount('landlord', counts);
  return counts.renters;
}

const GENERIC = {
  singular: 'ליד', plural: 'לידים', addLabel: 'הוספת ליד', importLabel: 'ייבוא לידים',
  dialogTitle: 'ליד חדש', searchPlaceholder: 'חיפוש לידים ואנשי קשר', loadingLabel: 'טוען לידים...',
  emptyLabel: 'עדיין אין לקוחות', emptyHint: 'כאן יופיעו כל הלקוחות שלך: מוכרים, קונים, משכירים ושוכרים.', noResultsLabel: 'לא נמצאו לידים', detailsTitle: 'דרישות', moneyLabel: 'תקציב',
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
