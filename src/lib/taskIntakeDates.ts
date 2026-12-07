/** Intake source dates never substitute the import insertion timestamp. */
export function formatLeadReceivedAt(receivedAt: string | null | undefined, hasTime: boolean): string {
  if (!receivedAt) return '';
  const date = new Date(receivedAt);
  if (Number.isNaN(date.getTime())) return '';
  if (!hasTime) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(receivedAt);
    return match ? `${match[3]}.${match[2]}.${match[1]}` : '';
  }
  return date.toLocaleString('he-IL', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}

export function intakeScheduleAt(mode: 'leads' | 'demos', row: {
  received_at?: string | null;
  preferred_at?: string | null;
  created_at?: string | null;
}): string | null {
  return mode === 'leads' ? row.received_at ?? null : row.preferred_at ?? row.created_at ?? null;
}
