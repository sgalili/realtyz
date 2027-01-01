import { normalizeRitaGender } from './ritaVoice';

export const BROKER_CALL_DELAY_MS = 60_000;
export const BROKER_DEMO_MAX_SECONDS = 240;

export { outreachReply, isBrokerAutoReply, autoReplyPersonName } from '../../supabase/functions/_shared/brokerOutreachReply';

export function stripHebrewNiqqud(value: string): string {
  return value.normalize('NFKC').replace(/[\u0591-\u05C7]/g, '');
}

export function brokerPostInviteContext(gender: unknown, firstLoginAt: unknown, draftCount: number, sameLoginPhone = true) {
  return { gender: normalizeRitaGender(gender), hasLoggedIn: typeof firstLoginAt === 'string' && firstLoginAt.length > 0, hasSavedProperties: draftCount > 0, loginPhone: sameLoginPhone ? 'מספר הטלפון הזה' : 'מספר הטלפון הרשום לחשבון' };
}

export const BROKER_LOGIN_CTA_LABEL = 'כניסה לחשבון בחינם';

/** Reply button under the first message (Meta allows up to 20 characters); its tap is the link consent. */
export const BROKER_LINK_BUTTON_TITLE = 'שלחו לי קישור כניסה';

/** Short scannable first spec message; blank lines keep each emoji on its own paragraph. */
export const BROKER_SHORT_BENEFITS = [
  '🟢 חיבור הוואטסאפ האישי: פרסום אוטומטי של הנכסים בקבוצות וואטסאפ',
  '🔎 ניטור קבוצות וואטסאפ ופייסבוק לפי מילות מפתח, ואיתור קונים ומוכרים',
  '💬 מענה אוטומטי או חצי אוטומטי ללקוחות ולהודעות בקבוצות',
  '📢 פרסום אוטומטי לקבוצות פייסבוק',
  '🏠 התאמת נכסים חכמה ללקוחות',
] as const;

export function brokerLoginLinkQuestion(gender: unknown): string {
  return normalizeRitaGender(gender) === 'female' ? 'האם תרצי שאשלח לך קישור להתחברות?' : 'האם תרצה שאשלח לך קישור להתחברות?';
}


export const BROKER_INTEREST_QUESTION = 'לשלוח לך עכשיו קישור כניסה?';

/** With introduce, the reply to interest: the approved short pitch ending with the call to action; otherwise only the link question. */
export function brokerPostInviteText(firstName: string, gender: string | null, draftCount: number, _sameLoginPhone = true, introduce = false, _withButton = false) {
  if (!introduce) return brokerLoginLinkQuestion(gender);
  const female = normalizeRitaGender(gender) === 'female';
  const first = String(firstName ?? '').trim().split(/\s+/)[0] ?? '';
  const hello = /^[\u0590-\u05FF]{2,}$/.test(first) ? `היי ${first}` : 'היי';
  const ready = draftCount > 1 ? `החשבון מוכן ו${draftCount} הנכסים שלך כבר מחכים בו` : draftCount === 1 ? 'החשבון מוכן והנכס שלך כבר מחכה בו' : 'החשבון שלך כבר מוכן ומחכה לך';
  // Short and to the point: who is writing, what is already waiting, one question. The long pitch was too much after a first reply.
  const body = [
    `${hello}, כאן ריטה מTORAFF 👋`,
    `כבר עשיתי בשבילך את העבודה: ${ready}. הכול חינם, בלי מנוי ובלי כרטיס אשראי, ואני ${female ? 'מלווה אותך' : 'מלווה אותך'} בכל צעד.`,
    BROKER_INTEREST_QUESTION,
  ].join('\n\n');
  return stripHebrewNiqqud(body);
}

/** Immediate text acknowledgement so a WhatsApp message never waits silently for audio or a call. */
export function brokerSimulationAck(gender: unknown, stage: 'awaiting_login' | 'voice_sent', text: string): string {
  const female = normalizeRitaGender(gender) === 'female';
  if (stage === 'awaiting_login') {
    return `קיבלתי את ההודעה שלך. ${brokerLoginLinkQuestion(gender)}`;
  }
  return `קיבלתי. ${female ? 'תרצי' : 'תרצה'} שיחת הדגמה קצרה בטלפון? ${female ? 'כתבי' : 'כתוב'} "כן" ואני מתקשרת מיד.`;
}

