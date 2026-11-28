import { expect, it } from 'vitest';
import { isActiveNote, notePreview } from './accountNoteState';
it('only nonempty unfinished notes are active', () => {
  expect(isActiveNote({ note: 'לבדוק פרטים', completed: false })).toBe(true);
  expect(isActiveNote({ note: 'לבדוק פרטים', completed: true })).toBe(false);
  expect(isActiveNote({ note: '  ', completed: false })).toBe(false);
});
it('reopening a completed note restores the active state', () => expect(isActiveNote({ note: 'לבדוק פרטים', completed: false })).toBe(true));
it('preserves full multiline content below the first-line preview', () => expect(notePreview('ראשונה\r\nשנייה\nשלישית')).toEqual({ first: 'ראשונה', rest: 'שנייה\nשלישית' }));