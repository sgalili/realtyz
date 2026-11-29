import { normalizeRitaGender } from './ritaVoice';

export const BROKER_CALL_DELAY_MS = 60_000;
export const BROKER_DEMO_MAX_SECONDS = 90;

export { outreachReply } from '../../supabase/functions/_shared/brokerOutreachReply';

export function brokerPostInviteContext(gender: unknown, firstLoginAt: unknown, draftCount: number, sameLoginPhone = true) {
  return { gender: normalizeRitaGender(gender), hasLoggedIn: typeof firstLoginAt === 'string' && firstLoginAt.length > 0, hasSavedProperties: draftCount > 0, loginPhone: sameLoginPhone ? 'מספר הטלפון הזה' : 'מספר הטלפון הרשום לחשבון' };
}

export function brokerPostInviteText(firstName: string, gender: string | null, draftCount: number, loginLink: string, sameLoginPhone = true) {
  const context = brokerPostInviteContext(gender, null, draftCount, sameLoginPhone);
  const yours = context.gender === 'female' ? 'שֶׁלָּךְ' : 'שֶׁלְּךָ';
  const forYou = context.gender === 'female' ? 'לָךְ' : 'לְךָ';
  const inventory = context.hasSavedProperties ? `חסכנו ${forYou} את העבודה החוזרת והמייגעת: חלק מהנכסים ${yours} כבר הועלו כטיוטות` : `כבר יצרנו ${forYou} חשבון כדי לחסוך זמן בתחילת העבודה`;
  return `היי ${firstName.trim().split(/\s+/)[0] || ''}, כאן ריטה מ־TORAFF.\n${inventory}, והחשבון ${yours} כבר מוכן.\n${context.gender === 'female' ? 'את רק צריכה' : 'אתה רק צריך'} להיכנס עם ${context.loginPhone} וקוד אימות:\n${loginLink}\nמיד מצרפת הודעה קולית קצרה.`;
}

export function brokerVoiceIntro(firstName: string, gender: string | null, draftCount: number, _propertyContext = '', sameLoginPhone = true, hasLoggedIn = false): string {
  gender = normalizeRitaGender(gender);
  const greeting = firstName.trim().split(/\s+/)[0] || 'שלום';
  const yours = gender === 'female' ? 'שֶׁלָּךְ' : 'שֶׁלְּךָ';
  const forYou = gender === 'female' ? 'לָךְ' : 'לְךָ';
  const want = gender === 'female' ? 'תִּרְצִי' : 'תִּרְצֶה';
  const inventory = draftCount > 0 ? `חלק מהנכסים ${yours} כבר הועלו לחשבון כטיוטות, כדי לחסוך ${forYou} זמן ועבודה מיותרת` : `החשבון ${yours} מוכן להתחלת העבודה`;
  const phone = sameLoginPhone ? 'מספר הטלפון הזה' : 'מספר הטלפון הרשום לחשבון';
  const welcome = gender === 'female' ? 'בְּרוּכָה הַבָּאָה, שמחה שהצטרפת! הַתְחִילִי' : 'בָּרוּךְ הַבָּא, שמחה שהצטרפת! הַתְחֵל';
  const next = hasLoggedIn
    ? `${welcome} להשתמש בכלים שהכנו ${forYou}: פרסום נכסים בקבוצות פייסבוק, מענה וסינון לידים, התאמת נכסים ומעקב מסודר. אני זמינה ${forYou} במערכת.`
    : `אני מחכה ${forYou} בחשבון שכבר יצרנו. ${inventory}. ${gender === 'female' ? 'היכנסי' : 'היכנס'} עם ${phone} וקוד אימות כדי להתחיל לעבוד. ההצטרפות ללא עלות.`;
  return `שלום ${greeting}, אני ריטה מטוֹרָאף. ${next} ${want} שאתקשר ${forYou} בטלפון לשיחת הדגמה קצרה איתי?`;
}

