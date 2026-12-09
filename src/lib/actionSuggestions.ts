/**
 * Detects a follow up intent in a message or description (a call, reminder,
 * check or coordination) and proposes a task the broker can create in one
 * click. Nothing is saved until the broker confirms the task form.
 */
export type ActionSuggestion = { actionType: 'call' | 'follow_up' | 'status_check'; label: string; when: string; text: string };

const pad = (n: number) => String(n).padStart(2, '0');
const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const KINDS: Array<{ re: RegExp; actionType: ActionSuggestion['actionType']; label: string }> = [
  { re: /(להתקשר|אתקשר|תתקשר|נתקשר|נדבר|אחזור אלי|תחזור אלי|תחזרי אלי|שיחת טלפון|לחזור אלי)/, actionType: 'call', label: 'שיחה' },
  { re: /(לבדוק|אבדוק|תבדוק|לברר|אברר|תברר|פרטי עסקה|פרטי העסקה)/, actionType: 'status_check', label: 'בדיקה' },
  { re: /(תזכיר|תזכורת|להזכיר|מעקב|לעקוב|לתאם|נתאם|תיאום|פגישה|סיור)/, actionType: 'follow_up', label: 'מעקב' },
];

export function resolveSuggestedTime(text: string, now: Date = new Date()): Date {
  const d = new Date(now);
  d.setSeconds(0, 0);
  let dayShift = 0;
  if (/מחרתיים/.test(text)) dayShift = 2;
  else if (/מחר/.test(text)) dayShift = 1;
  const clock = text.match(/(?:בשעה|ב)\s?(\d{1,2})(?::(\d{2}))?(?!\d)/);
  let hour: number | null = null; let minute = 0;
  if (clock && Number(clock[1]) <= 23) { hour = Number(clock[1]); minute = Number(clock[2] ?? 0); if (/(בערב|אחה"צ|אחר הצהריים)/.test(text) && hour < 12) hour += 12; }
  else if (/בערב/.test(text)) hour = 19;
  else if (/(בצהריים|בצהרים)/.test(text)) hour = 13;
  else if (/(אחה"צ|אחר הצהריים)/.test(text)) hour = 16;
  else if (/בבוקר/.test(text)) hour = 9;
  if (hour === null) {
    if (dayShift) { d.setDate(d.getDate() + dayShift); d.setHours(10, 0); return d; }
    d.setTime(d.getTime() + 60 * 60 * 1000); d.setMinutes(0); return d;
  }
  d.setDate(d.getDate() + dayShift);
  d.setHours(hour, minute);
  if (!dayShift && d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d;
}

export function detectActionSuggestion(content: string | null | undefined, now: Date = new Date()): ActionSuggestion | null {
  const text = String(content ?? '').trim();
  if (text.length < 4 || text.length > 2000) return null;
  const kind = KINDS.find(k => k.re.test(text));
  if (!kind) return null;
  const when = resolveSuggestedTime(text, now);
  const snippet = text.replace(/\s+/g, ' ').slice(0, 280);
  return { actionType: kind.actionType, label: kind.label, when: local(when), text: snippet };
}
