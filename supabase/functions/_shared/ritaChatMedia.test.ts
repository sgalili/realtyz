import { describe, expect, it } from 'vitest';
import { nextDeliveryStatus, ritaMediaKind } from './ritaChatMedia';

describe('nextDeliveryStatus', () => {
  it('moves ticks forward only', () => {
    expect(nextDeliveryStatus(null, 'sent')).toBe('sent');
    expect(nextDeliveryStatus('sent', 'delivered')).toBe('delivered');
    expect(nextDeliveryStatus('delivered', 'read')).toBe('read');
    expect(nextDeliveryStatus('read', 'delivered')).toBeNull();
    expect(nextDeliveryStatus('read', 'read')).toBeNull();
  });
  it('records a failure only before delivery', () => {
    expect(nextDeliveryStatus('sent', 'failed')).toBe('failed');
    expect(nextDeliveryStatus('delivered', 'failed')).toBeNull();
  });
});

describe('ritaMediaKind', () => {
  it('maps files to WhatsApp message types', () => {
    expect(ritaMediaKind('image/jpeg')).toBe('image');
    expect(ritaMediaKind('video/mp4')).toBe('video');
    expect(ritaMediaKind('audio/ogg')).toBe('audio');
    expect(ritaMediaKind('image/gif')).toBe('document');
    expect(ritaMediaKind('application/pdf')).toBe('document');
  });
});
