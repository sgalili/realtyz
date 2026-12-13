import { describe, expect, it } from 'vitest';
import { isClientManagementPath, showFullClientCard } from './clientCardVisibility';

describe('full client cards for authenticated workspace users', () => {
  it('allows the full client list and all four categories regardless of account type', () => {
    for (const path of ['/clients/all', '/clients/sellers', '/clients/buyers', '/clients/landlords', '/clients/renters', '/lead-crm/client']) {
      expect(isClientManagementPath(path)).toBe(true);
    }
  });
  it('does not unlock unrelated restricted screens', () => {
    for (const path of ['/super-admin', '/properties', '/clients/private-data', '/lead-crm/client/extra']) {
      expect(isClientManagementPath(path)).toBe(false);
    }
  });
  it('shows the full card for a regular signed-in workspace user without an admin role', () => {
    expect(showFullClientCard('regular-user', 'workspace', { id: 'client', workspace_owner_id: 'workspace' }, 'client')).toBe(true);
  });
  it('requires a signed-in user', () => {
    expect(showFullClientCard(null, 'workspace', { id: 'client', workspace_owner_id: 'workspace' }, 'client')).toBe(false);
  });
  it('rejects a row from another workspace during a handoff', () => {
    expect(showFullClientCard('regular-user', 'new-workspace', { id: 'client', workspace_owner_id: 'old-workspace' }, 'client')).toBe(false);
  });
  it('rejects stale selected-client data', () => {
    expect(showFullClientCard('regular-user', 'workspace', { id: 'previous-client', workspace_owner_id: 'workspace' }, 'client')).toBe(false);
  });
});