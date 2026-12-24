export const GROUP_POST_TOPICS = [
  { id: 'daily-tip', label: 'קמפיין כללי / טיפ נדל"ן יומי' },
  { id: 'first-home', label: 'טיפים קריטיים לקוני דירה ראשונה' },
  { id: 'renting', label: 'למה לשים לב כששוכרים או משכירים דירה' },
  { id: 'selling-mistakes', label: 'טעויות נפוצות במכירת נכס ואיך להימנע מהן' },
  { id: 'market-trends', label: 'מגמות שוק הנדל"ן הנוכחיות' },
  { id: 'investors', label: 'טיפים למשקיעי נדל"ן' },
  { id: 'recruit-brokers', label: 'גיוס מתווכים ל TORAFF (באנר ג + קישור הצטרפות)' },
] as const;

/** Recruiting post for broker groups: banner C and the /join page, which recognises brokers who already have an account. */
export const RECRUIT_TOPIC_ID = 'recruit-brokers';
export const RECRUIT_BANNER_URL = 'https://toraff.co.il/wa/invite-c.jpg';
export const RECRUIT_JOIN_URL = 'https://toraff.co.il/join';
export const RECRUIT_POST_TEXT = [
  'מתווכים, שאלה כנה 👇',
  'כמה פניות פספסתם החודש כי הייתם בסיור, בפגישה או פשוט ישנתם?',
  '',
  'הכירו את ריטה, העוזרת האישית שעובדת בשבילכם 24/7. בחינם.',
  '✔️ עונה לכל פנייה בוואטסאפ תוך שניות, גם בלילה',
  '✔️ מפרסמת את הנכסים שלכם בעשרות קבוצות',
  '✔️ מוצאת לכם קונים ומוכרים מתוך הקבוצות',
  '✔️ מייבאת את כל הנכסים שלכם מיד2',
  '',
  'בלי מנוי ובלי כרטיס אשראי. ההרשמה לוקחת דקה.',
  'המתחרים שלכם כבר עונים מהר יותר. ואתם?',
  '',
  `👈 ${RECRUIT_JOIN_URL}`,
  '',
  'TORAFF. נדל״ן. פשוט. מטורף!',
].join('\n');

export function groupPostTopic(id: unknown) {
  return GROUP_POST_TOPICS.find((topic) => topic.id === id) ?? GROUP_POST_TOPICS[0];
}

export function groupPostTopicInstructions(id: unknown) {
  if (groupPostTopic(id).id === RECRUIT_TOPIC_ID) return [
    'נושא הקמפיין לקבוצות: גיוס מתווכים ל TORAFF. הקהל: מתווכי נדל"ן שלא מכירים את המערכת.',
    'כתוב פוסט קצר, אנושי ומעורר פומו: פתיחה בשאלה על פניות שמתפספסות, ריטה עובדת בשבילם 24/7 בחינם, ארבע תועלות (מענה בוואטסאפ תוך שניות, פרסום הנכסים בעשרות קבוצות, מציאת קונים ומוכרים מהקבוצות, ייבוא הנכסים מיד2), בלי מנוי ובלי כרטיס אשראי, ההרשמה דקה.',
    `חובה לסיים בקישור ${RECRUIT_JOIN_URL} ובשורה "TORAFF. נדל״ן. פשוט. מטורף!". אל תמציא מספרים, מחירים או לקוחות.`,
  ].join('\n');
  return [
    `נושא הקמפיין לקבוצות: ${groupPostTopic(id).label}. זהו הנושא המחייב גם אם טיוטה קודמת עוסקת בנושא אחר.`,
    'כתוב קמפיין נדל"ן שימושי ומעורר שיח לקבוצות פייסבוק, עם עצות מעשיות ושאלה פתוחה אחת בסיום. אין לקדם נכס מסוים.',
    'אל תמציא מחירים, נתוני שוק, אחוזים, תשואות או מגמות עדכניות. אם אין נתונים מאומתים, התמקד בעקרונות ובדרכים לבדוק את השוק.',
  ].join('\n');
}