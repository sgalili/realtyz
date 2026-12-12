import { createRef, useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Textarea, appendDictationText } from './textarea';

vi.mock('@/i18n/personalLanguage', () => ({ usePersonalLanguage: () => ({ command: (value: unknown) => value, gender: 'male' }), localizeControlNode: (value: unknown) => value }));
vi.mock('@/hooks/useVoiceRecorder', () => ({ useVoiceRecorder: ({ onTranscript }: { onTranscript: (text: string) => void }) => {
  const [recording, setRecording] = useState(false);
  return { isStarting: false, isTranscribing: false, isRecording: recording, toggle: () => { if (recording) onTranscript('תוספת מהקלטה'); setRecording(!recording); } };
} }));
vi.mock('@/components/chat/ChatEmojiPicker', () => ({ ChatEmojiPicker: ({ onSelect }: { onSelect: (emoji: string) => void }) => <button type="button" aria-label="בחירת אימוג׳י" onClick={() => onSelect('😀')}>אימוג׳י</button> }));
afterEach(cleanup);

describe('shared textarea dictation', () => {
  it('inserts an emoji at the selection through controlled state without submitting', () => {
    const submit = vi.fn();
    function Example() {
      const [value, setValue] = useState('שלום עולם');
      return <form onSubmit={submit}><Textarea value={value} aria-label="תוכן" onChange={event => setValue(event.target.value)} /></form>;
    }
    render(<Example />);
    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    field.setSelectionRange(4, 4);
    fireEvent.click(screen.getByRole('button', { name: 'בחירת אימוג׳י' }));
    expect(field.value).toBe('שלום😀 עולם');
    expect(submit).not.toHaveBeenCalled();
  });
  it('preserves existing whitespace and line breaks when appending speech', () => {
    expect(appendDictationText('שורה ראשונה\nשורה שנייה  ', '  תוספת  ')).toBe('שורה ראשונה\nשורה שנייה  תוספת');
    expect(appendDictationText('טקסט קיים', 'תוספת')).toBe('טקסט קיים תוספת');
    expect(appendDictationText('', 'תוספת')).toBe('תוספת');
  });
  it('first click only records, second click updates controlled state without submitting', () => {
    const submit = vi.fn(); const onChange = vi.fn();
    const ref = createRef<HTMLTextAreaElement>();
    function Form() {
      const [value, setValue] = useState('תוכן קיים');
      return <form onSubmit={submit}><Textarea ref={ref} value={value} aria-label="תוכן" onChange={event => { setValue(event.target.value); onChange(event.target.value); }} /></form>;
    }
    render(<Form />);
    fireEvent.click(screen.getByRole('button', { name: /הקלטה ותמלול לטקסט|סיום הקלטה ותמלול/ }));
    expect(ref.current?.value).toBe('תוכן קיים');
    expect(onChange).not.toHaveBeenCalled();
    // Text typed while capture is running must survive the final transcript.
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'תוכן קיים ועוד' } });
    fireEvent.click(screen.getByRole('button', { name: /הקלטה ותמלול לטקסט|סיום הקלטה ותמלול/ }));
    expect(ref.current?.value).toBe('תוכן קיים ועוד תוספת מהקלטה');
    expect(onChange).toHaveBeenLastCalledWith('תוכן קיים ועוד תוספת מהקלטה');
    expect(submit).not.toHaveBeenCalled();
  });
  it('updates uncontrolled fields through their existing input handler', () => {
    const input = vi.fn();
    render(<Textarea defaultValue="מקור" onInput={input} />);
    fireEvent.click(screen.getByRole('button', { name: /הקלטה ותמלול לטקסט|סיום הקלטה ותמלול/ })); fireEvent.click(screen.getByRole('button', { name: /הקלטה ותמלול לטקסט|סיום הקלטה ותמלול/ }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('מקור תוספת מהקלטה');
    expect(input).toHaveBeenCalledTimes(1);
  });
  it('does not overwrite existing content when its maximum length is reached', () => {
    render(<Textarea defaultValue="מלא" maxLength={3} />);
    fireEvent.click(screen.getByRole('button', { name: /הקלטה ותמלול לטקסט|סיום הקלטה ותמלול/ })); fireEvent.click(screen.getByRole('button', { name: /הקלטה ותמלול לטקסט|סיום הקלטה ותמלול/ }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('מלא');
  });
});