import { describe, expect, it } from 'vitest';
import { MIN_RECORDING_SECONDS, transcriptionErrorMessage } from './useVoiceRecorder';

describe('voice recorder rules', () => {
  it('rejects only recordings under half a second', () => {
    expect(MIN_RECORDING_SECONDS).toBe(0.5);
  });
  it('translates server codes to Hebrew', () => {
    expect(transcriptionErrorMessage('empty_recording')).toContain('לא נקלט שמע');
    expect(transcriptionErrorMessage('transcription_busy')).toContain('עמוס');
    expect(transcriptionErrorMessage('transcription_temporarily_unavailable')).toContain('תקלה זמנית');
    expect(transcriptionErrorMessage('Some English error')).not.toMatch(/[A-Za-z]/);
  });
});
