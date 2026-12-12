import { describe, expect, it } from 'vitest';
import { insertMessageText } from './messageField';

describe('outbound message insertion', () => {
  it('inserts an emoji at the cursor without replacing existing text', () => {
    expect(insertMessageText('שלום עולם', '😀', 4, 4)).toEqual({ value: 'שלום😀 עולם', cursor: 6 });
  });
  it('replaces only the selected text', () => {
    expect(insertMessageText('שלום עולם', '❤️', 5, 9)).toEqual({ value: 'שלום ❤️', cursor: 7 });
  });
  it('does not bypass the content field limit', () => {
    expect(insertMessageText('מלא', '😀', 3, 3, 3)).toBeNull();
  });
});