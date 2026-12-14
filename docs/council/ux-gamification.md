# יועצת UX וגיימיפיקציה: מפרט המנוע

**בקוד היום:** Tailwind 4 עם טוקנים ב src/styles.css (brand-navy #0B2545, brand-deep, brand-gold #FFC800, success). מותקנים framer-motion ו motion (כפילות), canvas-confetti עם src/lib/celebrate.ts, driver.js. ב src/lib/rewardFeedback.ts יש AudioContext שנפתח רק אחרי מחווה. rita-shape-*.png הן גזירות קטנות. המגדר ב profiles.gender.

## ארכיטקטורה (src/components/explainer/)
- ExplainerHost: תור של חלונית אחת, החלטת פתיחה, סינון הרשאות, openTutorial.
- SpotlightOverlay: SVG mask עם חור סביב האלמנט וטבעת זהב פועמת; בלי יעד מחשיך הכול. מחליף את driver.js.
- ExplainerCard: על Radix Dialog (פוקוס, Escape, aria).
- ExplainerVideo: video muted playsInline loop, מתנגן כשנראה; בהפחתת תנועה כפתור הפעלה.
- RitaMascot: pose לפי התמונות הקיימות, mood enter/idle/cheer, CSS בלבד.
- ProgressDots, ExplainerFaq (אקורדיון רק כשיש פריטים), useExplainerSound (רק אחרי הקשה ראשונה, מושתק כברירת מחדל, כפתור רמקול).
- נתונים: TutorialStep = { target?, title:{m,f}, body:{m,f}, video?, rita?, faq?, celebrate? }.
- "אל תציג לי את זה יותר" בכל שלב ובכל דרך פתיחה.

## תנועה
- כניסה: scale 0.6→1, y 40→0, spring 420/22/0.9 (כ 450ms). יציאה 180ms.
- מעבר שלבים: החלקה של 24px, הכרטיס "נושם".
- החשכה: fade 250ms; החור עובר בין אלמנטים ב spring.
- טבעת פועמת: 1→1.08, מחזור 1.6s.
- ריטה: כניסה בקפיצה מהפינה, ריחוף ±4px, שמחה בשתי קפיצות.
- קונפטי רק ברגעי שיא, בצבעי המותג.
- הפחתת תנועה: fade קצר בלבד.

## עיצוב
- כרטיס: gradient מ brand-deep ל brand-navy, הילת זהב, טקסט לבן, מילות מפתח בזהב, כפתור ראשי זהב.
- החשכה: brand-deep ב 0.72 עם blur 2px.
- מובייל: רוחב עד 360px, radius 24, גובה מרבי 86dvh; הכרטיס בחצי הנגדי לחור.
- וידאו 9:16 (168x299) במסגרת טלפון עם קו זהב.
- כותרת 22/800, גוף 16/500, כפתורים 48px.
- ריטה 72px בולטת מעל פינת הכרטיס.

## תזמון
- פתיחה רק אחרי שהמסך התייצב והיעד נראה, ועוד 900ms; אחרי 5 שניות בלי יעד, כרטיס בלי זרקור.
- אף פעם מעל דיאלוג, מגירה, מקלדת פתוחה או צ׳אט עם ריטה.
- אחת בכל פעם, אחת אוטומטית לכל כניסה למסך, 60 שניות הפסקה אחרי סגירה.
- לא באמצע הקלדה או גלילה.
- סימני שאלה בכותרת כל מסך וליד פעולות שלא בוצעו; הסבר לפני פעולה כבועה קטנה.

## שמירה
- היום localStorage לכל דפדפן. המלצה: טבלה user_tutorial_state(user_id, tutorial_id, seen_at, dismissed_at, version) עם RLS, localStorage כמטמון. version מציג מחדש פעם אחת אחרי שינוי מהותי.
