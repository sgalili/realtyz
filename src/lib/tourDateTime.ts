const ISRAEL_TIME_ZONE = 'Asia/Jerusalem';

function timeZoneOffsetMs(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ISRAEL_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(
    Number(values['year']),
    Number(values['month']) - 1,
    Number(values['day']),
    Number(values['hour']),
    Number(values['minute']),
    Number(values['second']),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function israelDateAndTime(iso: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ISRAEL_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values['year']}-${values['month']}-${values['day']}`,
    time: `${values['hour']}:${values['minute']}`,
  };
}

/** Converts an Israel wall-clock date and time to an instant without a fixed seasonal offset. */
export function israelDateTimeToISO(date: string, time: string): string {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateMatch || !timeMatch) throw new Error('מועד הסיור אינו תקין');
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const wallClockMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const initialOffset = timeZoneOffsetMs(new Date(wallClockMs));
  let utcMs = wallClockMs - initialOffset;
  const actualOffset = timeZoneOffsetMs(new Date(utcMs));
  if (actualOffset !== initialOffset) utcMs = wallClockMs - actualOffset;
  return new Date(utcMs).toISOString();
}