export function invitedBrokerDemoCall(firstName: string, gender: string | null, draftCount: number) {
  gender = normalizeRitaGender(gender);
  const voice = brokerVoiceIntro(firstName, gender, draftCount);
  return {
    firstMessage: `שלום ${firstName.trim().split(/\s+/)[0] || ''}, אני ריטה מטוֹרָאף. ביקשת שיחת הדגמה קצרה בעקבות ההזמנה. החשבון מוכן, ואפשר להיכנס ולהתחיל לעבוד עכשיו.`,
    prompt: `מגדר הנמען נעול: ${gender === 'female' ? 'נקבה בלבד: את, היכנסי, תִּרְצִי, לָךְ, שֶׁלָּךְ' : 'זכר בלבד: אתה, היכנס, תִּרְצֶה, לְךָ, שֶׁלְּךָ'}. אין ניחוש או ניסוח ניטרלי במקום המגדר. מסלול ייעודי למתווך שקיבל הזמנה ועדיין לא התחבר. זו שיחת הדגמה שאושרה בוואטסאפ, עד ${BROKER_DEMO_MAX_SECONDS} שניות. אין להציג כניסה שכבר התרחשה. עובדות הכניסה והנכסים: ${voice} אל תחזרי על הצעת השיחה שכבר מתקיימת. הסבירי בקצרה פרסום נכסים בקבוצות פייסבוק, חימום לידים, התאמת נכסים וריכוז העבודה. הזמיני להיכנס עם המספר הרשום וקוד אימות ולהתחיל עכשיו. אין שאלות עיסוק, שותפים או רשת שותפים. אל תמציאי נכסים או פעולה שהצליחה. אין כלי שינוי או שליחה במסלול הזה. אם מבקשים להפסיק, סיימי מיד.`,
    maxDurationSeconds: BROKER_DEMO_MAX_SECONDS,
  };
}

export function shortBrokerDemoCall(firstName: string, gender: string | null) {
  gender = normalizeRitaGender(gender);
  return {
    firstMessage: `שלום ${firstName.trim().split(/\s+/)[0] || ''}, אני ריטה, העוזרת של TORAFF. זו שיחת הדגמה קצרה עם בינה מלאכותית, רק כדי לתת טעימה מהשיחה איתי. זה לא ייקח הרבה זמן. מה דעתך על המערכת עד עכשיו?`,
    prompt: `מגדר הנמען נעול: ${gender === 'female' ? 'נקבה בלבד: את, התחילי, תִּרְצִי, לָךְ, שֶׁלָּךְ' : 'זכר בלבד: אתה, התחל, תִּרְצֶה, לְךָ, שֶׁלְּךָ'}. את ריטה, עוזרת דיגיטלית של טוֹרָאף. זו שיחת הדגמה שאושרה אחרי ההודעה הקולית, עד ${BROKER_DEMO_MAX_SECONDS} שניות, למתווך שכבר התחבר. ברכי על ההצטרפות והזמיני להתחיל להשתמש בכלים, לא להירשם מחדש. הסבירי פרסום בפייסבוק, סינון לידים, התאמת נכסים, סיכומי שיחות ומעקב וריטה במערכת. אין שאלות עיסוק, שותפים או רשת שותפים. לעולם אל תנחשי מגדר מהשם או מהקול. דברי בעברית קצרה וטבעית. סיימי בתודה ובהזמנה לכתוב לריטה במערכת. אם מבקשים להפסיק, סיימי מיד. אל תעדכני פרופיל, אל תשלחי הודעות ואל תפעילי כלים. אל תמציאי מידע. אין מקפים כפולים.`,
    maxDurationSeconds: BROKER_DEMO_MAX_SECONDS,
  };
}

export function canOverrideDemoCall(status: string, dueAt: string | null, now = Date.now()) {
  return status === 'pending' && dueAt !== null && now < Date.parse(dueAt);
}