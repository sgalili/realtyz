export type PublicListingDraftFields = {
  listingId?: string;
  resumeStep?: number;
  publicationError?: string;
  importedListing?: Record<string, any> | null;
  /** מתווך / פרטי */
  publisherType: 'broker' | 'private' | 'developer' | '';
  /** Broker license entered at contact step; verified server-side after SMS. */
  brokerLicense?: string;
  /** Registry did not match; license photo sent to manual admin review, ad saved pending. */
  brokerLicenseReview?: boolean;
  dealType: 'sale' | 'rent' | '';
  propertyType: string;
  city: string;
  street: string;
  houseNumber: string;
  apartmentNumber: string;
  neighborhood: string;
  area: string;
  /** Free-text fallback address (kept for backwards compatibility). */
  address: string;
  rooms: string;
  floor: string;
  totalFloors: string;
  elevator: boolean;
  elevatorCount?: string;
  parkingCount?: string;
  balconyTypes?: string[];
  proximity?: string[];
  mamad?: boolean | null;
  storage?: boolean | null;
  bicycleStorage?: boolean | null;
  pets?: boolean | null;
  accessibility?: boolean | null;
  furnished?: boolean | null;
  viewType?: string;
  parking: boolean;
  balcony: boolean;
  condition: string;
  airDirections: string;
  openView: boolean;
  arnona: string;
  vaadBayit: string;
  builtSqm: string;
  gardenSqm: string;
  sqm: string;
  price: string;
  entryDate: string;
  /** 'immediate' = כניסה מיידית, 'date' = תאריך שנבחר, '' = לא צוין */
  entryMode?: 'immediate' | 'date' | '';
  description: string;
  contactName: string;
  contactWhatsapp: string;
  contactEmail: string;
  termsAccepted: boolean;
  ownerDeclarationAccepted?: boolean;
  marketingAccepted: boolean;
  commissionForm?: string;
  commissionWhatsapp?: string;
  commissionPhone?: string;
  commissionDeal?: string;
  commissionDealType?: 'percent' | 'fixed';
  /** False until the publisher manually sets the closing fee; undefined for saved/existing ads. */
  closingConfirmed?: boolean;
  limitForm?: string;
  limitWhatsapp?: string;
  limitPhone?: string;
  questionsWhatsapp?: string[];
  questionsPhone?: string[];
  formFields?: import('./leadTiers').LeadFormField[];
  commissionTermsAccepted?: boolean;
  importUrl?: string;
  reviewMode?: boolean;
  importSlide?: boolean;
  expandedStep?: string;
  wizardStep?: number;
};

export const EMPTY_PUBLIC_LISTING_DRAFT: PublicListingDraftFields = {
  publisherType: '',
  dealType: '',
  propertyType: '',
  city: '',
  street: '',
  houseNumber: '',
  apartmentNumber: '',
  neighborhood: '',
  area: '',
  address: '',
  rooms: '',
  floor: '',
  totalFloors: '',
  elevator: false,
  parking: false,
  balcony: false,
  condition: '',
  airDirections: '',
  openView: false,
  arnona: '',
  vaadBayit: '',
  builtSqm: '',
  gardenSqm: '',
  sqm: '',
  price: '',
  entryDate: '',
  entryMode: '',
  description: '',
  contactName: '',
  contactWhatsapp: '',
  contactEmail: '',
  termsAccepted: false,
  ownerDeclarationAccepted: false,
  marketingAccepted: false,
  commissionForm: '',
  commissionWhatsapp: '',
  commissionPhone: '',
  commissionDeal: '',
  commissionDealType: 'percent',
  closingConfirmed: false,
  limitForm: '',
  limitWhatsapp: '',
  limitPhone: '',
  commissionTermsAccepted: false,
};

export type PublicListingDraft = PublicListingDraftFields & {
  files: File[];
  videos?: File[];
  savedAt: number;
};

const DB_NAME = 'realtyz-public-listing-drafts';
const STORE = 'drafts';
const KEY = 'pending';
export const PUBLIC_LISTING_RESUME_KEY = 'realtyz-public-listing-resume';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savePublicListingDraft(fields: PublicListingDraftFields, files: File[], videos: File[] = [], scope = 'visitor') {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ ...fields, files, videos, savedAt: Date.now() }, `${KEY}:${scope}`);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  try { window.localStorage.setItem(PUBLIC_LISTING_RESUME_KEY, '1'); } catch { /* storage disabled */ }
}

export async function readPublicListingDraft(scope = 'visitor'): Promise<PublicListingDraft | null> {
  const db = await openDb();
  const value = await new Promise<PublicListingDraft | null>((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(`${KEY}:${scope}`);
    request.onsuccess = () => resolve((request.result as PublicListingDraft | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value ? { ...EMPTY_PUBLIC_LISTING_DRAFT, ...value } : null;
}

export async function clearPublicListingDraft(scope = 'visitor') {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(`${KEY}:${scope}`);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  try { window.localStorage.removeItem(PUBLIC_LISTING_RESUME_KEY); } catch { /* storage disabled */ }
}
