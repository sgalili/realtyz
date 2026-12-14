/**
 * Fictional demo properties. Every address, text and image here is invented and illustrated:
 * no real listing, agency, photo or watermark may ever appear in the demo workspace.
 */
const photos = (n: number) => [1, 2, 3, 4, 5, 6].map(k => `/demo/properties/p${n}-${k}.jpg`);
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
];
