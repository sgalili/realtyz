import { expect, it } from 'vitest';
import { canShowWaContentEditor, rememberWaFreeMessage } from './waComposerVisibility';
it('retains the exact unsent free message when returning to the content menu', () => {
  const text = '  שלום\nשורה נוספת 😊  ';
  const saved = rememberWaFreeMessage('free', text, '');
  expect(rememberWaFreeMessage('', '', saved)).toBe(text);
});
it('does not replace a free message with property or sent-history text', () => {
  expect(rememberWaFreeMessage('property', 'נכס אחר', 'טיוטה שלי')).toBe('טיוטה שלי');
  expect(rememberWaFreeMessage('sent', 'הודעה ישנה', 'טיוטה שלי')).toBe('טיוטה שלי');
});
it('retains an intentional deletion of the free message', () => {
  expect(rememberWaFreeMessage('free', '', 'טיוטה שלי')).toBe('');
});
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