export function brokerFollowupText(firstName: string, gender: unknown, loginLink: string, includeLoginLink = true): string {
  const female = normalizeRitaGender(gender) === 'female';
  const link = includeLoginLink ? `\n\n${BROKER_LOGIN_CTA_LABEL}:\n${loginLink}` : '';
  return stripHebrewNiqqud(`היי ${firstName.trim().split(/\s+/)[0] || ''}, ${female ? 'כדאי שתיכנסי' : 'כדאי שתיכנס'} עכשיו: החשבון שלך כבר מוכן, וייבאתי נכסים שמחכים לך בתוכו. ההרשמה חינם. כדאי לך להתחיל לעבוד עם הפרסום האוטומטי, סינון הלקוחות וההתאמות החכמות. זו הצעה חד פעמית של ריטה, והיא לא תישלח שוב.${link}`);
}

export function brokerDemoCallQuestion(gender: unknown): string {
  return normalizeRitaGender(gender) === 'female' ? 'האם תרצי שאתקשר אלייך לשיחת טלפון להדגמה?' : 'האם תרצה שאתקשר אליך לשיחת טלפון להדגמה?';
}

/** Written twin of the call question at the end of the recording, for brokers who stop listening early. */
export function brokerVoiceCallFollowup(gender: unknown): string {
  const female = normalizeRitaGender(gender) === 'female';
  return `רוצה לשמוע איך אני נשמעת בטלפון? ככה אדבר עם הלקוחות שלך, ${female ? 'ותוכלי' : 'ותוכל'} לתת לי משימות פשוט בשיחה. דקה אחת 🙂`;
}

export const BROKER_CALL_BUTTON_TITLE = 'איך אני נשמעת? 📞';

export function brokerVoiceIntro(firstName: string, gender: string | null, _draftCount: number, _propertyContext = '', sameLoginPhone = true, hasLoggedIn = false, includeDemoCallOffer = false): string {
  gender = normalizeRitaGender(gender);
  const greeting = firstName.trim().split(/\s+/)[0] || 'שלום';
  const female = gender === 'female';
  const inventory = 'חסכתי לך את העבודה החוזרת והמייגעת: יצרתי עבורך חשבון וכבר ייבאתי נכסים שמחכים לך בתוכו';
  const phone = sameLoginPhone ? 'מספר הטלפון הזה' : 'מספר הטלפון הרשום לחשבון';
  const welcome = female ? 'ברוכה הבאה, שמחה שהצטרפת!' : 'ברוך הבא, שמחה שהצטרפת!';
  const next = hasLoggedIn
    ? `${welcome} ראיתי שנכנסת לחשבון שלך, ואני שמחה שאנחנו יוצאים לדרך יחד. אנחנו נהיה צוות מנצח, ויחד ניתן לך יתרון משמעותי מול המתחרים. ${inventory}. ${female ? 'את מוכנה' : 'אתה מוכן'} לצאת לדרך עם הכלים שהכנו עבורך: פרסום נכסים בקבוצות פייסבוק, מענה וסינון לקוחות, התאמת נכסים ומעקב מסודר. אני זמינה עבורך במערכת.`
    : `${inventory}. ${female ? 'היכנסי' : 'היכנס'} לחשבון בקישור הכניסה כדי להתחיל לעבוד. ההצטרפות ללא עלות.`;
  const demoOffer = includeDemoCallOffer ? ` ${brokerDemoCallQuestion(gender)}` : '';
  return stripHebrewNiqqud(`היי ${greeting}, כאן ריטה מTORAFF. ${next} אני כאן בשבילך.${demoOffer}`);
}

export function brokerAlternativeCallOffer(gender: unknown): string {
  return `אין בעיה, לא אשלח הקלטה. במקום זה, דקה אחת בטלפון: ככה אדבר עם הלקוחות שלך, ${normalizeRitaGender(gender) === 'female' ? 'ותוכלי' : 'ותוכל'} לתת לי משימות פשוט בשיחה 🙂`;
}

