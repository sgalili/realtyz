import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatAudioButton } from './ChatAudioButton';

vi.mock('@/i18n/personalLanguage', () => ({ usePersonalLanguage: () => ({ command: (value: unknown) => value }), localizeControlNode: (value: unknown) => value }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('records like WhatsApp: stop shows a preview, send hands the file over and sends', async () => {
  const send = vi.fn(); const attached = vi.fn(); const stopTrack = vi.fn();
  class Recorder {
    static isTypeSupported() { return true; }
    state = 'inactive'; mimeType = 'audio/webm;codecs=opus';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() { this.state = 'recording'; }
    pause() { this.state = 'paused'; }
    resume() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) }); this.onstop?.(); }
  }
  vi.stubGlobal('MediaRecorder', Recorder);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })) } });
  function Example() {
    const [file, setFile] = useState<File | null>(null);
    return <div style={{ position: 'relative' }}><ChatAudioButton hasContent={!!file} pending={false} onSend={send} onRecorded={value => { attached(value); setFile(value); }} /></div>;
  }
  render(<Example />);
  fireEvent.click(screen.getByRole('button', { name: 'הקלטת הודעה קולית' }));
  await screen.findByRole('button', { name: 'עצירת ההקלטה' });
  fireEvent.click(screen.getByRole('button', { name: 'השהיית ההקלטה' }));
  expect(screen.getByRole('button', { name: 'המשך ההקלטה' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'עצירת ההקלטה' }));
  await screen.findByRole('button', { name: 'מחיקת ההקלטה' });
  expect(attached).not.toHaveBeenCalled(); expect(stopTrack).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'שליחת ההודעה הקולית' }));
  await waitFor(() => expect(send).toHaveBeenCalledOnce());
  const file = attached.mock.calls[0]?.[0] as File;
  expect(file.type).toBe('audio/webm'); expect(file.size).toBe(5);
});

it('typed text shows Send instead of starting audio capture', () => {
  const send = vi.fn(); const attached = vi.fn();
  render(<ChatAudioButton hasContent pending={false} onSend={send} onRecorded={attached} />);
  fireEvent.click(screen.getByRole('button', { name: 'שלח' }));
  expect(send).toHaveBeenCalledOnce(); expect(attached).not.toHaveBeenCalled();
});