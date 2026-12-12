/** Relative Hebrew labels end at the exact 48-hour boundary, not calendar midnight. */
export function chatPreviewTime(value: string | null | undefined, now = Date.now()): string {
  if (!value) return '';
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (now - timestamp > 48 * 60 * 60 * 1000) return new Date(timestamp).toLocaleDateString('he-IL');
  if (seconds < 60) return seconds <= 1 ? 'לפני שנייה' : `לפני ${seconds} שניות`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes === 1 ? 'לפני דקה' : `לפני ${minutes} דקות`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? 'לפני שעה' : hours === 2 ? 'לפני שעתיים' : `לפני ${hours} שעות`;
  return hours < 48 ? 'לפני יום' : 'לפני יומיים';
}