export function invitedBrokerDemoCall(firstName: string, gender: string | null, draftCount: number) {
  gender = normalizeRitaGender(gender);
  const female = gender === 'female';
  const voice = brokerVoiceIntro(firstName, gender, draftCount);
  return {
    firstMessage: stripHebrewNiqqud(`שלום ${firstName.trim().split(/\s+/)[0] || ''}, אני ריטה מTORAFF. ביקשת שיחת הדגמה קצרה בעקבות ההזמנה. החשבון מוכן, והנכסים שייבאתי כבר מחכים לך בתוכו. אפשר להיכנס ולהתחיל לעבוד עכשיו.`),
    prompt: stripHebrewNiqqud(`מגדר הנמען נעול: ${female ? 'נקבה בלבד: את, היכנסי, תרצי, לך, שלך' : 'זכר בלבד: אתה, היכנס, תרצה, לך, שלך'}. אין ניחוש או ניסוח ניטרלי במקום המגדר. כל התשובות בעברית בלי ניקוד. מסלול ייעודי למתווך שקיבל הזמנה ועדיין לא התחבר. זו שיחת הדגמה שאושרה בוואטסאפ, עד ${BROKER_DEMO_MAX_SECONDS} שניות. אין להציג כניסה שכבר התרחשה. עובדות הכניסה והנכסים: ${voice} לעולם אל תבקשי מהמתווך להוסיף או לייבא נכס ראשון ואין לומר נתחיל בהוספת נכס ראשון. הנכסים כבר מחכים בחשבון והצעד הבא היחיד הוא כניסה לחשבון דרך קישור הכניסה (בלי להזכיר קוד, סיסמה או הרשמה). אל תחזרי על הצעת השיחה שכבר מתקיימת. אחרי אימות השם, שאלי שאלה אחת בכל פעם והקשיבי: באיזו מערכת הוא עובד היום, במה הוא מתמחה (מכירות או השכרות), ועל מה הולך לו הכי הרבה זמן ביום. לפי התשובות הציעי רק את הכלי המתאים: חיבור הוואטסאפ האישי לאיתור קבוצות וואטסאפ ציבוריות ופרסום בהן, ניטור מילות מפתח בקבוצות עם מענה אוטומטי, מענה ללקוחות בשמו, חתימה דיגיטלית על הסכם תיווך. אין לומר מאה קבוצות. אין שאלות על שותפים או רשת שותפים. אל תמציאי נכסים או פעולה שהצליחה. אין כלי שינוי או שליחה במסלול הזה. אם מבקשים להפסיק, סיימי מיד.`),
    maxDurationSeconds: BROKER_DEMO_MAX_SECONDS,
  };
}

export function shortBrokerDemoCall(firstName: string, gender: string | null) {
  gender = normalizeRitaGender(gender);
  const female = gender === 'female';
  return {
    firstMessage: stripHebrewNiqqud(`שלום ${firstName.trim().split(/\s+/)[0] || ''}, אני ריטה, העוזרת של TORAFF. זו שיחת הדגמה קצרה עם בינה מלאכותית, רק כדי לתת טעימה מהשיחה איתי. זה לא ייקח הרבה זמן. מה דעתך על המערכת עד עכשיו?`),
    prompt: stripHebrewNiqqud(`מגדר הנמען נעול: ${female ? 'נקבה בלבד: את, התחילי, תרצי, לך, שלך' : 'זכר בלבד: אתה, התחל, תרצה, לך, שלך'}. את ריטה, עוזרת דיגיטלית של TORAFF. כל התשובות בעברית בלי ניקוד. זו שיחת הדגמה שאושרה אחרי ההודעה הקולית, עד ${BROKER_DEMO_MAX_SECONDS} שניות, למתווך שכבר התחבר. אחרי אימות השם ברכי במשפט אחד על ההצטרפות, ואז שאלי שאלה אחת בכל פעם והקשיבי: באיזו מערכת הוא עובד היום, במה הוא מתמחה (מכירות או השכרות), על מה הולך לו הכי הרבה זמן ביום, והאם הוא משתמש בחתימות דיגיטליות. לפי התשובות הציעי רק את הכלי המתאים: איתור קבוצות וואטסאפ ציבוריות ופרסום בהן, ניטור מילות מפתח בקבוצות עם מענה אוטומטי, מענה ללקוחות בשמו, חתימה דיגיטלית, התאמת נכסים. אין לומר מאה קבוצות. אין שאלות על שותפים או רשת שותפים. לעולם אל תנחשי מגדר מהשם או מהקול. דברי בעברית קצרה וטבעית. לפני סיום שאלי אם יש עוד משהו שירצה לדעת וחכי לתשובה, ורק אז סיימי בתודה ובהזמנה לכתוב לריטה במערכת. לעולם אל תנתקי ביוזמתך. אם מבקשים להפסיק, סיימי מיד. אל תעדכני פרופיל, אל תשלחי הודעות ואל תפעילי כלים. אל תמציאי מידע. אין מקפים כפולים.`),
    maxDurationSeconds: BROKER_DEMO_MAX_SECONDS,
  };
}

