import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { transcriptionErrorMessage, useVoiceRecorder } from './useVoiceRecorder';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
let audioFrame: ((event: { inputBuffer: { getChannelData: () => Float32Array } }) => void) | null = null;
const stopTrack = vi.fn();
const microphone = vi.fn();
class TestAudioContext {
  sampleRate = 16000;
  state = 'running';
  destination = {};
  createMediaStreamSource() { return { connect: vi.fn(), disconnect: vi.fn() }; }
  createGain() { return { gain: { value: 1 }, connect: vi.fn() }; }
  createScriptProcessor() {
    return { set onaudioprocess(value: typeof audioFrame) { audioFrame = value; }, connect: vi.fn(), disconnect: vi.fn() };
  }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
beforeEach(() => {
  vi.clearAllMocks(); audioFrame = null;
  microphone.mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: microphone } });
  vi.stubGlobal('AudioContext', TestAudioContext);
  mocks.invoke.mockResolvedValue({ data: { text: 'טקסט מתומלל' }, error: null });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('voice recorder rules', () => {
  it.each([4096, 8000, 16000 * 180])('transcribes %i captured samples without a timer-based rejection or trimming', async (length) => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() => useVoiceRecorder({ language: 'he', onTranscript }));
    await act(async () => { await result.current.start(); });
    const frame = audioFrame;
    if (!frame) throw new Error('Audio capture did not start');
    act(() => frame({ inputBuffer: { getChannelData: () => new Float32Array(length) } }));
    expect(result.current.isRecording).toBe(true);
    await act(async () => { await result.current.stop(); });
    expect(onTranscript).toHaveBeenCalledWith('טקסט מתומלל');
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    const call = mocks.invoke.mock.calls[0];
    const request = call?.[1] as { body: { audio_data_url: string; language: string } } | undefined;
    if (!request) throw new Error('Missing transcription request');
    expect(request.body.language).toBe('he');
    const audio = atob(request.body.audio_data_url.split(',')[1] ?? '');
    expect(audio.length).toBe(44 + length * 2);
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });
  it('explains denied microphone permission and does not transcribe', async () => {
    microphone.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    const onError = vi.fn();
    const { result } = renderHook(() => useVoiceRecorder({ onError }));
    await act(async () => { await result.current.start(); });
    expect(onError).toHaveBeenCalledWith('הגישה למיקרופון נחסמה. אשרו הרשאת מיקרופון בדפדפן ונסו שוב');
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(result.current.isBusy).toBe(false);
  });
  it('explains unsupported microphone capture without opening a file picker', async () => {
    vi.stubGlobal('navigator', {});
    const onError = vi.fn();
    const { result } = renderHook(() => useVoiceRecorder({ onError }));
    await act(async () => { await result.current.start(); });
    expect(onError).toHaveBeenCalledWith('הדפדפן הזה לא תומך במיקרופון. פתחו בדפדפן מעודכן ונסו שוב');
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it('translates server codes to Hebrew', () => {
    expect(transcriptionErrorMessage('empty_recording')).toContain('לא נקלט שמע');
    expect(transcriptionErrorMessage('transcription_busy')).toContain('עמוס');
    expect(transcriptionErrorMessage('transcription_temporarily_unavailable')).toContain('תקלה זמנית');
    expect(transcriptionErrorMessage('Some English error')).not.toMatch(/[A-Za-z]/);
  });
});
