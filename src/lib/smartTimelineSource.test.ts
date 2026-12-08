import { describe, it, expect } from 'vitest';
import { timelineSourceUrl, nextTimelineSlide } from '@/lib/smartTimeline';
describe('timeline source & autoplay', () => {
  it('routes tasks to their exact record', () => { expect(timelineSourceUrl({ id:'task-abc', kind:'task' })).toBe('/tasks?section=tasks&focus=abc'); });
  it('routes signatures to signatures', () => { expect(timelineSourceUrl({ id:'doc-1', kind:'signature' })).toBe('/signatures'); });
  it('wraps autoplay after last slide', () => { expect(nextTimelineSlide(3,4)).toBe(0); expect(nextTimelineSlide(0,4)).toBe(1); });
});
