import { z } from 'zod';

export const personalWaReplySchema = z.object({
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7).transform(days => [...new Set(days)].sort()),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  dailyHours: z.array(z.object({ day: z.number().int().min(0).max(6), start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).refine(value => value.start < value.end)).max(7).optional(),
  identity: z.enum(['self', 'rita']),
  mode: z.enum(['notify', 'copilot', 'autopilot']),
}).refine(value => !value.dailyHours || (value.dailyHours.length === value.days.length && new Set(value.dailyHours.map(row => row.day)).size === value.days.length && value.days.every(day => value.dailyHours?.some(row => row.day === day))), { message: 'יש להגדיר שעות לכל יום פעילות' }).refine(value => value.start < value.end, { message: 'שעת הסיום חייבת להיות אחרי שעת ההתחלה' });
export type PersonalWaReplySettings = z.infer<typeof personalWaReplySchema>;
export const defaultPersonalWaReplySettings: PersonalWaReplySettings = { days: [0, 1, 2, 3, 4], start: '09:00', end: '20:00', identity: 'rita', mode: 'copilot' };

export function personalWaReplySettingsChanged(saved: PersonalWaReplySettings, current: PersonalWaReplySettings) {
  const normalized = (value: PersonalWaReplySettings) => ({
    days: [...value.days].sort(), start: value.start, end: value.end,
    identity: value.identity, mode: value.mode,
    dailyHours: value.days.map(day => {
      const hours = value.dailyHours?.find(row => row.day === day);
      return { day, start: hours?.start ?? value.start, end: hours?.end ?? value.end };
    }).sort((a, b) => a.day - b.day),
  });
  return JSON.stringify(normalized(saved)) !== JSON.stringify(normalized(current));
}

export function personalWaReplyWindow(settings: PersonalWaReplySettings, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(part('weekday'));
  const time = `${part('hour')}:${part('minute')}`;
  const hours = settings.dailyHours ? settings.dailyHours.find(row => row.day === day) : settings;
  return settings.days.includes(day) && !!hours && time >= hours.start && time < hours.end;
}

export function personalWaEffectiveReplyMode(settings: PersonalWaReplySettings | null, conversationMode: string) {
  if (!settings || conversationMode === 'manual' || settings.mode === 'notify') return 'manual';
  if (conversationMode === 'copilot' || settings?.mode === 'copilot') return 'copilot';
  return 'autopilot';
}