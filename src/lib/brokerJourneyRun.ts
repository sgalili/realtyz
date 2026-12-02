/** Older journey events stay in history but cannot advance a restarted invitation. */
export function scopeBrokerRun<T extends { gte: (column: string, value: string) => T }>(query: T, started: string | null | undefined): T {
  return started ? query.gte('created_at', started) : query;
}

export function isCurrentBrokerRun(started: string | null | undefined, created: string | null | undefined) {
  return !started || (typeof created === 'string' && Date.parse(created) >= Date.parse(started));
}