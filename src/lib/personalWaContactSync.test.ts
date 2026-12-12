import { describe, expect, it } from 'vitest';
import { applyContactSyncDetails, contactAvatarResult, prepareContactSync } from './personalWaContactSync';

describe('saved personal contact delta', () => {
  it('does not interpret an incomplete provider response as a deleted photo', () => {
    expect(contactAvatarResult({}).valid).toBe(false);
    expect(contactAvatarResult({ available: false }).valid).toBe(true);
    expect(contactAvatarResult({ urlAvatar: '' }).valid).toBe(true);
  });
  it('adds new contacts and removes contacts absent from the authoritative address book', () => {
    expect(prepareContactSync([{ id: 'new', name: 'חדש' }], [{ id: 'deleted', name: 'נמחק' }]).map(row => row.id)).toEqual(['new']);
  });
  it('preserves saved names and photos while the full initial list is being enriched', () => {
    expect(prepareContactSync([{ id: 'a', name: 'a' }], [{ id: 'a', name: 'שם מלא', photo: 'https://example.org/a.jpg' }])[0]).toEqual({ id: 'a', name: 'שם מלא', photo: 'https://example.org/a.jpg' });
  });
  it('updates a changed profile photo without replacing the address book name', () => {
    expect(applyContactSyncDetails([{ id: 'a', name: 'שם מלא', photo: 'old' }], [{ id: 'a', name: 'אחר', photo: 'new' }])[0]).toEqual({ id: 'a', name: 'שם מלא', photo: 'new' });
  });
  it('clears a photo only after a successful explicit absent-photo result', () => {
    expect(applyContactSyncDetails([{ id: 'a', name: 'שם', photo: 'old' }], [{ id: 'a', name: null, photo: null }])[0]?.photo).toBeNull();
    expect(applyContactSyncDetails([{ id: 'a', name: 'שם', photo: 'old' }], [])[0]?.photo).toBe('old');
  });
  it('enriches contacts outside the visible viewport', () => {
    const rows = Array.from({ length: 11831 }, (_, i) => ({ id: String(i), name: String(i) }));
    expect(applyContactSyncDetails(rows, [{ id: '11830', name: 'אחרון', photo: 'photo' }])[11830]).toEqual({ id: '11830', name: 'אחרון', photo: 'photo' });
  });
});