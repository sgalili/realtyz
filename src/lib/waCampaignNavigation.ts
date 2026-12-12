export function waCampaignStep(current: number, direction: number) {
  return Math.max(0, Math.min(3, current + direction));
}
export function waCampaignRequiredReady(source: string, recipientCount: number, story: boolean, body: string, hasMedia: boolean) {
  return !!source && (story || recipientCount > 0) && (!!body.trim() || hasMedia);
}
export function waCampaignSwipe(startX: number, startY: number, endX: number, endY: number) {
  const horizontal = endX - startX;
  return Math.abs(horizontal) >= 60 && Math.abs(horizontal) > Math.abs(endY - startY) * 1.5 ? (horizontal > 0 ? 1 : -1) : 0;
}

/** Backward editing remains available; forward jumps require each preceding minimum. */
export function waCampaignCanOpenStep(current: number, target: number, done: readonly boolean[]) {
  return target >= 0 && target <= 3 && (target <= current || (done.length >= target && done.slice(0, target).every(Boolean)));
}
