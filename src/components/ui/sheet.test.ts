import { describe, expect, it } from 'vitest';
import { isPortalledOverlayTarget } from './sheet';

describe('sheet dropdown dismissal', () => {
  it('keeps the sheet open for portalled select and menu content only', () => {
    document.body.innerHTML = '<div data-radix-popper-content-wrapper><button id="choice">choice</button></div><button id="outside">outside</button>';
    expect(isPortalledOverlayTarget(document.getElementById('choice'))).toBe(true);
    expect(isPortalledOverlayTarget(document.getElementById('outside'))).toBe(false);
  });
});
