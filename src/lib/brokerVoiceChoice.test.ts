import { describe, expect, it } from 'vitest';
import { brokerVoiceChoice } from './brokerVoiceChoice';

describe('recording consent, not automatic call consent', () => {
  it('accepts an explicit yes to the recording offer', () => expect(brokerVoiceChoice('כן')).toBe('accept'));
  it.each(['לא מעוניין שתשלחי לי הודעה מוקלטת', 'לא רוצה הקלטה', 'בלי הודעה קולית', 'לא תודה'])('declines recording without unsubscribing: %s', text => expect(brokerVoiceChoice(text)).toBe('decline'));
  it('does not treat a question as recording consent', () => expect(brokerVoiceChoice('איך זה עובד?')).toBe('question'));
  it('preserves explicit unsubscribe', () => expect(brokerVoiceChoice('הסרה')).toBe('stop'));
});