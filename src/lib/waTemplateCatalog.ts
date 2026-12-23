import type { MetaWaTemplate } from '@/hooks/useMetaWaTemplates';

/** Audience a template is relevant to. Meta technical names stay untouched. */
export type WaTemplateAudience = 'broker' | 'owner' | 'developer' | 'private' | 'partner' | 'admin';

type CatalogEntry = { label: string; audiences: WaTemplateAudience[] };

/** Hebrew display names for approved Meta templates (technical name → UI label). */
export const WA_TEMPLATE_CATALOG: Record<string, CatalogEntry> = {
  invitation_to_realestate_brokers: { label: 'הזמנת מתווכים ל-TORAFF', audiences: ['admin'] },
  new_exclusive_listing_alert: { label: 'נכס בלעדי חדש', audiences: ['broker', 'owner', 'developer', 'admin'] },
  new_lead_immediate_response: { label: 'מענה מהיר ללקוח חדש', audiences: ['broker', 'developer', 'admin'] },
  new_lead_property_match: { label: 'נכס שמתאים ללקוח', audiences: ['broker', 'developer', 'admin'] },
  postviewing_feedback_request: { label: 'משוב אחרי סיור', audiences: ['broker', 'admin'] },
  reengagement: { label: 'חידוש קשר עם ליד', audiences: ['broker', 'owner', 'developer', 'partner', 'admin'] },
  property_open_house: { label: 'הזמנה ליום פתוח', audiences: ['broker', 'admin'] },
  property_price_update: { label: 'עדכון מחיר נכס', audiences: ['broker', 'admin'] },
  buyer_search_update: { label: 'עדכון חיפוש נכס', audiences: ['broker', 'admin'] },
  property_viewing_followup: { label: 'המשך אחרי ביקור', audiences: ['broker', 'admin'] },
  confirmation_to_visit_property: { label: 'אישור הגעה לסיור', audiences: ['broker', 'admin'] },
  city_alert_confirmation: { label: 'אישור התראות לעיר', audiences: ['broker', 'admin'] },
  rita_property_links: { label: 'קישורים לנכסים של ריטה', audiences: ['broker', 'admin'] },
  toraff_broker_onboarding: { label: 'קבלת פנים למתווך', audiences: ['admin'] },
  license_activated_published: { label: 'הרישיון אושר', audiences: ['admin'] },
  license_review_approved: { label: 'בדיקת רישיון אושרה', audiences: ['admin'] },
  license_review_pending: { label: 'רישיון בבדיקה', audiences: ['admin'] },
  license_review_rejected: { label: 'רישיון לא אושר', audiences: ['admin'] },
  hello_world: { label: 'הודעת בדיקה', audiences: ['admin'] },
};

/** Strips version/brand suffixes (e.g. "_2", "_v1", "_toraff", hex ids) to find the base template. */
function baseTemplateName(name: string): string {
  return name.replace(/_[0-9a-f]{12,}$/i, '').replace(/_toraff$/i, '').replace(/_v\d+$/i, '').replace(/\d+$/, '');
}

export function waTemplateLabel(name: string): string {
  if (name.startsWith('toraff_campaign_')) return /_female$/.test(name) ? 'התבנית שלי (פנייה לאישה)' : 'התבנית שלי';
  return WA_TEMPLATE_CATALOG[name]?.label ?? WA_TEMPLATE_CATALOG[baseTemplateName(name)]?.label ?? 'תבנית מאושרת';
}

/** Legacy brand names inside template bodies render as TORAFF in the UI. */
export function rebrandTemplateText(text: string): string {
  return String(text ?? '').replace(/realtyz(\s*ai)?|realtys|ריאלטיז|ריאלטיס/gi, 'TORAFF');
}

/** One entry per name+language (the cache can hold the same template for several workspaces). */
export function dedupeTemplates(templates: MetaWaTemplate[]): MetaWaTemplate[] {
  const seen = new Set<string>();
  return templates.filter((t) => {
    const key = `${t.name}|${t.language}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Only catalogued templates relevant to the given audience (admins see every catalogued one). */
export function templatesForAudience(templates: MetaWaTemplate[], audience: WaTemplateAudience): MetaWaTemplate[] {
  return dedupeTemplates(templates).filter((t) => {
    const entry = WA_TEMPLATE_CATALOG[t.name];
    if (!entry) return true;
    return audience === 'admin' || entry.audiences.includes(audience);
  });
}

export function audienceFromIdentity(label: string, isAdmin: boolean): WaTemplateAudience {
  if (isAdmin) return 'admin';
  if (label === 'מתווך') return 'broker';
  if (label === 'יזם' || label === 'קבלן') return 'developer';
  if (label === 'מפרסם') return 'owner';
  if (label === 'פרטי') return 'private';
  return 'partner';
}

/** Personalization tags offered in the message editor, per audience. */
export function personalizationTagsFor(audience: WaTemplateAudience): string[] {
  if (audience === 'broker' || audience === 'admin' || audience === 'developer') return ['[שם_פרטי]', '[עיר]', '[נכס]'];
    if (audience === 'owner') return ['[שם_פרטי]', '[נכס]'];
  return ['[שם_פרטי]'];
}

/** Extracts unique Israeli mobile numbers (normalized 9725XXXXXXXX) from free text. */
export function extractWhatsAppNumbers(text: string): string[] {
  const out = new Set<string>();
  const candidates = String(text ?? '').match(/\+?\d[\d\s\-().]{7,18}\d/g) ?? [];
  for (const raw of candidates) {
    let d = raw.replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = `972${d.slice(1)}`;
    if (/^9725\d{8}$/.test(d)) out.add(d);
  }
  return [...out];
}
