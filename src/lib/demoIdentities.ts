import h1 from '@/assets/demo-headshots/voter-01.jpg';
import h2 from '@/assets/demo-headshots/voter-02.jpg';
import h3 from '@/assets/demo-headshots/voter-03.jpg';
import h4 from '@/assets/demo-headshots/voter-04.jpg';
import h5 from '@/assets/demo-headshots/voter-05.jpg';
import h6 from '@/assets/demo-headshots/voter-06.jpg';
import h7 from '@/assets/demo-headshots/voter-07.jpg';
import h8 from '@/assets/demo-headshots/voter-08.jpg';
import h9 from '@/assets/demo-headshots/voter-09.jpg';
import h10 from '@/assets/demo-headshots/voter-10.jpg';
import h11 from '@/assets/demo-headshots/voter-11.jpg';
import h12 from '@/assets/demo-headshots/voter-12.jpg';
import h13 from '@/assets/demo-headshots/voter-13.jpg';
import h14 from '@/assets/demo-headshots/voter-14.jpg';
import h15 from '@/assets/demo-headshots/voter-15.jpg';
import h16 from '@/assets/demo-headshots/voter-16.jpg';
import h17 from '@/assets/demo-headshots/voter-17.jpg';
import h18 from '@/assets/demo-headshots/voter-18.jpg';
import h19 from '@/assets/demo-headshots/voter-19.jpg';
import h20 from '@/assets/demo-headshots/voter-20.jpg';
/** Demo-only numbers: 050, five zeros, then a two-digit suffix (e.g. 0500000034). */
export const demoPhone = (n: number) => `05000000${String(n % 100).padStart(2, '0')}`;
export const demoPersonas = {
  broker: { name: 'יואב כהן', gender: 'male', avatar: h1, office: 'TORAFF נדל״ן' , phone: demoPhone(1) },
  developer: { name: 'אברהם לוי', gender: 'male', avatar: h3, office: 'הגנים מגורים' , phone: demoPhone(2) },
  marketing: { name: 'שרה ברק', gender: 'female', avatar: h10, office: 'פסגות שיווק' , phone: demoPhone(3) },
  owner: { name: 'רחל גפן', gender: 'female', avatar: h12, office: '' , phone: demoPhone(4) },
  buyer: { name: 'משה הדר', gender: 'male', avatar: h7, office: '' , phone: demoPhone(5) },
  affiliate: { name: 'אסתר שחר', gender: 'female', avatar: h15, office: '' , phone: demoPhone(6) },
} as const;
/** Fictional clients for the demo: 5 buyers, 6 sellers, 5 renters and 3 landlords, each with a gender matched portrait. */
export const demoContactIdentities = [
  { name: 'נועה אלמוג', gender: 'female', avatar: h5, phone: demoPhone(11), kind: 'buyer', city: 'כפר סבא', neighborhood: 'הירוקה', email: 'noa.almog@demo.toraff.co.il', budget: '2,600,000 עד 3,000,000', rooms: 4, notes: 'זוג צעיר עם תינוק, מחפשים 4 חדרים עם ממ״ד ומעלית, קרוב לגנים.' },
  { name: 'איתי ברקן', gender: 'male', avatar: h2, phone: demoPhone(12), kind: 'buyer', city: 'רעננה', neighborhood: 'נווה זמר', email: 'itay.barkan@demo.toraff.co.il', budget: '3,800,000 עד 4,400,000', rooms: 5, notes: 'רוצה קוטג׳ או דירת גן, חשוב לו מרחב עבודה בבית וחניה כפולה.' },
  { name: 'מיכל שקד', gender: 'female', avatar: h6, phone: demoPhone(13), kind: 'buyer', city: 'נתניה', neighborhood: 'עיר ימים', email: 'michal.shaked@demo.toraff.co.il', budget: '3,200,000 עד 3,700,000', rooms: 5, notes: 'מחפשת קומה גבוהה עם נוף לים, משכנתא מאושרת עקרונית.' },
  { name: 'דוד אורן', gender: 'male', avatar: h4, phone: demoPhone(14), kind: 'buyer', city: 'הוד השרון', neighborhood: 'גיל עמל', email: 'david.oren@demo.toraff.co.il', budget: '2,400,000 עד 2,900,000', rooms: 4, notes: 'משקיע, מחפש נכס עם תשואה טובה ושוכר קיים.' },
  { name: 'תמר גלבוע', gender: 'female', avatar: h9, phone: demoPhone(15), kind: 'buyer', city: 'פתח תקווה', neighborhood: 'כפר גנים', email: 'tamar.gilboa@demo.toraff.co.il', budget: '2,100,000 עד 2,500,000', rooms: 3, notes: 'דירה ראשונה, גמישה בשכונה, חשוב מרפסת.' },
  { name: 'יוסף רימון', gender: 'male', avatar: h8, phone: demoPhone(16), kind: 'seller', city: 'רעננה', neighborhood: 'שדרות הגפן', email: 'yosef.rimon@demo.toraff.co.il', budget: '4,250,000', rooms: 5, notes: 'מוכר את הקוטג׳ בשדרות הגפן, מעדיף כניסה בעוד חצי שנה.' },
  { name: 'יעל תדהר', gender: 'female', avatar: h10, phone: demoPhone(17), kind: 'seller', city: 'כפר סבא', neighborhood: 'רחוב התאנה', email: 'yael.tidhar@demo.toraff.co.il', budget: '2,890,000', rooms: 4, notes: 'עוברת לדירה גדולה יותר, פתוחה למשא ומתן סביר.' },
  { name: 'אלון שגיא', gender: 'male', avatar: h13, phone: demoPhone(18), kind: 'seller', city: 'נתניה', neighborhood: 'רחוב הזית', email: 'alon.sagi@demo.toraff.co.il', budget: '3,650,000', rooms: 5, notes: 'מוכר דירת 5 חדרים בקומה 11, רוצה בלעדיות לשלושה חודשים.' },
  { name: 'דנה פרחי', gender: 'female', avatar: h11, phone: demoPhone(19), kind: 'seller', city: 'הרצליה', neighborhood: 'רחוב הדקל', email: 'dana.prahi@demo.toraff.co.il', budget: '3,100,000', rooms: 4, notes: 'שוקלת למכור, מבקשת הערכת שווי לפני החלטה.' },
  { name: 'עומר נחמיאס', gender: 'male', avatar: h14, phone: demoPhone(20), kind: 'renter', city: 'הוד השרון', neighborhood: 'מרכז', email: 'omer.nahmias@demo.toraff.co.il', budget: '7,000 עד 8,000', rooms: 3, notes: 'מחפש להשכרה ליד תחבורה ציבורית, כניסה בחודש הבא.' },
  { name: 'שירה ליבנה', gender: 'female', avatar: h12, phone: demoPhone(21), kind: 'renter', city: 'פתח תקווה', neighborhood: 'כפר גנים', email: 'shira.livne@demo.toraff.co.il', budget: '5,500 עד 6,500', rooms: 2.5, notes: 'מחפשת דירת גן קטנה עם חצר, יש לה כלב קטן.' },
  { name: 'רועי אלון', gender: 'male', avatar: h16, phone: demoPhone(22), kind: 'renter', city: 'כפר סבא', neighborhood: 'הירוקה', email: 'roei.alon@demo.toraff.co.il', budget: '6,500 עד 7,500', rooms: 3, notes: 'זוג עם ילד, מחפשים 3 חדרים ליד בית ספר.' },
  { name: 'הילה מרום', gender: 'female', avatar: h15, phone: demoPhone(23), kind: 'renter', city: 'רעננה', neighborhood: 'לב הפארק', email: 'hila.marom@demo.toraff.co.il', budget: '8,000 עד 9,500', rooms: 4, notes: 'משפחה, מחפשים 4 חדרים לשנתיים לפחות.' },
  { name: 'גיל פז', gender: 'male', avatar: h20, phone: demoPhone(24), kind: 'renter', city: 'נתניה', neighborhood: 'עיר ימים', email: 'gil.paz@demo.toraff.co.il', budget: '6,000 עד 7,000', rooms: 3, notes: 'עובר לעבודה חדשה באזור, צריך דירה מרוהטת.' },
  { name: 'אורית זהבי', gender: 'female', avatar: h17, phone: demoPhone(25), kind: 'landlord', city: 'הוד השרון', neighborhood: 'רחוב הרימון', email: 'orit.zehavi@demo.toraff.co.il', budget: '7,800', rooms: 3, notes: 'משכירה את הדירה ברחוב הרימון, מחפשת שוכרים לטווח ארוך.' },
  { name: 'משה דקל', gender: 'male', avatar: h3, phone: demoPhone(26), kind: 'landlord', city: 'פתח תקווה', neighborhood: 'רחוב השקד', email: 'moshe.dekel@demo.toraff.co.il', budget: '6,200', rooms: 2.5, notes: 'משכיר דירת גן, מעדיף שוכרים ללא עישון.' },
  { name: 'רונית שחם', gender: 'female', avatar: h18, phone: demoPhone(27), kind: 'landlord', city: 'רמת השרון', neighborhood: 'רחוב הערבה', email: 'ronit.shaham@demo.toraff.co.il', budget: '6,900', rooms: 3, notes: 'משכירה דירה משופצת, מבקשת ערבויות מלאות.' },
  { name: 'אבי כרמל', gender: 'male', avatar: h7, phone: demoPhone(28), kind: 'seller', city: 'ראשון לציון', neighborhood: 'רחוב האלה', email: 'avi.carmel@demo.toraff.co.il', budget: '2,450,000', rooms: 3.5, notes: 'מוכר דירת 3.5 חדרים, גמיש במועד הפינוי.' },
  { name: 'מירב אשכנזי', gender: 'female', avatar: h19, phone: demoPhone(29), kind: 'seller', city: 'כפר סבא', neighborhood: 'רחוב ויצמן', email: 'merav.ashkenazi@demo.toraff.co.il', budget: '2,350,000', rooms: 3, notes: 'כתבה בוואטסאפ שהיא רוצה למכור עד סוף הרבעון. ריטה זיהתה את הנכס וממתינה לאישור.' },
] as const;
