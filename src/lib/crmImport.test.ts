import { describe, expect, it } from 'vitest';
import {
  conversationFlag,
  conversationFlagNeedsAction,
  importedTaskDueAt,
  importedTaskPriority,
  importedTaskStatus,
  isClosedTaskStatus,
  taskFilterMatches,
  type CrmImportRow,
} from './crmImport';

const row = (status: string, date = '2026-12-08'): CrmImportRow => ({
  id: '1', action_type: 'crm_import_task', platform: 'task', content: 'מעקב', created_at: `${date}T10:00:00+00:00`,
  metadata: { data: { 'סטטוס': status, 'תאריך יעד': date, 'עדיפות': 'גבוהה' } },
});

describe('imported CRM tasks', () => {
  it('reads Hebrew source status, due date and priority without inventing values', () => {
    const task = row('פתוח');
    expect(importedTaskStatus(task)).toBe('פתוח');
    expect(importedTaskDueAt(task)).toBe('2026-12-08T10:00:00+00:00');
    expect(importedTaskPriority(task)).toBe('high');
  });

  it.each(['בוצע', 'הושלם', 'סגור', 'בוטל', 'completed', 'cancelled'])('treats %s as closed', status => {
    expect(isClosedTaskStatus(status)).toBe(true);
  });

  it('does not invent a due date when the source date is missing', () => {
    const task = row('פתוח');
    (task.metadata as any).data['תאריך יעד'] = null;
    expect(importedTaskDueAt(task)).toBeNull();
    expect(taskFilterMatches({ status: 'פתוח', dueAt: null }, 'missing_date')).toBe(true);
    expect(taskFilterMatches({ status: 'פתוח', dueAt: null }, 'overdue')).toBe(false);
  });

  it('keeps completed and cancelled tasks out of open and overdue lists', () => {
    const done = { status: 'בוצע', dueAt: '2026-12-01T10:00:00+00:00' };
    const now = new Date('2026-12-07T12:00:00+02:00');
    expect(taskFilterMatches(done, 'open', now)).toBe(false);
    expect(taskFilterMatches(done, 'overdue', now)).toBe(false);
    expect(taskFilterMatches(done, 'completed', now)).toBe(true);
  });

  it('separates today, the next seven days and overdue tasks', () => {
    const now = new Date('2026-12-07T12:00:00+02:00');
    expect(taskFilterMatches({ status: 'פתוח', dueAt: '2026-12-07T15:00:00+02:00' }, 'today', now)).toBe(true);
    expect(taskFilterMatches({ status: 'פתוח', dueAt: '2026-12-10T15:00:00+02:00' }, 'upcoming', now)).toBe(true);
    expect(taskFilterMatches({ status: 'פתוח', dueAt: '2026-12-06T15:00:00+02:00' }, 'overdue', now)).toBe(true);
    expect(taskFilterMatches({ status: 'פתוח', dueAt: '2026-12-07T10:00:00+02:00' }, 'overdue', now)).toBe(true);
  });
});

describe('imported conversation flags', () => {
  it('marks explicit sent details as follow-up, not as a new sent message', () => {
    const activity = { ...row('פתוח'), content: 'אודי שלח תמונות ופרטים. ממתין לתשובה.' };
    expect(conversationFlag({ status: 'active' }, [activity], [])?.label).toBe('נשלחו פרטים · למעקב');
  });

  it('recognizes explicit imported photo delivery wording', () => {
    const activity = { ...row('פתוח'), content: 'תמונות הפעמונית נשלחו לאלי ביבס' };
    expect(conversationFlag({ status: 'active' }, [activity], [])?.label).toBe('נשלחו פרטים · למעקב');
  });

  it('recognizes an explicit handoff to Ben without treating a recommendation as a handoff', () => {
    const activity = { ...row('פתוח'), content: 'אודי הפנה אותם לבן לגזיאל; ביקור טרם אושר.' };
    expect(conversationFlag({ status: 'active' }, [activity], [])?.label).toBe('הועבר לטיפול נוסף');
    const recommendation = { ...row('פתוח'), content: 'בן המליץ שלא להמשיך' };
    expect(conversationFlag({ status: 'active' }, [recommendation], [])?.label).not.toBe('הועבר לטיפול נוסף');
  });

  it('does not mark a closed contact as waiting', () => {
    const activity = { ...row('פתוח'), content: 'לא נראית תשובה' };
    expect(conversationFlag({ status: 'סגור – ללא המשך טיפול' }, [activity], [])?.tone).toBe('closed');
  });

  it('opens the red-corner action only for a concrete open follow-up', () => {
    const activity = { ...row('פתוח'), content: 'לא נראית תשובה' };
    const openFlag = conversationFlag({ status: 'active' }, [activity], []);
    const closedFlag = conversationFlag({ status: 'סגור – ללא המשך טיפול' }, [activity], []);
    expect(conversationFlagNeedsAction(openFlag)).toBe(true);
    expect(conversationFlagNeedsAction(closedFlag)).toBe(false);
    expect(conversationFlagNeedsAction(null)).toBe(false);
  });
});
