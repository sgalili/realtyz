# דוח אבחון SEO, חשיפה ל-AI, ביצועים, נגישות ואבטחה

תאריך: 14.12.2026. הסריקה בוצעה על הקוד ב-main ועל האתר החי toraff.co.il, במובייל (390x844) ובדסקטופ (1366x900).

## מבנה ומערכת
- TanStack Start (React) על Cloudflare Workers דרך Lovable, עם Supabase לנתונים ולפונקציות.
- 104 קבצי ראוטים בתיקיית src/routes. רובם מסכי אפליקציה שמחייבים התחברות.
- **עמודים ציבוריים:** /, /landing, /what-is-toraff, /about-toraff, /faq, /pricing, /commission-mechanism, /contact, /terms, /privacy-policy, /public-listings, /affiliates, /auth, /p/$slug (נכס ציבורי).
- **הגדרת רינדור:** src/start.ts מגדיר `defaultSsr: false`. השרת מחזיר לכל כתובת שלד ריק (`<div aria-busy>`), וכל התוכן נבנה בדפדפן.
- **מצב הפלטפורמה:** brokers_only, למתווכים בלבד. הלוח הציבורי מוסתר, ולכן אין מלאי נכסים ציבורי לאינדוקס.

## מה קיים
| נושא | מצב |
|---|---|
| robots.txt | קיים (סטטי). מתיר הכל, עם הפניה ל-sitemap. אין התייחסות לבוטי AI ואין חסימה לנתיבים פרטיים (/api, /share, /sign) |
| sitemap.xml | קיים, סטטי, 5 כתובות בלבד. חסרים /faq, /pricing, /what-is-toraff, /contact, /about-toraff. אין lastmod |
| title ו-description | מוגדרים ב-head() לכל ראוט, אבל **לא נשלחים מהשרת** בגלל defaultSsr: false. בקוד המקור של כל עמוד מופיעים הכותרת והתיאור הכלליים של האתר. בדפדפן react-helmet מתקן אותם אחרי טעינה |
| canonical | נוצר רק בדפדפן (PlatformMetadata). לא קיים ב-HTML שהשרת מחזיר |
| Open Graph / Twitter | כלליים בשורש. og:url תמיד "/", ולכן שיתוף כל עמוד מציג את דף הבית. twitter:site מוגדר ל-@Lovable (שגוי) |
| schema.org | אין בכלל (0 בלוקים של JSON-LD) |
| llms.txt / llms-full.txt | אין (404) |
| RSS / humans.txt | אין (404) |
| נקודות קצה ציבוריות לתוכן | אין |
| קישורים לרשתות חברתיות | לא נמצאו כתובות פרופיל רשמיות בקוד |
| lang / dir | תקין: he / rtl |
| manifest ואייקונים | קיימים |

## היררכיית כותרות (אחרי רינדור בדפדפן)
- **ללא H1:** / ו-/public-listings.
- **שני H1:** /about-toraff, /pricing, /commission-mechanism, /terms, /privacy-policy. גם כותרת המעטפת וגם כותרת העמוד מסומנות כ-H1.
- **/landing:** הכותרת וה-title כלליים. יש 13 תמונות עם alt ריק (דקורטיביות, תקין), והן נטענות ב-lazy.

## תמונות ו-alt
- לא נמצאו תמונות ללא מאפיין alt בעמודים הציבוריים.
- התמונות ב-public קטנות (עד 78KB). og-brokers.png נשלח בלי Cache-Control.

## ביצועים
- **נכסי JS:** נשמרים במטמון לשנה (`immutable`). תקין.
- **דף הבית:** מוריד כ-800KB של JS ב-180 קבצים, ומגיע ל-networkidle אחרי כ-24 שניות, בעיקר בגלל בקשות נתונים מתמשכות.
- **גופנים:** חמש משפחות של Google Fonts נטענות בקובץ CSS חוסם רינדור. כולן בשימוש בקוד.
- **HTML:** נשלח עם no-cache. תקין לאפליקציה.
- code splitting קיים (lazy בכל העמודים).

## נגישות
- **שדות ללא תווית:** 2 שדות ב-/affiliates (מובייל ודסקטופ).
- **שני H1:** בעמודים שפורטו למעלה.
- **דף השגיאה הכללי:** בשורש (RootError) כתוב באנגלית ("This page didn't load", "Try again", "Go home").
- לא נמצאו כפתורים או קישורים ללא שם נגיש בעמודים הציבוריים.

## אבטחה (כותרות HTTP באתר החי)
| כותרת | מצב |
|---|---|
| Strict-Transport-Security | קיים |
| X-Content-Type-Options | קיים (nosniff) |
| Referrer-Policy | קיים (strict-origin-when-cross-origin) |
| Permissions-Policy | חסר |
| X-Frame-Options / frame-ancestors | חסר |
| Content-Security-Policy | חסר. לא הוספתי, כי מדיניות כזו עלולה לשבור Supabase, גופנים, פייסבוק ותשלומים בלי בדיקה מלאה |

## מה שבור
1. העמודים נשלחים מהשרת בלי כותרת, תיאור ו-canonical ייחודיים (defaultSsr: false).
2. og:url קבוע ל-"/" בכל העמודים.
3. twitter:site מצביע על @Lovable.
4. ה-sitemap חלקי וסטטי.
5. דף השגיאה באנגלית.
