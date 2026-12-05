import { describe, expect, it } from 'vitest';
import { mergeRitaTranscript } from './RitaChatsManager';

const message = (id: string, created_at: string) => ({ id, role: 'assistant' as const, content: id, created_at });

describe('Rita transcript background refresh', () => {
  it('adds only new entries, deduplicates retries and keeps chronological order', () => {
    const older = message('older', '2026-12-05T20:00:00Z');
    const existing = message('existing', '2026-12-05T20:01:00Z');
    const newer = message('newer', '2026-12-05T20:02:00Z');
    expect(mergeRitaTranscript([existing, older], [existing, newer])).toEqual([older, existing, newer]);
  });
});
