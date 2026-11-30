import { describe, expect, it } from 'vitest';
import { pendingSocialPayload, pendingPostDraft, socialPublishReady } from './pendingSocialPosts';

const ready = { channel: 'facebook', cloudActive: true, workerReady: true, pageReady: true, instagramReady: true, publishToPage: true, groupIds: ['ext:123'], readyGroupIds: ['123'] };
describe('pending social release rules', () => {
  it('keeps Facebook pending without a live cloud connection', () => { expect(socialPublishReady({ ...ready, cloudActive: false })).toBe(false); });
  it('keeps Facebook pending until every selected group is ready', () => { expect(socialPublishReady({ ...ready, readyGroupIds: [] })).toBe(false); });
  it('allows explicitly releasing a connected Page and ready groups', () => { expect(socialPublishReady(ready)).toBe(true); });
  it('rejects group-only publishing without any target', () => { expect(socialPublishReady({ ...ready, publishToPage: false, groupIds: [] })).toBe(false); });
  it('requires an Instagram identity and connected Page', () => { expect(socialPublishReady({ ...ready, channel: 'instagram', instagramReady: false })).toBe(false); });
  it('restores post text, targets, media and options without publishing', () => {
    const payload = pendingSocialPayload.parse({ body: 'פוסט בדיקה', group_ids: ['123'], media_urls: ['https://example.com/photo.jpg'], publish_to_page: false, first_comment: 'תגובה', first_comment_enabled: true });
    const draft = pendingPostDraft({ id: 'saved', channel: 'facebook', payload, updated_at: '2026-11-30T00:00:00Z' });
    expect(draft.body).toBe('פוסט בדיקה'); expect(draft.groupIds).toEqual(['123']); expect(draft.attachments[0]?.url).toBe('https://example.com/photo.jpg'); expect(draft.publishToPage).toBe(false); expect(draft.firstComment).toBe('תגובה');
  });
});