import { describe, expect, it } from 'vitest';
import { allRequestedRecordsReturned, recordScopeOwners, selectedWaRecipient } from '../../supabase/functions/_shared/recipientScopePolicy';

const normalize = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return /^05\d{8}$/.test(digits) ? `972${digits.slice(1)}` : /^9725\d{8}$/.test(digits) ? digits : null;
};
const lead = { phone_number: '0501234567', workspace_owner_id: 'workspace' };

describe('selected WhatsApp recipient scope', () => {
  it('rejects an unrelated explicit destination even with a selected lead', () => {
    expect(selectedWaRecipient(lead, '0507654321', 'workspace', normalize)).toEqual({ error: 'lead_phone_mismatch' });
  });
  it('derives the phone and workspace from the selected lead', () => {
    expect(selectedWaRecipient(lead, undefined, undefined, normalize)).toEqual({ phone: '972501234567', workspace: 'workspace' });
  });
  it('accepts equivalent phone formats', () => {
    expect(selectedWaRecipient(lead, '+972501234567', 'workspace', normalize)).toEqual({ phone: '972501234567', workspace: 'workspace' });
  });
  it('rejects a different routing workspace', () => {
    expect(selectedWaRecipient(lead, undefined, 'foreign', normalize)).toEqual({ error: 'lead_workspace_mismatch' });
  });
  it('rejects nonexistent selected leads', () => {
    expect(selectedWaRecipient(null, '0501234567', undefined, normalize)).toEqual({ error: 'lead_not_found' });
  });
  it('rejects leads without a workspace or valid phone', () => {
    expect(selectedWaRecipient({ ...lead, workspace_owner_id: null }, undefined, undefined, normalize)).toEqual({ error: 'lead_not_found' });
    expect(selectedWaRecipient({ ...lead, phone_number: '123' }, undefined, undefined, normalize)).toEqual({ error: 'invalid_lead_phone' });
  });
});

describe('request record completeness', () => {
  it('uses only the tenant workspace, never an assigned member, when the column exists', () => {
    expect(recordScopeOwners({ workspace_owner_id: 'foreign', assigned_to: 'caller' }, ['workspace_owner_id', 'assigned_to'])).toEqual(['foreign']);
    expect(recordScopeOwners({ workspace_owner_id: null, assigned_to: 'caller' }, ['workspace_owner_id', 'assigned_to'])).toEqual([]);
  });
  it('keeps explicit ownership for non-tenant records', () => {
    expect(recordScopeOwners({ owner_id: 'caller' }, ['owner_id'])).toEqual(['caller']);
  });
  it('rejects a requested record missing from the authorization lookup', () => {
    expect(allRequestedRecordsReturned(['known', 'missing'], [{ id: 'known' }])).toBe(false);
  });
  it('accepts duplicate references only when the record exists', () => {
    expect(allRequestedRecordsReturned(['known', 'known'], [{ id: 'known' }])).toBe(true);
    expect(allRequestedRecordsReturned(['missing'], [])).toBe(false);
  });
});