export function canOverrideDemoCall(status: string, dueAt: string | null, now = Date.now()) {
  return status === 'pending' && dueAt !== null && now < Date.parse(dueAt);
}

export function brokerDialingText(gender: unknown): string {
  return `אין בעיה, אני מיד מתקשרת ${normalizeRitaGender(gender) === 'female' ? 'אלייך' : 'אליך'} 😊`;
}

/** The demo call met a busy line or no answer: say so, and that Rita tries once more in a few minutes. */
export function brokerCallMissedText(gender: unknown): string {
  const female = normalizeRitaGender(gender) === 'female';
  return `ניסיתי להתקשר ${female ? 'אלייך' : 'אליך'} עכשיו והקו היה תפוס או שלא נענה. אנסה שוב בעוד כ-10 דקות 🙂\nאם לא נוח עכשיו, אפשר לכתוב לי כאן מתי נוח לך.`;
}

export function brokerPostCallMessages(gender: unknown): [string, string] {
  const female = normalizeRitaGender(gender) === 'female';
  return [
    'שמחתי לשוחח איתך ולהכיר. אני שמחה שאנחנו יוצאים לדרך יחד.',
    `${female ? 'אל תשכחי' : 'אל תשכח'}, אני תמיד איתך בתפריט הימני של האפליקציה.`,
  ];
}

export function brokerPostCallSummary(gender: unknown, summary: string, loginLink: string, hasLoggedIn: boolean): string {
  const female = normalizeRitaGender(gender) === 'female';
  const points = summary.split(/\n+/).map(line => line.trim()).filter(Boolean).slice(0, 3).map(line => `• ${line.slice(0, 260)}`);
  // Already signed in: no login link again, only the one concrete next step.
  const next = hasLoggedIn
    ? `לחבר את הוואטסאפ האישי שלך בסריקת קוד אחת, כדי שאענה ללקוחות שלך. רוצה שאסביר איך?`
    : `${female ? 'היכנסי' : 'היכנס'} עם מספר הטלפון הרשום לחשבון וקוד האימות כדי להתחיל להשתמש בTORAFF.\n${loginLink}`;
  // Cost, said plainly: no subscription or monthly fee, gift credits to start, pay only for actions performed.
  const pricing = 'בלי דמי מנוי, בלי תשלום חודשי ובלי כרטיס אשראי. 20 קרדיטים מתנה כבר בחשבון ועוד 5 קרדיטים מתנה בכל יום, ומעבר לזה משלמים רק על פעולות שבוצעו בפועל.\nהמחירון המלא בקרדיטים: https://toraff.co.il/pricing';
  return stripHebrewNiqqud(`שמחתי לשוחח איתך!\n\nסיכום שיחת ההדגמה:\n${points.length ? points.join('\n') : 'שיחת ההדגמה שלך עם ריטה הסתיימה.'}\n\nכמה זה עולה:\n${pricing}\n\nהצעד הבא:\n${next}`);
}

