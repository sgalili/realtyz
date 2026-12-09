import { describe, expect, it } from 'vitest';
import { crmResultLinks, renderScheduleAnswer } from '../../supabase/functions/_shared/ritaActionLinks';
import { extractRitaActionLinks } from '@/lib/ritaChatPresentation';

describe('Rita action buttons', () => {
  it('adds an open button for each record Rita created or changed', () => {
    const text = crmResultLinks([
      { kind: 'create_contact', ok: true, id: 'L1' },
      { kind: 'create_task', ok: true, id: 'T1' },
      { kind: 'schedule_tour', ok: true, id: 'R1', report: { lead_id: 'L1', client_name: 'נועה' } },
      { kind: 'update_task', ok: false, id: 'T2' },
    ]);
    const hrefs = extractRitaActionLinks(text).links.map(l => l.href);
    expect(hrefs).toEqual(['/lead-crm/L1', '/command-center?tab=tasks&focus=T1', '/command-center?tab=tours&focus=R1']);
  });
  it('lists tasks and tours with buttons that open them', () => {
    const out = extractRitaActionLinks(renderScheduleAnswer([
      { kind: 'tour', id: 'R1', title: 'נועה, הרצל 5', when: '2026-12-10T10:00:00Z' },
      { kind: 'task', id: 'T1', title: 'להתקשר', when: null },
    ]));
    expect(out.links.map(l => l.href)).toEqual(['/command-center?tab=tours&focus=R1', '/command-center?tab=tasks&focus=T1']);
    expect(out.text).toContain('ללא מועד');
  });
});
