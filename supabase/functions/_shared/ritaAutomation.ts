/** The single workspace Rita switch is authoritative; legacy sentiment flags cannot override it. */
export function ritaWorkspaceAutopilotOn(value: unknown): boolean {
  return value === true;
}

export function shouldAutoReplyToSentiment(input: {
  globalAutopilot: unknown;
  sentiment: string;
  autoReplyPositive?: unknown;
  autoReplyNegative?: unknown;
}): boolean {
  if (!ritaWorkspaceAutopilotOn(input.globalAutopilot)) return false;
  return input.sentiment === 'positive' || input.sentiment === 'negative';
}