/** Mandatory WhatsApp after every completed Rita phone call: brief summary, warm word and sidebar reminder. */
export function ritaPostCallMessage(gender: unknown, summary: string): string {
  const female = normalizeRitaGender(gender) === 'female';
  const points = summary.split(/\n+/).map(line => line.trim()).filter(Boolean).slice(0, 3).map(line => `• ${line.slice(0, 260)}`);
  return stripHebrewNiqqud(`תודה על השיחה!\n\nסיכום קצר:\n${points.length ? points.join('\n') : 'השיחה שלנו הסתיימה.'}\n\n${female ? 'היה לי כיף לדבר איתך, את עושה עבודה נהדרת.' : 'היה לי כיף לדבר איתך, אתה עושה עבודה נהדרת.'}\n${female ? 'זכרי' : 'זכור'}, אני תמיד כאן בשבילך בתפריט הצד של האפליקציה.`);
}

/** Signed-in broker sent something Rita could not classify: always answer with next steps. */
export function brokerSignedInAck(gender: unknown): string {
  const female = normalizeRitaGender(gender) === 'female';
  return `קיבלתי, תודה שכתבת. ${female ? 'כדי שאעזור לך הכי מהר, פתחי' : 'כדי שאעזור לך הכי מהר, פתח'} את התפריט הימני באפליקציה ${female ? 'ושאלי' : 'ושאל'} אותי שם, או ${female ? 'כתבי' : 'כתוב'} לי כאן במשפט אחד מה ${female ? 'את צריכה' : 'אתה צריך'}: נכסים, לקוחות, פרסום או שיחת הדגמה.`;
}

/** Instant text before the approved audio and link sequence, without teasing a recording. */
export function brokerLoginLinkPendingAck(gender: unknown): string {
  return 'מעולה, קיבלתי את האישור שלך. אני מכינה את הקישור לאזור האישי שלך.';
}

/** One immediate, respectful reply to a plain "no": thanks, the door stays open, no more approaches, and a clear way off the list. */
export function brokerDeclineFarewell(firstName: string | null | undefined, gender: unknown): string {
  const female = normalizeRitaGender(gender) === 'female';
  const first = String(firstName ?? '').trim().split(/\s+/)[0] ?? '';
  const name = /^[\u0590-\u05FF]{2,}$/.test(first) ? ` ${first}` : '';
  return stripHebrewNiqqud([
    `תודה רבה על התשובה${name}, אנחנו מכבדים את ההחלטה.`,
    `לא נשלח לך יותר תזכורות על ההזמנה. אם בעתיד ${female ? 'תרצי' : 'תרצה'} כלים שייעלו משמעותית את הפעילות העסקית שלך, אפשר פשוט לכתוב לי כאן.`,
    'רוצה שנסיר אותך לגמרי מהרשימה שלנו? אפשר להשיב "הסר".',
    'בהצלחה ולהתראות, ריטה',
  ].join('\n\n'));
}

/** The single confirmation after a removal word; nothing proactive follows it. */
/** A removal request: thanks, removed for good, one gentle look at the site, and the door stays open. */
/** Written Hebrew here reads the same for both genders. */
export function brokerRemovalConfirmation(_gender: unknown): string {
  return 'החשבון והנכסים שלך הוסרו לחלוטין מהמערכת ולא ניצור איתך קשר יותר. תודה על הזמן שלך.';
}

export function brokerLoginLinkDeclined(gender: unknown): string {
  const female = normalizeRitaGender(gender) === 'female';
  return `אין בעיה, לא אשלח כרגע קישור להתחברות. ${female ? 'אם תרצי' : 'אם תרצה'} קישור בהמשך, ${female ? 'כתבי' : 'כתוב'} לי כאן.`;
}

/** After an automatic WhatsApp reply: a short personal line that reaches the broker past the away message. */
export function brokerAutoReplyNudge(fullName: string | null | undefined, gender: unknown): string {
  const female = normalizeRitaGender(gender) === 'female';
  const first = String(fullName ?? '').trim().split(/\s+/)[0] ?? '';
  return `היי${first ? ` ${first}` : ''} 🙂 קיבלתי ממך מענה אוטומטי, אז אני כותבת שוב בקצרה.\nכבר העליתי את הנכסים שלך מיד2 לאזור אישי שמחכה לך.\n${female ? 'תרצי' : 'תרצה'} שאשלח לך הסבר קצר של דקה? מספיק להשיב כן.`;
}

