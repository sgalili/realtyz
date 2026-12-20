import { describe, expect, it } from 'vitest';
import { isOptOutText, withOptOutFooter, OPT_OUT_FOOTER } from '../../supabase/functions/_shared/waOptOut';

describe('waOptOut', () => {
  it('detects short removal replies only', () => {
    for (const t of ['הסרה', 'הסר', 'להסרה', 'הסירו אותי', 'STOP', 'לא מעוניין.', 'תפסיקו!']) expect(isOptOutText(t)).toBe(true);
    for (const t of ['אשמח להסרה של הנכס מהלוח', 'מה המחיר?', 'כן', '', 'אני לא מעוניין בדירה הזאת אבל יש לי שאלה']) expect(isOptOutText(t)).toBe(false);
  });
  it('adds the footer once', () => {
    expect(withOptOutFooter('שלום')).toBe(`שלום\n\n${OPT_OUT_FOOTER}`);
    expect(withOptOutFooter('להסרה השב הסרה')).toBe('להסרה השב הסרה');
    expect(withOptOutFooter('\u200f')).toBe(OPT_OUT_FOOTER);
  });
});
