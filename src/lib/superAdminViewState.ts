import { resolveAdminSection, type AdminSection } from './superAdminSections';
import type { PendingBrokerFilter } from './pendingBrokerFilters';

const STORAGE_KEY = 'toraff-super-admin-view';
export type AdminHistoryTab = 'pending' | 'imports' | 'sends' | 'existing';
export type AdminRecipientGroup = 'broker' | 'developer' | 'marketing';
export type SuperAdminViewState = {
  section?: AdminSection;
  history?: AdminHistoryTab;
  openSendKey?: string | null;
  importStatus?: { jobId: string; expanded: boolean };
  pendingGroup?: AdminRecipientGroup;
  sendGroup?: AdminRecipientGroup;
  importKind?: 'broker' | 'developer';
  pendingFilter?: PendingBrokerFilter;
  scannerExpanded?: boolean;
};

export function readSuperAdminViewState(): SuperAdminViewState {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}') as SuperAdminViewState;
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function saveSuperAdminViewState(patch: SuperAdminViewState) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readSuperAdminViewState(), ...patch }));
  } catch {
    // State restoration is optional when storage is unavailable.
  }
}

export function adminSectionFromParams(value: string | null): AdminSection {
  return resolveAdminSection(value ?? readSuperAdminViewState().section ?? null);
}

export function adminHistoryFromParams(value: string | null): AdminHistoryTab {
  if (value === 'pending' || value === 'imports' || value === 'sends' || value === 'existing') return value;
  const saved = readSuperAdminViewState().history;
  return saved === 'imports' || saved === 'sends' || saved === 'existing' ? saved : 'pending';
}