/** The first "yes" (a tap on "כן, בטח" or any positive reply): straight to the account, no second question. */
export const BROKER_QUICK_ACCESS_LABEL = 'לצפייה בנכסים שלך';
export const BROKER_CONTINUE_LABEL = 'להמשך';
export const BROKER_MAYBE_LATER_BUTTON = 'בעצם כן, תראי לי';
const firstOf = (name: string) => name.trim().split(/\s+/)[0] || '';

/** The one reminder an hour after the login button: the number is already filled, one tap and the login message arrives here. */
export function brokerLoginReminderText(firstName: string, gender: string | null, draftCount: number) {
  const female = normalizeRitaGender(gender) === 'female';
  const name = firstOf(firstName);
  const waiting = draftCount > 0 ? `${draftCount === 1 ? 'הנכס שלך מחכה' : `${draftCount} הנכסים שלך מחכים`} לך במערכת` : 'החשבון שלך מחכה לך';
  return stripHebrewNiqqud(`${name ? `${name}, ` : ''}${waiting} 🙂\nהמספר שלך כבר ממולא: ${female ? 'לוחצת' : 'לוחץ'} על הכפתור, ${female ? 'מאשרת' : 'מאשר'}, והודעת הכניסה מגיעה לכאן בוואטסאפ.\nאם משהו לא מסתדר, ${female ? 'כתבי' : 'כתוב'} לי כאן ואעזור.`);
}

/** The day after the first login: real views of his listing when there are any, otherwise one tap to share it. Never an invented number. */
export function brokerDay2ValueText(firstName: string, gender: string | null, place: string, views: number) {
  const female = normalizeRitaGender(gender) === 'female';
  const name = firstOf(firstName);
  const hi = name ? `היי ${name} 🙂` : 'היי 🙂';
  const body = views > 0
    ? `העמוד של הנכס ${place} נצפה ${views === 1 ? 'פעם אחת' : `${views} פעמים`} מאז אתמול.\nעוד שליחה אחת ללקוח או לקבוצה, וזה רק גדל.`
    : `הנכס ${place} כבר מחכה לך עם עמוד מעוצב ותמונות.\nלחיצה אחת ${female ? 'ואת שולחת' : 'ואתה שולח'} אותו ללקוח או לקבוצה בוואטסאפ.`;
  return stripHebrewNiqqud(`${hi}\n${body}`);
}

export function brokerQuickAccessText(firstName: string, gender: string | null, draftCount: number) {
  const female = normalizeRitaGender(gender) === 'female';
  const name = firstOf(firstName);
  const ready = draftCount > 0 ? `${draftCount === 1 ? 'הנכס שלך כבר מחכה' : `${draftCount} הנכסים שלך כבר מחכים`} לך במערכת.` : 'החשבון שלך כבר מוכן ומחכה לך.';
  return stripHebrewNiqqud(`מעולה${name ? ` ${name}` : ''}! 🎉\n${ready}\nהכול חינם: בלי מנוי, בלי התחייבות ובלי כרטיס אשראי.\nלחיצה אחת ${female ? 'ואת' : 'ואתה'} בפנים 👇`);
}

/** A first reply that asks "what?" or "who is this?" is confusion, not a yes. */
export function isConfusedBrokerReply(text: string): boolean {
  const t = String(text ?? '').trim().replace(/[.!\s]+$/u, '');
  if (!t || t.length > 40) return false;
  return /^(מה|מי|מי זה|מה זה|מי את|מי אתה|מי אתם|מה הקשר|לא הבנתי|למה|על מה|מאיפה|איך השגת|מה העניין|מה רצית)(\s|\?|$)/u.test(t) || /^[^\s]{1,6}\?+$/u.test(t);
}

/** The answer to that confusion: who is writing and what is ready, then the same account button. No "great!". */
export function brokerQuickAccessExplainText(firstName: string, gender: string | null, draftCount: number) {
  const female = normalizeRitaGender(gender) === 'female';
  const name = firstOf(firstName);
  const ready = draftCount > 0 ? (draftCount === 1 ? 'פתחתי לך חשבון, והנכס שלך מיד 2 כבר מחכה בו.' : `פתחתי לך חשבון, ו${draftCount} הנכסים שלך מיד 2 כבר מחכים בו.`) : 'פתחתי לך חשבון, והוא כבר מוכן ומחכה לך.';
  return stripHebrewNiqqud(`היי${name ? ` ${name}` : ''} 🙂 אני ריטה, העוזרת הדיגיטלית של TORAFF, מערכת עבודה למתווכים.\n${ready}\nהכול חינם: בלי מנוי ובלי כרטיס אשראי.\nלכניסה לחשבון ${female ? 'לחצי' : 'לחץ'} כאן 👇`);
}

