// Rita's proactive WhatsApp follow-ups respect what each user agreed to.
// After the first follow-up on the personal line Rita asks, in a separate message, whether it is fine to keep
// sending them. "Stop" never ends the talk on a blank: she walks the user through what they would like to get
// and when, and only "0" stops everything. Pure text helpers plus the reply handler shared by both webhooks.

export type PushStatus = 'unknown' | 'asked' | 'ok' | 'choosing' | 'custom' | 'stopped';
export type PushWindow = 'any' | 'morning' | 'noon' | 'evening';
export type PushPrefs = { user_id: string; phone: string | null; channel: 'official' | 'personal'; status: PushStatus; topics: string[]; preferred_window: PushWindow; asked_at: string | null };

export const PUSH_TOPICS: { key: string; label: string }[] = [
  { key: 'open', label: 'תזכורת כשמשהו מחכה לך (טיוטה לאישור, מטלה, שאלה פתוחה)' },
  { key: 'tips', label: 'טיפ קצר על כלי במערכת שיכול לחסוך לך זמן' },
  { key: 'leads', label: 'עדכון על פניות ולידים חדשים' },
];
const WINDOW_LABEL: Record<PushWindow, string> = { any: 'בכל שעות היום', morning: 'בבוקר', noon: 'בצהריים', evening: 'אחר הצהריים' };
/** Our sending hours in Israel: Sunday to Thursday 9:00 to 20:00, Friday until 14:00, never on Saturday. */
const WINDOW_HOURS: Record<PushWindow, [number, number]> = { any: [9, 20], morning: [9, 12], noon: [12, 16], evening: [16, 20] };

function israelClock(at: number): { day: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(at));
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { day, hour: Number(get('hour')) + Number(get('minute')) / 60 };
}

/** True inside our sending hours (and inside the user's chosen part of the day, when one is given). */
export function inSendingHours(at: number, window: PushWindow = 'any'): boolean {
  const { day, hour } = israelClock(at);
  if (day === 6) return false;
  const [from, to] = WINDOW_HOURS[window] ?? WINDOW_HOURS.any;
  const end = day === 5 ? Math.min(to, 14) : to;
  return hour >= from && hour < end;
}

/**
 * Official line: when to send before the 24 hour window closes. Normally `hoursBefore` hours before closing,
 * but when that falls outside our hours (night, Saturday) the latest in-hours moment before closing is used instead.
 * Returns null when no in-hours moment is left before the window closes.
 */
export function officialSendFrom(lastUserAt: number, hoursBefore: number): number | null {
  const H = 3600_000;
  const latest = lastUserAt + 23 * H; // one safety hour before the window closes
  let lastInHours: number | null = null;
  for (let t = latest; t >= latest - 16 * H; t -= 15 * 60_000) if (inSendingHours(t)) { lastInHours = t; break; }
  if (lastInHours === null) return null;
  return Math.min(lastUserAt + (24 - hoursBefore) * H, lastInHours - 30 * 60_000);
}

const he = (female: boolean, m: string, f: string) => female ? f : m;

/** The separate permission question, sent a few seconds after the first follow-up on the personal line. */
export function consentQuestion(name: string, female: boolean): string {
  return `ושאלה קטנה${name ? ` ${name}` : ''}: זה בסדר מבחינתך שאשלח לך מדי פעם הודעה כזו, כשיש משהו ששווה לך לדעת? `
    + `אם ${he(female, 'תעדיף', 'תעדיפי')} לבחור בדיוק מה לקבל ומתי, ${he(female, 'תענה', 'תעני')} "הגדרות". ואם בכלל לא, ${he(female, 'תענה', 'תעני')} "הפסק".`;
}

export function settingsMenu(female: boolean, intro = 'בשמחה, בוא נתאים את זה בדיוק לך.'): string {
  return `${female ? intro.replace('בוא', 'בואי') : intro} מה ${he(female, 'תרצה', 'תרצי')} לקבל ממני בוואטסאפ? ${he(female, 'תענה', 'תעני')} במספרים, למשל: 1 3\n`
    + PUSH_TOPICS.map((t, i) => `${i + 1}. ${t.label}`).join('\n')
    + `\n0. כלום, להפסיק את ההודעות היזומות\nואם יש זמן שנוח לך יותר, ${he(female, 'תוסיף', 'תוסיפי')} בוקר, צהריים או אחר הצהריים.`;
}

