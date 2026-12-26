// Saturday night (מוצאי שבת) for the Super Admin's own sends only: invitations to brokers and Rita's platform messages.
// Users' sends keep the usual rule (never on Saturday). Shabbat ends at nightfall in Jerusalem, worked out here from the
// sunset (40 minutes after it, as Israeli calendars print); one hour after that, until midnight, the queue runs again
// and every free text message opens with a short "שבוע טוב" line.

const JERUSALEM = { lat: 31.778, lon: 35.235 };
const DAY = 86_400_000;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Sunset (UTC ms) on the given UTC calendar day, by the standard sunrise equation; accurate to a minute or two. */
export function sunsetUtc(year: number, month: number, day: number, lat = JERUSALEM.lat, lon = JERUSALEM.lon): number {
  const jdNoon = Date.UTC(year, month - 1, day, 12) / DAY + 2440587.5;
  const n = Math.round(jdNoon - 2451545.0 + 0.0008);
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(rad(M)) + 0.02 * Math.sin(rad(2 * M)) + 0.0003 * Math.sin(rad(3 * M));
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = 2451545.0 + jStar + 0.0053 * Math.sin(rad(M)) - 0.0069 * Math.sin(rad(2 * lambda));
  const delta = Math.asin(Math.sin(rad(lambda)) * Math.sin(rad(23.44)));
  const cosW = (Math.sin(rad(-0.833)) - Math.sin(rad(lat)) * Math.sin(delta)) / (Math.cos(rad(lat)) * Math.cos(delta));
  const set = transit + deg(Math.acos(Math.max(-1, Math.min(1, cosW)))) / 360;
  return (set - 2440587.5) * DAY;
}

function israelParts(at: number) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(at));
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  return { weekday: get('weekday'), year: Number(get('year')), month: Number(get('month')), day: Number(get('day')), hour: Number(get('hour')) };
}

/** When Shabbat ends (UTC ms) on the Saturday that `at` falls on in Israel, or null when it is not Saturday there. */
export function shabbatEndsAt(at: number): number | null {
  const p = israelParts(at);
  if (p.weekday !== 'Sat') return null;
  return sunsetUtc(p.year, p.month, p.day) + 40 * 60_000;
}

/** True from one hour after Shabbat ends until midnight, Israel time. */
export function inMotzeiShabbatWindow(at: number): boolean {
  const end = shabbatEndsAt(at);
  return end !== null && at >= end + 60 * 60_000;
}

const NEW_WEEK_LINES = [
  'מקווה שנחת',
  'מקווה שטענת את המצברים',
  'מאחלת לך שבוע פורה',
  'מאחלת לך שבוע מלא בעסקאות טובות',
  'מקווה שהיה סופ״ש רגוע',
];

/** The opening of every free text message sent on Saturday night: "שבוע טוב" with the first name and a short new week wish. */
export function newWeekGreeting(firstName: string | null | undefined, seed = Date.now()): string {
  const name = String(firstName ?? '').trim().split(/\s+/)[0];
  const line = NEW_WEEK_LINES[Math.abs(Math.floor(seed / 60_000)) % NEW_WEEK_LINES.length];
  return `שבוע טוב${name ? ` ${name}` : ''}! ${line}.`;
}

/** Puts the greeting before a Saturday night message, once; any other time the text stays as it is. */
export function withNewWeekGreeting(text: string, firstName: string | null | undefined, at = Date.now()): string {
  if (!inMotzeiShabbatWindow(at) || /^\s*שבוע טוב/.test(text)) return text;
  // A message that already opens with a hello to the name drops that opening, so the name is not said twice.
  const body = text.replace(/^\s*(היי|הי|שלום|ערב טוב|בוקר טוב)[^\n,!.]{0,20}[,!.]?\s*/, '');
  return `${newWeekGreeting(firstName, at)}\n\n${body}`;
}
