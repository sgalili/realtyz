import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { InboxVoiceRecorder } from './InboxVoiceRecorder';
const mocks = vi.hoisted(() => ({ transcript: 'שלום, זו הודעה מתומללת', toggle: vi.fn() }));
vi.mock('@/hooks/useVoiceRecorder', () => ({ useVoiceRecorder: ({ onTranscript }: { onTranscript: (text: string) => void }) => ({ isTranscribing: false, isStarting: false, isRecording: false, toggle: () => { mocks.toggle(); onTranscript(mocks.transcript); } }) }));
afterEach(cleanup);
it('puts dictated speech into the existing draft without attaching or submitting', () => {
  const submit = vi.fn();
  const attach = vi.fn();
  function Example() {
    const [draft, setDraft] = useState('טיוטה');
    return <form onSubmit={submit}><input aria-label="תוכן" value={draft} onChange={event => setDraft(event.target.value)} /><input type="file" onChange={attach} /><InboxVoiceRecorder onText={text => setDraft(current => `${current} ${text}`)} /></form>;
  }
  render(<Example />);
  fireEvent.click(screen.getByRole('button', { name: 'הקלטה ותמלול לטקסט' }));
  expect(screen.getByRole('textbox', { name: 'תוכן' })).toHaveValue('טיוטה שלום, זו הודעה מתומללת');
  expect(mocks.toggle).toHaveBeenCalledOnce();
  expect(attach).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});