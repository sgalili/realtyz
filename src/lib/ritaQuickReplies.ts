/**
 * Ready replies under Rita's question: 2 to 3 short answers the broker can send with one tap.
 * They follow what Rita asked: the options she listed, a yes or no question, or an open question.
 * Shown only when Rita's last message asks something.
 */
const YES_NO_OPENERS = /^(האם|רוצה|רוצים|תרצה|תרצי|תרצו|אפשר|לשלוח|לקבוע|להוסיף|לפרסם|להתחיל|להמשיך|לתאם|לחבר|לבדוק|מתאים|נוח|בא לך|שאשלח|שאקבע|שאוסיף|שאפרסם|שאכין|שאבדוק|שאתחיל|שנתחיל|שנמשיך|שנקבע)/;
const OPEN_WHEN = /^(מתי|באיזה יום|באיזו שעה|איזו שעה)/;
const OPEN_WHERE = /^(איפה|באיזו עיר|באיזה אזור|באיזו שכונה)/;
const OPEN_HOW_MUCH = /^(כמה|מה התקציב|באיזה מחיר)/;

function lastQuestion(text: string): string | null {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean.includes('?')) return null;
  const upTo = clean.slice(0, clean.lastIndexOf('?') + 1);
  const parts = upTo.split(/(?<=[.!?:])\s+|\n/);
  return (parts[parts.length - 1] ?? upTo).trim();
}

/** Options Rita listed as bullets or numbers, or "X או Y" inside the question itself. */
function listedOptions(text: string, question: string): string[] {
  const bullets = text.split('\n').map(l => l.trim()).filter(l => /^([-•*]|\d+[.)])\s+/.test(l))
    .map(l => l.replace(/^([-•*]|\d+[.)])\s+/, '').replace(/[*_]/g, '').split(/[:,]/)[0]!.trim())
    .filter(l => l.length > 1 && l.length <= 28);
  if (bullets.length >= 2) return bullets.slice(0, 3);
  const body = question.replace(/\?$/, '').replace(/^(האם|רוצה|רוצים|תרצה|תרצי|תרצו)\s+/, '');
  if (!/\sאו\s/.test(body)) return [];
  const options = body.split(/,\s*|\sאו\s/).map(s => s.trim().replace(/^(ש|ל|ב|את)\s*/, m => m.trim() === 'את' ? '' : m)).filter(s => s.length > 1 && s.length <= 28);
  return options.length >= 2 && options.length <= 3 ? options : [];
}

export function ritaQuickReplies(lastAssistant: string | null | undefined): string[] {
  const text = (lastAssistant ?? '').trim();
  if (!text) return [];
  const question = lastQuestion(text);
  if (!question) return [];
  const options = listedOptions(text, question);
  if (options.length >= 2) return options;
  if (OPEN_WHEN.test(question)) return ['היום', 'מחר בבוקר', 'בשבוע הבא'];
  if (OPEN_WHERE.test(question)) return ['באזור שלי', 'אכתוב לך את העיר', 'לא משנה לי'];
  if (OPEN_HOW_MUCH.test(question)) return ['עד 2 מיליון', 'עד 3 מיליון', 'אכתוב לך סכום'];
  if (YES_NO_OPENERS.test(question) || /\?$/.test(question) && question.split(' ').length <= 9) return ['כן, בבקשה', 'לא כרגע', 'תסבירי לי עוד'];
  return ['תני לי דוגמה', 'תעשי את זה בשבילי', 'תסבירי בקצרה'];
}
