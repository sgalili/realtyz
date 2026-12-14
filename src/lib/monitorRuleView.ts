import { readMonitoringTreatment, MONITORING_TREATMENTS, type MonitoringTreatment } from './monitoringPresentation';

type Settings = { groupIds: string[]; days: 0 | 1 | 3 | 7; treatment: MonitoringTreatment };
/** A monitor's own settings; older monitors fall back to the handling saved on this device. */
export function ruleSettings(rule: { group_ids?: string[]; extra_group_ids?: string[]; group_scope?: string; scan_days?: number | null; treatment?: string | null }, legacyKey: string): Settings {
  const days = rule.scan_days === 0 || rule.scan_days === 3 || rule.scan_days === 7 ? rule.scan_days : 1;
  let stored: string | null = null;
  try { stored = localStorage.getItem(legacyKey); } catch { /* storage is optional */ }
  const treatment = (stored && stored in MONITORING_TREATMENTS ? stored : rule.treatment && rule.treatment in MONITORING_TREATMENTS ? rule.treatment : readMonitoringTreatment(legacyKey)) as MonitoringTreatment;
  const groupIds = rule.group_ids ?? (rule.group_scope === 'replace' ? rule.extra_group_ids ?? [] : []);
  return { groupIds, days, treatment };
}
