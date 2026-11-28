import { expect, it } from 'vitest';
import { manualOfficeError } from './manualOfficeError';
it('shows license conflicts without generic save errors', () => expect(manualOfficeError({ code: '23505', message: 'license_conflict' })).toBe('מספר רישיון התיווך כבר קיים'));
it('retains diagnostic column and constraint reasons', () => expect(manualOfficeError({ code: '23502', message: 'null value in column "workspace_owner_id" violates not-null constraint' })).toContain('(23502): null value in column "workspace_owner_id"'));
it('does not expose contacts or provider addresses in unexpected errors', () => {
  const message = manualOfficeError({ code: 'P0001', message: 'failed for person@example.com 972501234567 https://private.example/key' });
  expect(message).not.toContain('person@example.com');
  expect(message).not.toContain('972501234567');
  expect(message).not.toContain('https://private.example');
});