import { describe, expect, it } from 'vitest';
import { stripModelLeak, stripRawJson } from '../../supabase/functions/_shared/agentOutput';

describe('stripModelLeak', () => {
  it('drops everything from an English reasoning marker on', () => {
    const leaked = 'בי קישור בתחביר [טקסט](כתובת), כי בוואטסאפ הוא מוצג שבור."\nWait, look at how the model replied\nbefore in the context:\n"[סרי';
    expect(stripRawJson(leaked)).toBe('');
  });
  it('keeps a normal Hebrew answer with a link and a brand name', () => {
    const ok = 'מצוין, הקישור מוכן: https://toraff.co.il/login\nTORAFF כאן בשבילך.';
    expect(stripModelLeak(ok)).toBe(ok);
  });
  it('drops a plain English prose line but keeps the Hebrew around it', () => {
    expect(stripModelLeak('שלום שי\nThis is just some english text here\nממשיכה')).toBe('שלום שי\nממשיכה');
  });
});
