import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatAudioButton } from './ChatAudioButton';

vi.mock('@/i18n/personalLanguage', () => ({ usePersonalLanguage: () => ({ command: (value: unknown) => value }), localizeControlNode: (value: unknown) => value }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('records an audio attachment without sending, then switches to Send', async () => {
  const send = vi.fn(); const attached = vi.fn(); const stopTrack = vi.fn();
  class Recorder {
    static isTypeSupported() { return true; }
    state = 'inactive'; mimeType = 'audio/webm;codecs=opus';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) }); this.onstop?.(); }
  }
  vi.stubGlobal('MediaRecorder', Recorder);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })) } });
  function Example() {
    const [file, setFile] = useState<File | null>(null);
    return <ChatAudioButton hasContent={!!file} pending={false} onSend={send} onRecorded={value => { attached(value); setFile(value); }} />;
  }
  render(<Example />);
  fireEvent.click(screen.getByRole('button', { name: 'הקלטת הודעה קולית' }));
  await screen.findByRole('button', { name: 'סיום הקלטת הודעה קולית' });
  expect(attached).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'סיום הקלטת הודעה קולית' }));
  await waitFor(() => expect(attached).toHaveBeenCalledOnce());
  const file = attached.mock.calls[0]?.[0] as File;
  expect(file.type).toBe('audio/webm'); expect(file.size).toBe(5);
  expect(send).not.toHaveBeenCalled(); expect(stopTrack).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'שלח' }));
  expect(send).toHaveBeenCalledOnce();
});

it('typed text shows Send instead of starting audio capture', () => {
  const send = vi.fn(); const attached = vi.fn();
  render(<ChatAudioButton hasContent pending={false} onSend={send} onRecorded={attached} />);
  fireEvent.click(screen.getByRole('button', { name: 'שלח' }));
  expect(send).toHaveBeenCalledOnce(); expect(attached).not.toHaveBeenCalled();
});