import type { NoteCategory } from '@/lib/noteActions';
import { isClosedTaskStatus } from '@/lib/crmImport';

export type TimelineEvent = {
  id: string;
  kind: NoteCategory | 'task' | 'system' | 'signature';
  label: string;
  detail: string;
  at: string | null;
  actor?: string | null;
  channel?: string;
  taskStatus?: string;
  /** The task's type (meeting, follow_up, call_summary, note) for its icon. */
  taskType?: string;
  actionGuidance?: string | null;
  messageTarget?: string;
  signatureStatus?: 'pending' | 'signed';
};
export type DatedTimelineEvent = TimelineEvent & { at: string };
export type TimelineFilter = { channel?: string; kind?: string; channels?: string[]; kinds?: string[] };

const CHANNEL_HE: Record<string, string> = { whatsapp:'וואטסאפ',facebook:'פייסבוק',messenger:'מסנג׳ר',instagram:'אינסטגרם',email:'אימייל',telegram:'טלגרם',sms:'מסרון',phone:'טלפון',internal:'פנימי',crm:'CRM',manual:'ידנית',yad2:'יד2',homely:'הומלי',form:'טופס',import:'פעילות' };
const STATUS_HE: Record<string, string> = { pending:'ממתין',open:'פתוח',in_progress:'בטיפול',completed:'הושלם',complete:'הושלם',done:'הושלם',cancelled:'בוטל',canceled:'בוטל',sent:'נשלח',scheduled:'מתוזמן',confirmed:'מאושר',signed:'נחתם',viewed:'נצפה',failed:'נכשל',active:'פעיל',archived:'בארכיון',new:'חדש',no_answer:'אין מענה',busy:'תפוס',missed:'לא נענה',planned:'מתוכנן' };
const ACTIVITY_HE: Record<string, string> = { inbound_call:'שיחה נכנסת',outbound_call:'שיחה יוצאת',inbound:'נכנס',outbound:'יוצא',task:'משימה',note:'הערה',call:'שיחה',message:'הודעה',meeting:'פגישה',interaction:'אינטראקציה',system:'מערכת',signature:'חתימה',signature_request:'בקשת חתימה',signature_signed:'חתימה דיגיטלית',follow_up:'מעקב',tour:'סיור',tour_scheduled:'נקבע סיור',tour_stage_changed:'עדכון סיור',tour_rescheduled:'שינוי מועד סיור',tour_cancelled:'ביטול סיור',viewing:'סיור',created:'נוצר',updated:'עודכן',import:'ייבוא' };
export function timelineHebrew(value: unknown, fallback = 'לא צוין'): string {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_');
  return STATUS_HE[key] ?? CHANNEL_HE[key] ?? ACTIVITY_HE[key] ?? (/[A-Za-z]/.test(raw) ? fallback : raw);
}
export function timelineChannelHebrew(value: unknown): string {
  return timelineHebrew(value, 'ערוץ אחר');
}
export function timelineStatusHebrew(value: unknown): string {
  return timelineHebrew(value, 'סטטוס לא צוין');
}
export function timelineStatusInLabel(label: unknown, status: unknown): boolean {
  const translated = timelineStatusHebrew(status);
  const finals: Record<string, string> = { 'ן':'נ','ם':'מ','ך':'כ','ף':'פ','ץ':'צ' };
  const root = (text: string) => text.trim().replace(/[הת]$/, '').replace(/[ןםךףץ]/g, c => finals[c] ?? c);
  const wanted = root(translated);
  if (!wanted) return false;
  // Matches "פתוח" against "פתוחה" or "משימה פתוחה" so a status never shows twice.
  return uniqueTimelineText(label).split(/\s*·\s*|\s+/).some(part => root(part) === wanted);
}
export function uniqueTimelineText(...values: unknown[]): string {
  const seen = new Set<string>();
  return values.flatMap(value => String(value ?? '').split(' · ')).map(part => part.trim()).filter(part => {
    const key = part.replace(/\s+/g, ' ');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(' · ');
}
export function timelineTextOutsideLabel(label: unknown, value: unknown): string {
  const labels = new Set(uniqueTimelineText(label).split(' · '));
  const withoutRepeatedLines = String(value ?? '').split(/\r?\n/).filter(line => !labels.has(line.trim())).join('\n');
  return uniqueTimelineText(withoutRepeatedLines).split(' · ').filter(part => part && !labels.has(part)).join(' · ');
}

/** Never manufactures a timestamp for incomplete source records. */
export function timelineDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
export function timelineMessageTarget(id: string, imported = false): string {
  return imported ? `crm-activity-${id}` : id;
}
export function isOpenTimelineTask(event: TimelineEvent): boolean {
  return event.kind === 'task' && !isClosedTaskStatus(event.taskStatus);
}
export function timelineEvents(events: TimelineEvent[], filter: TimelineFilter = {}): DatedTimelineEvent[] {
  const channels = filter.channels ?? (filter.channel ? [filter.channel] : []);
  const kinds = filter.kinds ?? (filter.kind ? [filter.kind] : []);
  return events.flatMap(event => {
    const at = timelineDate(event.at);
    return at && (!channels.length || (!!event.channel && channels.includes(event.channel))) && (!kinds.length || kinds.includes(event.kind))
      ? [{ ...event, at }] : [];
  }).sort((a, b) => Number(isOpenTimelineTask(b)) - Number(isOpenTimelineTask(a))
    || Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}
export function recentTimelineEvents(events: TimelineEvent[]): DatedTimelineEvent[] {
  return timelineEvents(events).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 5);
}
export const TIMELINE_ROTATION_MS = 6000;
export function shouldRotateTimeline(count: number, expanded: boolean, paused: boolean, reducedMotion: boolean): boolean {
  return count > 1 && !expanded && !paused && !reducedMotion;
}
export function timelineInboxUrl(lead: string, event: TimelineEvent): string | null {
  if (!event.messageTarget || !event.channel) return null;
  return `/inbox?${new URLSearchParams({ lead, channel: event.channel, message: event.messageTarget })}`;
}

/** In-app destination for a timeline event's original record; messages use timelineInboxUrl instead. */
export function timelineSourceUrl(event: Pick<TimelineEvent, 'id' | 'kind'>): string | null {
  const id = event.id.replace(/^[a-z]+-/, '');
  if (event.id.startsWith('task-')) return `/command-center?tab=tasks&focus=${encodeURIComponent(id)}`;
  if (event.id.startsWith('tour-')) return `/command-center?tab=tours&focus=${encodeURIComponent(id)}`;
  if (event.id.startsWith('meet-')) return `/command-center?tab=calls&focus=${encodeURIComponent(id)}`;
  if (event.id.startsWith('doc-') || event.kind === 'signature') return '/signatures';
  if (event.kind === 'call') return '/command-center?tab=calls';
  return null;
}

/** Index of the next autoplay slide; wraps to the first item after the last. */
export function nextTimelineSlide(current: number, total: number): number {
  return total > 0 ? (current + 1) % total : 0;
}
export const TIMELINE_AUTOPLAY_MS = 6000;
