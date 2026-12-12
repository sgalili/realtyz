import { expect, it } from 'vitest';
import { mergePersonalWaRecipients, personalWaRecipientMatches, personalWaRecipientName, personalWaRecipientPhoto } from './personalWaRecipients';
it('matches the full saved name independent of spacing, case and Hebrew marks', () => {
  const row = { id: '972546811841@c.us', name: 'שַׁי גלילי David' };
  expect(personalWaRecipientMatches(row, 'שי  גלילי')).toBe(true);
  expect(personalWaRecipientMatches(row, 'DAVID')).toBe(true);
  expect(personalWaRecipientMatches(row, 'שם אחר')).toBe(false);
});
it('searches local and international formatted phone numbers and extra contact facts', () => {
  const row = { id: '972546811841@c.us', name: 'שי גלילי' };
  expect(personalWaRecipientMatches(row, '054-6811841')).toBe(true);
  expect(personalWaRecipientMatches(row, '+972 54 6811841')).toBe(true);
  expect(personalWaRecipientMatches(row, 'הרצליה', 'לקוח הרצליה')).toBe(true);
  expect(personalWaRecipientMatches(row, 'שם 0546811841')).toBe(false);
});
it('uses an actual full display name rather than a phone or empty provider field', () => {
  expect(personalWaRecipientName({ name: '', contactName: 'דני כהן' })).toBe('דני כהן');
  expect(personalWaRecipientName({ name: '972501111111@c.us', fullName: 'דני כהן' })).toBe('דני כהן');
  expect(personalWaRecipientName({ name: '972501111111', displayName: 'דני כהן' })).toBe('דני כהן');
  expect(personalWaRecipientName({ name: '', contactName: '' })).toBe('');
});
it('retains valid profile photos and rejects active image URLs', () => {
  expect(personalWaRecipientPhoto({ avatarUrl: 'https://images.example/avatar.jpg' })).toBe('https://images.example/avatar.jpg');
  expect(personalWaRecipientPhoto({ photo: 'javascript:alert(1)' })).toBeNull();
});
it('keeps resolved names/photos on refresh without restoring removed contacts', () => {
  const id = '972501111111@c.us';
  const saved = [{ id, name: 'דני כהן', photo: 'https://images.example/dani.jpg' }, { id: 'b', name: 'נמחק' }];
  expect(mergePersonalWaRecipients([{ id, name: id }], saved)).toEqual([{ id, name: 'דני כהן', photo: 'https://images.example/dani.jpg' }]);
});