export type MonitoringTreatment = 'alert' | 'self' | 'copilot' | 'copilot_rita' | 'autopilot';
export const MONITORING_TREATMENTS: Record<MonitoringTreatment, string> = {
  alert: 'התראה בלבד', copilot: 'חצי אוטומט בשמי', copilot_rita: 'חצי אוטומט בשם ריטה', self: 'אוטומטי בשמי', autopilot: 'אוטומטי בשם ריטה',
};
export function monitoringKeywords(values: string[], input: string): string[] {
  return [...new Set([...values, ...input.split(/[,\n]/)].map(value => value.trim()).filter(Boolean))].slice(0, 20);
}
export function hasActiveMonitoring(paused: boolean, whatsapp: Array<{ enabled: boolean; event_activation_at: string | null }>, facebook: Array<{ enabled: boolean }>): boolean {
  return !paused && (whatsapp.some(rule => rule.enabled && !!rule.event_activation_at) || facebook.some(rule => rule.enabled));
}
export function hasSavedMonitoring(whatsapp: Array<{ enabled: boolean; event_activation_at: string | null }>, facebook: Array<{ enabled: boolean }>): boolean {
  return hasActiveMonitoring(false, whatsapp, facebook);
}
/** Start and stop are automatic: a user pause is lifted quietly once any saved search is on. */
export function shouldAutoResumeMonitoring(paused: boolean, saved: boolean): boolean {
  return paused && saved;
}
export function readMonitoringTreatment(key: string): MonitoringTreatment {
  try { const value = localStorage.getItem(key); return value && value in MONITORING_TREATMENTS ? value as MonitoringTreatment : 'alert'; } catch { return 'alert'; }
}
export function saveMonitoringTreatment(key: string, mode: MonitoringTreatment) {
  try { localStorage.setItem(key, mode); } catch { /* The server-owned rule and consent remain authoritative. */ }
}