const POSITIVE = /^((כן|בטח|ברור|סבבה|בסדר|גמור|אוקי|אוקיי|ok|okay|מעולה|בכיף|יאללה|אין בעיה|תודה|שלח|שלחי|👍|🙏|❤️)[\s,!.]*)+$/i;
// Only a short message that is entirely a stop request counts: "לא" inside a normal question must never hijack the conversation.
const STOP = /^(הפסק|הפסיקי|תפסיק|תפסיקי|להפסיק|די|הסר|הסירי|להסיר|stop|unsubscribe|לא מעוניין|לא מעוניינת|אל תשלח לי|אל תשלחי לי|לא רוצה|לא צריך|לא תודה|לא)( תודה| יותר| בבקשה)?[\s!.]*$/i;
const SETTINGS = /^(הגדרות|הגדרה|לבחור|להתאים|settings)[\s!.]*$/i;

export type PushReply = { reply: string; patch: Partial<PushPrefs> };

/** What Rita answers to a reply about her follow-ups, or null when the message is about something else. */
export function pushPrefsReply(prefs: Pick<PushPrefs, 'status' | 'asked_at'>, raw: string, female: boolean, now = Date.now()): PushReply | null {
  const text = raw.trim();
  if (!text) return null;
  const recent = !!prefs.asked_at && now - Date.parse(prefs.asked_at) < 7 * 24 * 3600_000;
  if (SETTINGS.test(text)) return { reply: settingsMenu(female), patch: { status: 'choosing', asked_at: new Date(now).toISOString() } };
  if (prefs.status === 'choosing' && recent) {
    const digits = [...new Set((text.match(/\d/g) ?? []).map(Number))];
    const window: PushWindow = /בוקר/.test(text) ? 'morning' : /צהריים/.test(text) && !/אחר/.test(text) ? 'noon' : /אחר הצהריים|ערב/.test(text) ? 'evening' : 'any';
    if (digits.includes(0) || /^(כלום|שום דבר|אף אחד)/.test(text)) return { reply: `בוצע, לא אשלח לך יותר הודעות יזומות. אם ${he(female, 'תרצה', 'תרצי')} לחזור, פשוט ${he(female, 'תכתוב', 'תכתבי')} לי "הגדרות".`, patch: { status: 'stopped' } };
    const topics = digits.filter(d => d >= 1 && d <= PUSH_TOPICS.length).map(d => PUSH_TOPICS[d - 1].key);
    if (!topics.length && window === 'any') return null;
    const chosen = topics.length ? topics : PUSH_TOPICS.map(t => t.key);
    const list = chosen.map(k => PUSH_TOPICS.find(t => t.key === k)!.label.split(' (')[0]).join(', ');
    return { reply: `מעולה, סיכמנו: ${list}, ${WINDOW_LABEL[window]} ובשעות הפעילות שלנו בלבד. בכל רגע אפשר לשנות, פשוט ${he(female, 'תכתוב', 'תכתבי')} "הגדרות".`, patch: { status: 'custom', topics: chosen, preferred_window: window } };
  }
  if (STOP.test(text) && (prefs.status !== 'unknown' || recent)) {
    return { reply: settingsMenu(female, 'הבנתי, ואני ממש לא רוצה להטריד. לפני שאני מפסיקה לגמרי, בוא נבחר יחד מה כן שווה לך.'), patch: { status: 'choosing', asked_at: new Date(now).toISOString() } };
  }
  if (prefs.status === 'asked' && recent && POSITIVE.test(text)) {
    return { reply: `מעולה, תודה! אכתוב רק כשיש משהו ששווה לך, ובשעות הפעילות בלבד. ואם ${he(female, 'תרצה', 'תרצי')} לשנות, ${he(female, 'תכתוב', 'תכתבי')} "הגדרות".`, patch: { status: 'ok' } };
  }
  return null;
}

/** Reads the prefs of whoever writes from this number on this channel, and answers when the message is about Rita's follow-ups. */
// deno-lint-ignore no-explicit-any
export async function handlePushPrefsMessage(admin: any, phone: string, channel: 'official' | 'personal', text: string): Promise<{ reply: string; userId: string } | null> {
  if (!phone || !text.trim()) return null;
  const { data: prefs } = await admin.from('rita_push_prefs').select('user_id,status,asked_at,channel').eq('phone', phone).eq('channel', channel).order('updated_at', { ascending: false }).limit(1).maybeSingle();
  if (!prefs) return null;
  const { data: profile } = await admin.from('profiles').select('gender').eq('id', prefs.user_id).maybeSingle();
  const out = pushPrefsReply(prefs, text, profile?.gender === 'female');
  if (!out) return null;
  await admin.from('rita_push_prefs').update({ ...out.patch, updated_at: new Date().toISOString() }).eq('user_id', prefs.user_id);
  return { reply: out.reply, userId: prefs.user_id };
}