/** "Maybe another time": one friendly answer that takes the cost worry off the table, never more. */
export function brokerMaybeLaterText(firstName: string, gender: string | null, draftCount: number) {
  const female = normalizeRitaGender(gender) === 'female';
  const name = firstOf(firstName);
  const ready = draftCount > 0 ? `${draftCount === 1 ? 'הנכס שלך כבר נמצא' : `${draftCount} הנכסים שלך כבר נמצאים`} במערכת` : 'החשבון שלך כבר מוכן';
  return stripHebrewNiqqud(`בכיף${name ? ` ${name}` : ''} 😊 רק ${female ? 'שתדעי' : 'שתדע'}: ${ready}, ההרשמה והשימוש חינם, בלי מנוי ובלי כרטיס אשראי.\nאפשר לפרסם נכסים, למצוא לקוחות בקבוצות הוואטסאפ ולתת לי לענות ללקוחות בשמך, כבר היום.\nמספיקה דקה כדי להציץ, ואם לא מתאים פשוט ${female ? 'סוגרת' : 'סוגר'}.`);
}

/** Rita calls a broker who got the access link and is not inside yet: warm, short, and only until they are in. */
export function linkNudgeBrokerCall(firstName: string, gender: string | null, draftCount: number) {
  const female = normalizeRitaGender(gender) === 'female';
  const name = firstOf(firstName);
  return {
    firstMessage: stripHebrewNiqqud(`היי${name ? ` ${name}` : ''}, זאת ריטה, מה שלומך?`),
    prompt: stripHebrewNiqqud(`מגדר הנמען נעול: ${female ? 'נקבה בלבד: את, לחצי, תיכנסי, לך, שלך' : 'זכר בלבד: אתה, לחץ, תיכנס, לך, שלך'}. כל התשובות בעברית בלי ניקוד, משפטים קצרים וחמים. פתחת בשאלה אם את מדברת עם האדם הנכון: חכי לתשובה. אם הוא אישר, הציגי את עצמך פעם אחת בלבד: ריטה, הסוכנת הדיגיטלית של TORAFF. אם אמר שם אחר, פני אליו רק בשם החדש. ספרי ששלחת לו לפני כמה דקות בוואטסאפ את הכפתור לחשבון שלו${draftCount > 0 ? `, שבו ${draftCount} הנכסים שלו כבר מחכים` : ''}, וראית שהוא עוד לא נכנס, אז רצית לוודא שהכול עובד ולעזור אם נתקע. לווי אותו צעד אחר צעד: לפתוח את הוואטסאפ, ללחוץ על הכפתור בהודעה האחרונה שלך, ולהקליד את הקוד שמגיע אליו בוואטסאפ. אחרי כל צעד שאלי אם זה עבד. כשהוא אומר שהוא בפנים, שמחי איתו ושאלי אם יש לו שאלה. הדגישי שהכול חינם: בלי מנוי, בלי התחייבות ובלי כרטיס אשראי, ואפשר להתחיל לעבוד כבר היום. אל תזכירי תשלום או קרדיטים אלא אם הוא שואל, ואז אמרי בקצרה שרק אם עוברים את מכסת השימוש החינמית אפשר לרכוש קרדיטים לפי הצורך. אם הוא אומר שלא מתאים לו או לא מעוניין: אמרי בנימוס שזה בסדר גמור, ושהקישור נשאר אצלו בוואטסאפ, שאלי אם יש עוד משהו שירצה לדעת, וסיימי רק אחרי התשובה. לעולם אל תנתקי ביוזמתך. אם זה זמן לא נוח: שאלי מתי נוח ואמרי שתחזרי. בלי לחץ, בלי לחזור על אותו משפט.`),
    maxDurationSeconds: BROKER_DEMO_MAX_SECONDS,
  };
}
