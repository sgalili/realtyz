import { describe, expect, it } from 'bun:test';
import { inboundMediaNode, mediaAckText, mediaFailText, mediaMessageText } from './ritaInboundMedia';
import { stripStrayReplyPrefix } from './ritaReplyClean';

describe('Rita inbound files', () => {
  it('finds the file node of a WhatsApp message', () => {
    expect(inboundMediaNode({ type: 'image', image: { id: 'm1', mime_type: 'image/jpeg', caption: ' מה זה ' } })).toEqual({ kind: 'image', id: 'm1', mime: 'image/jpeg', name: '', caption: 'מה זה' });
    expect(inboundMediaNode({ type: 'text', text: { body: 'היי' } })).toBeNull();
  });
  it('acknowledges by type, without hyphens', () => {
    expect(mediaAckText('image')).toBe('קיבלתי את התמונה, בודקת אותה עכשיו');
    expect(mediaAckText('document')).toContain('הקובץ');
    expect(mediaAckText('audio')).toContain('ההודעה הקולית');
    for (const t of [mediaAckText('video'), mediaFailText('image'), mediaAckText('image', 3)]) expect(t).not.toMatch(/[-–—־]/);
  });
  it('turns a read screenshot into a message Rita can answer', () => {
    const text = mediaMessageText({ kind: 'image', caption: 'למה זה לא עובד?', content: 'צילום מסך של עמוד הכניסה, שגיאה: קוד שגוי' });
    expect(text.startsWith('[')).toBe(false);
    expect(text).toContain('קוד שגוי');
    expect(text).toContain('למה זה לא עובד?');
    expect(mediaMessageText({ kind: 'audio', content: 'שלום ריטה' })).toBe('שלום ריטה');
    expect(mediaMessageText({ kind: 'image', content: null })).toContain('לא ניתן היה לפתוח');
  });
  it('drops the stray status circle at the start of a reply only', () => {
    expect(stripStrayReplyPrefix('🟢 היי יורם, אני כאן')).toBe('היי יורם, אני כאן');
    expect(stripStrayReplyPrefix('היי\n\n🟢 חיבור ישיר')).toBe('היי\n\n🟢 חיבור ישיר');
    expect(stripStrayReplyPrefix('🟢')).toBe('🟢');
  });
});
