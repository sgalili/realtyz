import { describe, expect, it } from 'vitest';
import { matchesAdminUser } from './adminUserFilters';

const filters = { role: 'all', status: 'all', gender: 'all' } as any;
const yehuda = { full_name: 'יהודה וויטמן', phone: '0522973500' };

describe('admin user search', () => {
  it('matches Hebrew spelling variants', () => {
    expect(matchesAdminUser(yehuda, [], 'יהודה ויטמן', filters)).toBe(true);
    expect(matchesAdminUser(yehuda, [], 'וויטמן', filters)).toBe(true);
    expect(matchesAdminUser(yehuda, [], 'ויטמן יהודה', filters)).toBe(true);
  });
  it('matches phone in any format', () => {
    expect(matchesAdminUser(yehuda, [], '052-2973500', filters)).toBe(true);
    expect(matchesAdminUser(yehuda, [], '+972 52 297 3500', filters)).toBe(true);
    expect(matchesAdminUser(yehuda, [], '0531111111', filters)).toBe(false);
  });
  it('empty search matches all', () => expect(matchesAdminUser(yehuda, [], '', filters)).toBe(true));
});
