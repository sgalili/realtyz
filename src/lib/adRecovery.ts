import { EMPTY_PUBLIC_LISTING_DRAFT, type PublicListingDraftFields } from './publicListingDraft';
import { activeLeadLimits } from './closingFee';
import { validFloorPair } from './propertyFormOptions';
import { cleanFormFields, defaultQuestions, deriveContactOptions } from './leadTiers';

export function preserveListingFeatures(saved: unknown, labels: string[]) {
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) return { ...saved, amenity_labels: labels };
  return [...labels, ...(Array.isArray(saved) ? saved.filter(value => value && typeof value === 'object') : [])];
}

/** Shared serialization keeps recovery and ordinary saves on the same schema. */
export function draftPricingPayload(draft: PublicListingDraftFields, savedOptions: Record<string, any> = {}) {
  const number = (value?: string) => Number(String(value ?? '').replace(/[^\d.]/g, '')) || 0;
  const tier1 = number(draft.commissionForm), tier2 = number(draft.commissionWhatsapp), tier3 = number(draft.commissionPhone);
  const limits = activeLeadLimits([tier1, tier2, tier3], { form: number(draft.limitForm), whatsapp: number(draft.limitWhatsapp), phone: number(draft.limitPhone) });
  const questions = draft.questionsWhatsapp ?? defaultQuestions(draft.dealType);
  const questionsPhone = draft.questionsPhone ?? questions;
  const options = { ...savedOptions, ...deriveContactOptions({ tier1, tier2, tier3, questions, questionsPhone }), lead_daily_limits: limits, form_fields: cleanFormFields(draft.formFields ?? savedOptions.form_fields) };
  return {
    affiliate_tier1_amount: tier1, affiliate_tier2_amount: tier2, affiliate_tier3_amount: tier3,
    affiliate_tier4_type: draft.commissionDealType ?? 'percent', affiliate_tier4_amount: number(draft.commissionDeal),
    daily_lead_cap: null, contact_options: options,
    features: { deal_closing_commission: { type: draft.commissionDealType ?? 'percent', value: number(draft.commissionDeal) }, lead_daily_limits: limits, screening_questions: { whatsapp: options.questions, phone: options.questions_phone } },
  };
}

export function missingAdFields(f: PublicListingDraftFields): string[] {
  return [!f.dealType && 'סוג עסקה', !f.propertyType && 'סוג נכס', !f.city.trim() && 'עיר', !(f.street.trim() || f.address.trim()) && 'כתובת', !(Number(f.price) > 0) && 'מחיר', !f.contactName.trim() && 'שם מפרסם', f.contactWhatsapp.replace(/\D/g, '').length < 9 && 'מספר ווטסאפ', !f.termsAccepted && 'אישור התקנון'].filter((v): v is string => Boolean(v));
}

/** Everything that must be complete before the publish button is enabled. */
export function missingPublishFields(f: PublicListingDraftFields, hasMedia: boolean, requireOwnerDeclaration = f.publisherType === 'private'): string[] {
  return [
    !f.publisherType && 'סוג מפרסם',
    !f.dealType && 'סוג עסקה',
    !f.propertyType && 'סוג נכס',
    !f.city.trim() && 'עיר',
    !(f.street.trim() || f.address.trim()) && 'כתובת',
    !validFloorPair(f.floor, f.totalFloors) && 'קומה',
    !f.rooms && 'חדרים',
    !(Number(f.price) > 0) && 'מחיר',
    !(Number(f.sqm) > 0 || Number(f.builtSqm) > 0) && 'שטח',
    !hasMedia && 'תמונה או סרטון',
    !f.contactName.trim() && 'שם מפרסם',
    f.contactWhatsapp.replace(/\D/g, '').length < 9 && 'מספר ווטסאפ',
    !(Number(f.commissionForm) > 0 || Number(f.commissionWhatsapp) > 0 || Number(f.commissionPhone) > 0 || Number(f.commissionDeal) > 0) && 'עמלה לפחות לסוג פנייה אחד',
    !(Number(f.commissionDeal) > 0) && 'עמלת סגירה',
    !f.termsAccepted && 'אישור התקנון',
    !f.commissionTermsAccepted && 'אישור מנגנון העמלות',
    requireOwnerDeclaration && !f.ownerDeclarationAccepted && 'הצהרת בעלות והרשאה',
  ].filter((v): v is string => Boolean(v));
}

export function listingToDraft(row: Record<string, any>): PublicListingDraftFields {
  const f = Array.isArray(row.features) ? row.features.find(value => value && typeof value === 'object') ?? {} : row.features || {};
  const a = row.attributes || {};
  const str = (v: unknown) => v == null ? '' : String(v);
  const options = row.contact_options ?? {};
  const limits = options.lead_daily_limits ?? f.lead_daily_limits ?? {};
  const closing = f.deal_closing_commission;
  return { ...EMPTY_PUBLIC_LISTING_DRAFT,
    elevatorCount: f.elevator_count, parkingCount: f.parking_count, balconyTypes: f.balcony_types, viewType: f.view_type,
    proximity: f.proximity ?? a.proximity ?? [], mamad: f.mamad ?? a.mamad ?? a.safe_room ?? null,
    storage: f.storage ?? a.storage ?? null, bicycleStorage: f.bicycle_storage ?? a.bicycle_storage ?? null,
    pets: f.pets ?? a.pets ?? null, accessibility: f.accessibility ?? a.accessibility ?? a.accessible ?? null,
    furnished: f.furnished ?? a.furnished ?? null,
    balcony: Boolean(f.balcony), openView: Boolean(f.open_view), entryDate: str(f.entry_date), entryMode: str(f.entry_date) === 'מיידית' ? 'immediate' : str(f.entry_date) ? 'date' : '',
    commissionForm: str(row.affiliate_tier1_amount), commissionWhatsapp: str(row.affiliate_tier2_amount), commissionPhone: str(row.affiliate_tier3_amount),
    commissionDeal: str(closing?.value ?? row.affiliate_tier4_amount), commissionDealType: closing?.type ?? row.affiliate_tier4_type ?? 'percent',
    limitForm: str(limits.form), limitWhatsapp: str(limits.whatsapp), limitPhone: str(limits.phone),
    questionsWhatsapp: options.questions ?? f.screening_questions?.whatsapp,
    questionsPhone: options.questions_phone ?? f.screening_questions?.phone ?? options.questions,
    formFields: options.form_fields ?? [],
    listingId: row.id, publisherType: f.publisher_type || '', dealType: row.deal_type || '', propertyType: f.property_type || a.property_type || '', city: row.city || '', address: row.address || '', street: f.street || '', houseNumber: row.house_number || '', neighborhood: row.neighborhood || '', price: row.asking_price > 0 ? str(row.asking_price) : '', rooms: str(row.rooms), sqm: str(row.sqm), floor: str(row.floor), totalFloors: str(f.total_floors || a.total_floors), condition: f.condition || a.condition || '', airDirections: str(f.air_directions || a.air_directions), description: row.long_description || row.description || '', contactName: f.contact_name || '', contactWhatsapp: f.contact_whatsapp || '', elevator: Boolean(row.elevator ?? f.elevator), parking: Boolean(row.parking ?? f.parking), importedListing: { ...row, photos: row.media_photos || (row.image_url ? [row.image_url] : []) }, publicationError: str(row.source_metadata?.publication_error || row.extraction_metadata?.publication_error), resumeStep: 3 };
}