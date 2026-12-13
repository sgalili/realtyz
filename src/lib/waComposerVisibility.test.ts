import { expect, it } from 'vitest';
import { canShowFollowupAfterChoice, canShowWaContentEditor, rememberWaFreeMessage } from './waComposerVisibility';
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
it('shows the follow-up area only after a pick in the menu before it', () => {
  const none = { property: false, template: false, savedItem: false, activeRecipients: false, content: '', recording: false };
  expect(canShowFollowupAfterChoice('', none)).toBe(false);
  expect(canShowFollowupAfterChoice('property', none)).toBe(false);
  expect(canShowFollowupAfterChoice('property', { ...none, property: true })).toBe(true);
  expect(canShowFollowupAfterChoice('templates', none)).toBe(false);
  expect(canShowFollowupAfterChoice('templates', { ...none, template: true })).toBe(true);
  expect(canShowFollowupAfterChoice('drafts', none)).toBe(false);
  expect(canShowFollowupAfterChoice('sent', { ...none, savedItem: true })).toBe(true);
  expect(canShowFollowupAfterChoice('active', none)).toBe(false);
  expect(canShowFollowupAfterChoice('free', none)).toBe(false);
});

it('hides free-message follow-up for empty or whitespace-only text and after deletion', () => {
  const picked = { property: false, template: false, savedItem: false, activeRecipients: false, recording: false, content: '' };
  expect(canShowFollowupAfterChoice('free', picked)).toBe(false);
  expect(canShowFollowupAfterChoice('free', { ...picked, content: '  \n  ' })).toBe(false);
  expect(canShowFollowupAfterChoice('free', { ...picked, content: 'שלום' })).toBe(true);
  expect(canShowFollowupAfterChoice('free', { ...picked, content: '' })).toBe(false);
});
it('requires content for other text choices and a recording for recorded messages', () => {
  const picked = { property: false, template: false, savedItem: false, activeRecipients: false, recording: false, content: '' };
  for (const mode of ['brand', 'rita_chat', 'precall']) {
    expect(canShowFollowupAfterChoice(mode, picked)).toBe(false);
    expect(canShowFollowupAfterChoice(mode, { ...picked, content: 'נושא השיחה' })).toBe(true);
  }
  expect(canShowFollowupAfterChoice('recorded', picked)).toBe(false);
  expect(canShowFollowupAfterChoice('recorded', { ...picked, recording: true })).toBe(true);
});
