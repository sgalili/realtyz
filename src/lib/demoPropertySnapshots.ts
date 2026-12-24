/**
 * Fictional demo properties. Every address, text and image here is invented and illustrated:
 * no real listing, agency, photo or watermark may ever appear in the demo workspace.
 */
/** How many photos each demo property has in public/demo/properties (hand picked: no text, logo, face or plan; small files). */
export const DEMO_PHOTO_COUNT: Record<number, number> = { 1: 5, 2: 5, 3: 6, 4: 6, 5: 5, 6: 6, 7: 5, 8: 5 };
const photos = (n: number) => Array.from({ length: DEMO_PHOTO_COUNT[n] ?? 5 }, (_, k) => `/demo/properties/p${n}-${k + 1}.jpg`);
const f = (property_type: string, total_floors: string | number, extra: Partial<Record<'mamad' | 'balcony' | 'parking' | 'elevator', boolean>> = {}) =>
  ({ mamad: true, balcony: true, parking: true, elevator: true, built_sqm: null, total_floors, property_type, ...extra });

export const demoPropertySnapshots = [
  { city: 'רעננה', address: 'שדרות הגפן', price: 4250000, rooms: 5, floor: 0, deal_type: 'sale', sqm: 180, features: f('קוטג׳', 2, { elevator: false }), photos: photos(1),
    description: 'קוטג׳ מומצא להדגמה: 5 חדרים, גינה פרטית מטופחת, סלון מרווח עם יציאה לפרגולה, מטבח פתוח וחניה כפולה. נכס זה אינו קיים ומשמש להצגת המערכת בלבד.' },
  { city: 'כפר סבא', address: 'רחוב התאנה', price: 2890000, rooms: 4, floor: 3, deal_type: 'sale', sqm: 105, features: f('דירה', 6), photos: photos(2),
    description: 'דירת 4 חדרים מומצאת להדגמה בבניין בוטיק: מרפסת שמש, ממ״ד, מעלית וחניה. הנכס, הכתובת והתמונות הם הדמיה בלבד.' },
  { city: 'הוד השרון', address: 'רחוב הרימון', price: 7800, rooms: 3, floor: 2, deal_type: 'rent', sqm: 82, features: f('דירה', 4), photos: photos(3),
    description: 'להשכרה, דירת 3 חדרים מומצאת להדגמה: משופצת, מרוהטת חלקית, מרפסת קטנה וכניסה גמישה. כל הפרטים הם הדמיה בלבד.' },
  { city: 'נתניה', address: 'רחוב הזית', price: 3650000, rooms: 5, floor: 11, deal_type: 'sale', sqm: 132, features: f('דירה', 14), photos: photos(4),
    description: 'דירת 5 חדרים מומצאת להדגמה בקומה גבוהה עם נוף פתוח, מרפסת גדולה, יחידת הורים ושתי חניות. נכס לדוגמה בלבד.' },
  { city: 'פתח תקווה', address: 'רחוב השקד', price: 6200, rooms: 2.5, floor: 1, deal_type: 'rent', sqm: 64, features: f('דירת גן', 3, { elevator: false }), photos: photos(5),
    description: 'להשכרה, דירת גן 2.5 חדרים מומצאת להדגמה עם חצר פרטית, מטבח חדש ומחסן. הנכס והתמונות הם הדמיה בלבד.' },
  { city: 'הרצליה', address: 'רחוב הדקל', price: 3950000, rooms: 4, floor: 8, deal_type: 'sale', sqm: 140, features: f('פנטהאוז', 8), photos: photos(6),
    description: 'פנטהאוז 4 חדרים מומצא להדגמה עם מרפסת גג גדולה, נוף פתוח, מטבח מעוצב וחניה כפולה. נכס זה אינו קיים ומשמש להצגת המערכת בלבד.' },
  { city: 'ראשון לציון', address: 'רחוב האלה', price: 2450000, rooms: 3.5, floor: 5, deal_type: 'sale', sqm: 92, features: f('דירה', 9), photos: photos(7),
    description: 'דירת 3.5 חדרים מומצאת להדגמה, מוארת ושמורה, עם מרפסת שמש, ממ״ד ומעלית. הנכס, הכתובת והתמונות הם הדמיה בלבד.' },
  { city: 'רמת השרון', address: 'רחוב הערבה', price: 9500, rooms: 4, floor: 3, deal_type: 'rent', sqm: 118, features: f('דופלקס', 4), photos: photos(8),
    description: 'להשכרה, דופלקס 4 חדרים מומצא להדגמה עם מרפסת גדולה, חדר עבודה וחניה. כל הפרטים הם הדמיה בלבד.' },
];
