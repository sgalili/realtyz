const TIME_ZONE = 'Asia/Jerusalem';

type ChatDateParts = { key: string; day: number; month: string; year: string; weekday: string };

function parts(value: unknown): ChatDateParts | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  const numeric = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => numeric.find(part => part.type === type)?.value ?? '';
  const year = get('year');
  const monthNumber = get('month');
  const dayNumber = get('day');
  if (!year || !monthNumber || !dayNumber) return null;
  return {
    key: `${year}-${monthNumber}-${dayNumber}`,
    day: Number(dayNumber),
    month: new Intl.DateTimeFormat('he-IL', { timeZone: TIME_ZONE, month: 'long' }).format(date),
    year: year.slice(-2),
    weekday: new Intl.DateTimeFormat('he-IL', { timeZone: TIME_ZONE, weekday: 'short' }).format(date),
  };
}

export function chatDayKey(value: unknown): string | null {
  return parts(value)?.key ?? null;
}

export function shouldShowChatDateDivider(current: unknown, previous: unknown): boolean {
  const currentDay = chatDayKey(current);
  return !!currentDay && currentDay !== chatDayKey(previous);
}

const RELATIVE: Record<string, string> = { '-2': 'שלשום', '-1': 'אתמול', '0': 'היום', '1': 'מחר', '2': 'מחרתיים' };

/** Days between the Israel calendar day of `value` and today's (positive = future). */
function dayOffset(key: string, now: Date): number {
  const [y, m, d] = key.split('-').map(Number);
  const today = parts(now)?.key.split('-').map(Number) ?? [y, m, d];
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today[0], today[1] - 1, today[2])) / 86_400_000);
}

/** Within two days either way the day is a word (היום, אתמול, מחרתיים...); otherwise the full date. */
export function formatChatDayLabel(value: unknown, now: Date = new Date()): string {
  const date = parts(value);
  if (!date) return '';
  const word = RELATIVE[String(dayOffset(date.key, now))];
  if (word) return word;
  return `${date.weekday}, ${date.day} ב${date.month} ${date.year}`;
}

export function formatChatTime(value: unknown): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('he-IL', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}
