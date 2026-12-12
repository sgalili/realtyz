import { expect, it } from 'vitest';
import { canShowWaContentEditor } from './waComposerVisibility';
it('allows free-message composition without an active conversation or property', () => {
  expect(canShowWaContentEditor('free', false, false)).toBe(true);
  expect(canShowWaContentEditor('', false, false)).toBe(false);
});
it('hides content when no active conversation recipients exist', () => {
  expect(canShowWaContentEditor('active', false, false)).toBe(false);
  expect(canShowWaContentEditor('active', true, false)).toBe(true);
});
it('requires an inventory property before showing its editable message', () => {
  expect(canShowWaContentEditor('property', false, false)).toBe(false);
  expect(canShowWaContentEditor('property', false, true)).toBe(true);
});
it('never adds a message editor beside the recorded voice script', () => {
  expect(canShowWaContentEditor('recorded', true, true)).toBe(false);
});
it('allows editing a reused sent message without requiring an active chat', () => {
  expect(canShowWaContentEditor('sent', false, false)).toBe(true);
});
