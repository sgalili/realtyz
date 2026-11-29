export const BROKER_CALL_DELAY_MS = 60_000;
export const BROKER_DEMO_MAX_SECONDS = 90;

export { outreachReply } from '../../supabase/functions/_shared/brokerOutreachReply';

export function brokerVoiceIntro(firstName: string, gender: string | null, draftCount: number, _propertyContext = '', sameLoginPhone = true): string {
  const greeting = firstName.trim().split(/\s+/)[0] || 'שלום';
  const yours = gender === 'female' ? 'שֶׁלָּךְ' : 'שֶׁלְּךָ';
  const forYou = gender === 'female' ? 'לָךְ' : 'לְךָ';
  const want = gender === 'female' ? 'תִּרְצִי' : 'תִּרְצֶה';
  const inventory = draftCount > 0 ? `חלק מהנכסים ${yours} כבר הועלו לחשבון כטיוטות, כדי לחסוך ${forYou} זמן ועבודה מיותרת` : `החשבון ${yours} מוכן להתחלת העבודה`;
  const phone = sameLoginPhone ? 'מספר הטלפון הזה' : 'מספר הטלפון הרשום לחשבון';
  return `שלום ${greeting}, אני ריטה מטוֹרָאף. ${inventory}. נכנסים עם ${phone} וקוד אימות, רואים את כל הנכסים ומקבלים גישה לכל כלי המערכת ללא עלות הצטרפות. ${want} שאתקשר ${forYou} לשיחת הדגמה קצרה?`;
}

export function invitedBrokerDemoCall(firstName: string, gender: string | null, draftCount: number) {
  const voice = brokerVoiceIntro(firstName, gender, draftCount);
  return {
    firstMessage: `שלום ${firstName.trim().split(/\s+/)[0] || ''}, אני ריטה מטוֹרָאף. ביקשת שיחת הדגמה קצרה בעקבות ההזמנה. החשבון מוכן, ואפשר להיכנס ולהתחיל לעבוד עכשיו.`,
    prompt: `מסלול ייעודי למתווך שקיבל הזמנה ועדיין לא התחבר. זו שיחת הדגמה שביקש בוואטסאפ, עד ${BROKER_DEMO_MAX_SECONDS} שניות. אין להציג אותו כמי שכבר התחבר. עובדות הכניסה והנכסים: ${voice} אל תחזרי על הצעת השיחה שכבר מתקיימת. הסבירי בקצרה פרסום נכסים בקבוצות פייסבוק, חימום לידים, התאמת נכסים וריכוז העבודה. הזמיני להיכנס עם המספר הרשום וקוד אימות ולהתחיל עכשיו. אין שאלות עיסוק, שותפים או רשת שותפים. אל תמציאי נכסים או פעולה שהצליחה. אין כלי שינוי או שליחה במסלול הזה. אם מבקשים להפסיק, סיימי מיד.`,
    maxDurationSeconds: BROKER_DEMO_MAX_SECONDS,
  };
}

export function shortBrokerDemoCall(firstName: string, gender: string | null) {
  return {
    firstMessage: `שלום ${firstName.trim().split(/\s+/)[0] || ''}, אני ריטה, העוזרת של TORAFF. זו שיחת הדגמה קצרה עם בינה מלאכותית, רק כדי לתת טעימה מהשיחה איתי. זה לא ייקח הרבה זמן. מה דעתך על המערכת עד עכשיו?`,
    prompt: `את ריטה, עוזרת דיגיטלית של TORAFF. זו שיחת הדגמה בלבד, עד ${BROKER_DEMO_MAX_SECONDS} שניות. דברי בעברית קצרה וטבעית, משפט אחד בכל תור. מגדר שמור: ${gender === 'male' ? 'גבר' : gender === 'female' ? 'אישה' : 'לא ידוע, השתמשי בניסוח ניטרלי'}; לעולם אל תנחשי מגדר מהשם או מהקול. שאלי מה דעתם עד עכשיו, ואז לכל היותר שתי שאלות: באילו ערים עובד המשרד, ובאילו סוגי נכסים מתמקד המשרד. סיימי בתודה ובהזמנה לכתוב לריטה בוואטסאפ. אם מבקשים להפסיק, סיימי מיד. אל תעדכני פרופיל, אל תשלחי הודעות ואל תפעילי כלים; תשובות הן הצעות בלבד לאישור המתווך. אל תמציאי מידע. אין להשתמש במקפים כפולים.`,
    maxDurationSeconds: BROKER_DEMO_MAX_SECONDS,
  };
}

export function canOverrideDemoCall(status: string, dueAt: string | null, now = Date.now()) {
  return status === 'pending' && dueAt !== null && now < Date.parse(dueAt);
}