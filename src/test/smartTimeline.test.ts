
import { timelineStatusInLabel as statusShown } from '@/lib/smartTimeline';
import { describe as d2, it as i2, expect as e2 } from 'vitest';
d2('status shown once', () => {
  i2('feminine label hides the status badge', () => e2(statusShown('משימה פתוחה', 'open') && statusShown('משימה ממתינה', 'pending')).toBe(true));
  i2('different status still shows', () => e2(statusShown('משימה', 'pending')).toBe(false));
});
