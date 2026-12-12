import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatMessageInput } from './ChatMessageInput';

vi.mock('@/i18n/personalLanguage', () => ({ usePersonalLanguage: () => ({ command: (value: unknown) => value }), localizeControlNode: (value: unknown) => value }));
vi.mock('@/hooks/useVoiceRecorder', () => ({ useVoiceRecorder: ({ onTranscript }: { onTranscript: (text: string) => void }) => ({ isStarting: false, isRecording: false, isTranscribing: false, toggle: () => onTranscript('תמלול') }) }));
afterEach(cleanup);
it('dictation remains usable after focus and pauses without attaching audio or sending', () => {
  const submit = vi.fn();
  function Example() {
    const [value, setValue] = useState('');
    return <form onSubmit={submit}><ChatMessageInput value={value} onChange={event => setValue(event.target.value)} aria-label="תוכן" onText={text => setValue(previous => [previous, text].filter(Boolean).join(' '))} /></form>;
  }
  render(<Example />);
  fireEvent.focus(screen.getByRole('textbox'));
  fireEvent.click(screen.getByRole('button', { name: 'הקלטה ותמלול לטקסט' }));
  fireEvent.click(screen.getByRole('button', { name: 'הקלטה ותמלול לטקסט' }));
  expect(screen.getByRole('textbox')).toHaveValue('תמלול תמלול');
  expect(submit).not.toHaveBeenCalled();
});