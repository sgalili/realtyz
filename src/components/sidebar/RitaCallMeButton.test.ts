import { expect, it, vi } from 'vitest';
vi.mock('@/lib/ritaVoice.functions', () => ({ startRitaCall: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { ritaCallErrorMessage } from './RitaCallMeButton';

it('explains a missing profile phone instead of a technical role error', () => {
  expect(ritaCallErrorMessage(new Error('ללא ליד ניתן לחייג רק למספר המאומת שלך'))).toContain('מספר הטלפון בפרופיל');
});
it('warns not to redial when the call may already have started', () => {
  expect(ritaCallErrorMessage(new Error('השיחה נשלחה אך עדכון מצב השיחה נכשל'))).toContain('אל תחייגו שוב');
});