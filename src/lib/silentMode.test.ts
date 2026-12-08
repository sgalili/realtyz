import { afterEach, expect, it, vi } from 'vitest';

const originalPlay = HTMLMediaElement.prototype.play;
afterEach(() => { vi.unstubAllGlobals(); HTMLMediaElement.prototype.play = originalPlay; });

it('keeps general playback suspended while allowing microphone capture to run', async () => {
  class TestContext {
    state = 'suspended';
    async suspend() { this.state = 'suspended'; }
    async resume() { this.state = 'running'; }
    createOscillator() { return { start: vi.fn() }; }
  }
  vi.stubGlobal('AudioContext', TestContext);
  const { createMicrophoneCaptureContext, enableGlobalSilentMode } = await import('./silentMode');
  enableGlobalSilentMode();
  const normal = new window.AudioContext();
  await normal.resume();
  expect(normal.state).toBe('suspended');
  const capture = createMicrophoneCaptureContext();
  await capture.resume();
  expect(capture.state).toBe('running');
});