export type CampaignMessageProperty = {
  id: string;
  property_title: string | null;
  address: string | null;
  city: string | null;
  rooms?: number | null;
  sqm?: number | null;
  asking_price?: number | null;
  deal_type?: string | null;
  image_url?: string | null;
  media_photos?: unknown;
};

/** The property's photos (https only), main photo first, without repeats: a repeat post can show a different one each time. */
export function campaignPropertyPhotos(property: CampaignMessageProperty): string[] {
  const photos = Array.isArray(property.media_photos) ? property.media_photos.filter((url): url is string => typeof url === 'string') : [];
  return [...new Set([property.image_url ?? '', ...photos].filter(url => /^https:\/\//i.test(url)))];
}

export function campaignMessagePropertyLabel(property: CampaignMessageProperty): string {
  return [property.property_title, property.address, property.city].filter(Boolean).join(' · ') || 'נכס ללא כותרת';
}

export function sameCampaignMessageContext(
  requested: { propertyId: string | null; workspaceId: string | null },
  current: { propertyId: string | null; workspaceId: string | null },
): boolean {
  return requested.propertyId === current.propertyId && requested.workspaceId === current.workspaceId;
}
/** Deterministic editable promo: only selected, authorized inventory facts. */
/** A group or story post speaks to everyone (no name, no personal greeting); a private message speaks to one person. */
export function campaignPropertyPromo(property: CampaignMessageProperty, audience: 'contact' | 'group' | 'status' = 'contact'): string {
  const location = [...new Set([property.address, property.city].filter(Boolean))].join(', ');
  const headline = [property.property_title, location].filter(Boolean).join(' · ') || 'נכס מהמאגר שלי';
  const facts = [
    property.rooms ? `${property.rooms} חדרים` : '',
    property.sqm ? `${property.sqm} מ״ר` : '',
    property.asking_price && property.asking_price > 0 ? `מחיר: ₪${property.asking_price.toLocaleString('he-IL')}` : '',
  ].filter(Boolean).join(' · ');
  const deal = property.deal_type === 'rent' ? 'להשכרה' : property.deal_type === 'sale' ? 'למכירה' : '';
  if (audience !== 'contact') {
    const intro = `🏡 נכס${deal ? ` ${deal}` : ''}${property.city ? ` ב${property.city}` : ''}`;
    return `${intro}\n${headline}${facts ? `\n${facts}` : ''}\nמחפשים או מכירים מישהו שזה מתאים לו? מוזמנים לשלוח לי הודעה פרטית לפרטים ולתיאום ביקור 🙂`;
  }
  return `שלום {שם}, רציתי להציע לך נכס${deal ? ` ${deal}` : ''} שעשוי להתאים לך:\n${headline}${facts ? `\n${facts}` : ''}\nאשמח לתת פרטים נוספים ולתאם ביקור. מתי נוח לך?`;
}
