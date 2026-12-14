# דוח מסכם: SEO, חשיפה ל-AI, ביצועים, נגישות ואבטחה

תאריך: 14.12.2026. דוח האבחון המלא נמצא ב-docs/seo/AUDIT.md.

## מה השתנה
### SEO טכני (ענף claude/seo-technical)
- **רינדור בשרת:** src/start.ts עבר מ-`defaultSsr: false` ל-`'data-only'`. השרת שולח לכל עמוד את ה-head שלו: כותרת, תיאור, canonical, Open Graph ו-schema.org. הקומפוננטות עדיין נבנות בדפדפן בדיוק כמו קודם. ה-beforeLoad היחיד (הפניה מ-/tasks) רץ עכשיו גם בשרת.
- **מקור תוכן ציבורי אחד:** src/lib/site/publicSiteContent.ts מזין את המטא, ה-sitemap, ה-RSS, קובצי llms ונקודות הקצה.
- **head לכל עמוד ציבורי:** src/lib/site/seoHead.ts. ייחודיים לכל עמוד: title, description, canonical, og:url, og:image, twitter:*. נוסף robots index.
- **schema.org:** Organization ו-WebSite בכל העמודים, SoftwareApplication בדף הבית, BreadcrumbList בעמודים הפנימיים, FAQPage ב-/faq.
- **canonical של /about-toraff:** מפנה ל-/what-is-toraff, כי זה אותו תוכן.
- **מסכי חשבון:** כל מה שמשתמש ב-appRouteHead קיבל `noindex, follow`. זה כולל את /public-listings ואת /affiliates, שבמצב "מתווכים בלבד" אינם תוכן ציבורי.
- **twitter:site:** הוסר הערך השגוי `@Lovable`.
- **PlatformMetadata:** לא מוסיף יותר canonical ומטא כפולים בעמודים שהשרת כבר מטפל בהם.
- **שינוי בפונקציונליות קיימת:** public/robots.txt ו-public/sitemap.xml נמחקו, ובמקומם נתיבי שרת דינמיים.

### חשיפה למודלים ולמנועי חיפוש
| כתובת | תוכן |
|---|---|
| /robots.txt | מתיר את כל הבוטים, כולל GPTBot, ClaudeBot, PerplexityBot, Google-Extended ואחרים. חוסם נתיבים פרטיים וחד פעמיים (/api, /share, /sign, /i, /r, /go, /oauth, /demo ועוד), חוץ מנקודות התוכן הציבוריות |
| /sitemap.xml | כל העמודים הציבוריים, עם lastmod, changefreq ו-priority |
| /llms.txt | תקציר האתר, היכולות והקישורים החשובים |
| /llms-full.txt | כל התוכן הציבורי בקובץ אחד |
| /api/public/content.md | התוכן הציבורי ב-Markdown |
| /api/public/content.json | התוכן הציבורי ב-JSON |
| /rss.xml | פיד RSS אוטומטי של העמודים הציבוריים |
| /humans.txt | פרטי האתר |

כל התשובות נשמרות במטמון לשעה ופתוחות ל-CORS.

### ביצועים, נגישות ואבטחה (ענף claude/seo-perf-a11y-security)
- **כותרות אבטחה בכל תשובה (src/server.ts):** X-Content-Type-Options, Referrer-Policy, Permissions-Policy (מיקרופון ומצלמה לאתר עצמו בלבד) ו-X-DNS-Prefetch-Control. כותרת שהשרת המארח כבר שולח לא נדרסת.
- **preconnect:** נוסף לכתובת ה-Supabase, שממנה העמודים טוענים נתונים.
- **H1 אחד בכל עמוד:** לדף הבית נוסף H1 נסתר לקוראי מסך. מהעמודים המשפטיים הוסר H1 נסתר שהיה כפול לכותרת העליונה.
- **דפי שגיאה:** דף השגיאה בדפדפן ודף השגיאה מהשרת בעברית ומימין לשמאל (היו באנגלית).
- **מה כבר היה קיים ולא שיניתי:** code splitting (כל העמודים lazy), מטמון לשנה לקובצי JS, lazy loading ב-/landing, כותרות HSTS, nosniff ו-Referrer-Policy מה-CDN.

## מה נשאר לטפל ידנית
1. **רשתות חברתיות:** להוסיף את כתובות הפרופילים הרשמיים ב-`SITE.socialProfiles` (src/lib/site/publicSiteContent.ts). הן יופיעו אוטומטית ב-schema.org sameAs וב-content.json. לא מצאתי כתובות כאלה בקוד.
2. **תוכן העמוד בשרת:** גוף העמוד עדיין נבנה בדפדפן. Google קורא אותו, ובוטים של AI יקראו את /llms-full.txt ואת נקודות הקצה. רינדור מלא בשרת דורש בדיקה של כל מעטפת האפליקציה (קריאות ל-window, localStorage ולמצב הדמו), ולא בוצע.
3. **נכסים ב-sitemap:** במצב "מתווכים בלבד" אין לוח נכסים ציבורי. אם יופעל מצב הלוח, צריך להוסיף נכסים ציבוריים ל-sitemap ממקור מאושר לציבור.
4. **בלוג:** אין באתר. אם יתווסף, כדאי שיוזן לאותו מקור תוכן כדי שיופיע אוטומטית ב-sitemap, ב-RSS וב-llms.
5. **גופנים:** חמש משפחות Google Fonts נטענות בבת אחת. אפשר לצמצם משקלים ומשפחות אחרי החלטה עיצובית.
6. **Content-Security-Policy ו-frame-ancestors:** לא הוספתי. הם עלולים לשבור את התצוגה בעורך של Lovable, את Supabase, את פייסבוק ואת התשלומים. מומלץ להתחיל ב-Report-Only.
7. **/affiliates:** שני שדות בלי תווית נגישה. העמוד ישן ומסומן עכשיו noindex.
8. **טקסט ה-AboutToraff:** הוא משוכפל ב-ABOUT_SECTIONS. בשינוי טקסט צריך לעדכן את שני המקומות.

## דרישות מהשרת ומהדומיין
- **פרסום מ-Lovable.** אין מיגרציות ואין פונקציות Edge בשלבים האלה.
- **Google Search Console:** לשלוח מחדש את https://toraff.co.il/sitemap.xml אחרי הפרסום. גם ב-Bing Webmaster.
- **Cloudflare:** לוודא שאין כלל "Block AI bots" או "AI Labyrinth" פעיל. כלל כזה עוקף את robots.txt וחוסם את הבוטים שאיפשרנו.
- **קבצים סטטיים:** לוודא שאין עותק סטטי ישן של robots.txt או sitemap.xml במטמון של ה-CDN. אם יש, לבצע Purge אחרי הפרסום.
- **og-brokers.png:** כדאי להגדיר בשכבת ה-CDN מטמון ארוך לקבצים שב-public.
