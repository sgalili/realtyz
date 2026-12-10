export const PERSONAL_WA_MESSAGE_CREDITS = 0;

export function personalWaSummaryVisible(step: number) {
  return step === 3;
}

export function confirmedPersonalWaChoice<T>(current: T, requested: T, confirmed: boolean): T {
  return confirmed ? requested : current;
}

export function personalWaEstimatedCredits(messages: number) {
  return Math.max(0, messages) * PERSONAL_WA_MESSAGE_CREDITS;
}
