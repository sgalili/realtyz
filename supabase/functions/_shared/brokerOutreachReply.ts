export function outreachReply(text: string): 'positive' | 'opt_out' | 'unknown' {
  const value=text.trim().replace(/[.!?]+$/g,'').trim();
  if(/^(הסר|הסרה|לא מעוניין|לא מעוניינת|אל תשלחו|stop|unsubscribe)$/i.test(value))return 'opt_out';
  if(/^(כן|כן,? בטח|בטח|כן בבקשה|יאללה|אשמח|מעוניין|מעוניינת|מעניין אותי|אשמח לשמוע|שלחי פרטים|שלחו פרטים|נשמע מעניין|בעצם כן|בעצם כן,? תראי לי|👍)$/i.test(value))return 'positive';
  return 'unknown';
}

/** A known sender's opt-out applies even when they quote the access link. */
export function brokerReplyContext(text: string, replyTo: string | null): string | null {
  return outreachReply(text) === 'opt_out' ? null : replyTo;
}

/** Missing journeys are eligible only when a durable accepted Meta invitation exists. */
export function shouldRecoverBrokerInvitationHandoff(journey: { broker_id: string } | null, acceptedInvitation: { broker_id: string; message_id: string | null } | null): acceptedInvitation is { broker_id: string; message_id: string } {
  return !journey && !!acceptedInvitation?.message_id;
}
// WhatsApp Business away/greeting messages answer the invitation by themselves. They are not a person saying yes.
const AUTO_REPLY_PATTERNS=[
  /(הודעה|מענה|תגובה|תשובה)\s+אוטומטי/, /תודה\s+(ש|על\s+)(פנית|פנייתך|פנייתכם|הפנייה|פניתם|ההודעה|הודעתך|שכתבת|שכתבתם)/,
  /(פנייתך|הודעתך|פנייתכם|הודעתכם)\s+(התקבלה|חשובה)/, /קיבלנו\s+את\s+(הודעתך|פנייתך|ההודעה|הפנייה)/,
  /(נחזור|אחזור|נחזיר|אחזיר)\s+(אליך|אלייך|אליכם|אלייכם|תשובה|לך|לכם)/, /(ניצור|אצור|ניצרו)\s+(איתך|קשר)/, /(נענה|אענה|ניענה|נשיב|אשיב)\s+(לך|לכם|בהקדם|בהקדם)/,
  /בהקדם\s+האפשרי/, /(כרגע|כעת|זמנית)\s+(אינני|איני|אני\s+לא|לא)\s+זמינ/, /(אינני|איני)\s+זמינ/, /לא\s+(זמין|זמינה|זמינים)\s+(כרגע|כעת)/,
  /(מחוץ\s+ל|ב)?שעות\s+(הפעילות|פעילות|העבודה|הפתיחה|המשרד)/, /ברוכים\s+הבאים/, /במה\s+(אוכל|נוכל)\s+לעזור/, /איך\s+(אוכל|נוכל)\s+לעזור/,
  /thank(s|\s+you)\s+for\s+(contacting|your\s+message|reaching)/i, /(we|i)('ll|\s+will)\s+(get\s+back|reply|respond)/i, /out\s+of\s+(the\s+)?office/i, /currently\s+unavailable/i, /auto(matic)?[\s-]?reply/i, /how\s+can\s+(we|i)\s+help/i,
];

/** An automatic WhatsApp reply: a known away/greeting phrase, or an answer that came within seconds of our message. */
export function isBrokerAutoReply(text: string, secondsAfterSend?: number | null): boolean {
  if(outreachReply(text)!=='unknown')return false;
  const value=text.replace(/\s+/g,' ').trim();
  if(!value)return false;
  if(AUTO_REPLY_PATTERNS.some(re=>re.test(value)))return true;
  return typeof secondsAfterSend==='number'&&secondsAfterSend>=0&&secondsAfterSend<=12&&value.length>=25;
}

/** "Maybe another time" is not a no: Rita answers it once, and never a removal or a plain "no". */
export function isMaybeLaterReply(text: string): boolean {
  const value=text.trim().replace(/[.!?]+$/g,'').trim();
  return value.length<=40&&/^(אולי (ב)?פעם אחרת|אולי בהמשך|אולי אחר כך|לא עכשיו|לא כרגע|בהמשך|אחר כך|עוד לא|אחשוב על זה|אני אחשוב על זה|אחזור אליך|אחזור אלייך|אין לי זמן עכשיו)$/.test(value);
}
