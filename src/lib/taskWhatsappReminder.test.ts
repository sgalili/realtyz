import { describe, expect, it } from 'vitest';
import { buildTaskWhatsappReminder, TASK_WHATSAPP_RECIPIENT_OPTIONS } from './taskWhatsappReminder';

describe('task WhatsApp reminder choice', () => {
  it('defaults to no WhatsApp and offers client or broker explicitly', () => {
    expect(TASK_WHATSAPP_RECIPIENT_OPTIONS.map(option => option.value)).toEqual(['none', 'client', 'owner']);
  });

  it('addresses the client with the task and Israel time', () => {
    const body = buildTaskWhatsappReminder({ recipient: 'client', leadName: 'נועה', title: 'שיחת מעקב', scheduledFor: '2026-12-10T11:24:00+00:00' });
    expect(body).toContain('שלום נועה');
    expect(body).toContain('שיחת מעקב');
    expect(body).toContain('13:24');
    expect(body).not.toMatch(/[—–]|---|--/);
  });

  it('addresses the broker without exposing a client greeting', () => {
    const body = buildTaskWhatsappReminder({ recipient: 'owner', leadName: 'נועה', title: 'בדיקת סטטוס', scheduledFor: '2026-12-10T11:24:00+00:00' });
    expect(body).toContain('תזכורת מטלה עבור נועה');
    expect(body).not.toContain('שלום נועה');
  });
});
