import { describe, expect, it } from 'vitest';
import { ritaWorkspaceAutopilotOn, shouldAutoReplyToSentiment } from '../../supabase/functions/_shared/ritaAutomation';

describe('unified Rita autopilot', () => {
  it('keeps Rita off even when a legacy sentiment flag remains enabled', () => {
    expect(shouldAutoReplyToSentiment({ globalAutopilot: false, sentiment: 'positive', autoReplyPositive: true })).toBe(false);
    expect(ritaWorkspaceAutopilotOn(undefined)).toBe(false);
  });

  it.each(['positive', 'negative'])('handles %s replies when the single Rita switch is on', sentiment => {
    expect(shouldAutoReplyToSentiment({ globalAutopilot: true, sentiment, autoReplyPositive: false, autoReplyNegative: false })).toBe(true);
  });
});
