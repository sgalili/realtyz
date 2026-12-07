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
  actionGuidance?: string | null;
  messageTarget?: string;
  signatureStatus?: 'pending' | 'signed';
};
export type DatedTimelineEvent = TimelineEvent & { at: string };
export type TimelineFilter = { channel?: string; kind?: string };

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
  return events.flatMap(event => {
    const at = timelineDate(event.at);
    return at && (!filter.channel || event.channel === filter.channel) && (!filter.kind || event.kind === filter.kind)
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
