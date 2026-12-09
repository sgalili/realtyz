import { GoogleServiceConnectCard } from '@/components/profile/GoogleServiceConnectCard';

/** Compact task-form entry to the complete, canonical Google Calendar connection flow. */
export function GoogleCalendarConnectCard() {
  return <GoogleServiceConnectCard compact platform="google_calendar" title="יומן גוגל" hint="" brand="calendar" ctaLabel="התחברות ליומן גוגל" />;
}
