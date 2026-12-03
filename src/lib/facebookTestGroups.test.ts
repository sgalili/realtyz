import { describe, expect, it } from 'vitest';
import { isFacebookTestGroupVisible, type FacebookTestGroupRow } from './facebookTestGroups';

const row = (patch: Partial<FacebookTestGroupRow>): FacebookTestGroupRow => ({
  id: 'row-1', group_name: 'קבוצה', group_url: null, page_id: null,
  join_status: null, pool_status: null, is_selected: true, is_blocked: false, ...patch,
});

describe('Facebook test-group visibility', () => {
  it('includes a newly imported selected-Page group with empty join metadata', () => {
    expect(isFacebookTestGroupVisible(row({ page_id: 'page-a', join_status: null, pool_status: null }), 'page-a')).toBe(true);
  });
  it('includes confirmed personal groups alongside the selected Page', () => {
    expect(isFacebookTestGroupVisible(row({ join_status: 'joined', pool_status: 'active' }), 'page-a')).toBe(true);
  });
  it('excludes groups belonging to another Page or shown before the Page loads', () => {
    expect(isFacebookTestGroupVisible(row({ page_id: 'page-b', join_status: 'joined' }), 'page-a')).toBe(false);
    expect(isFacebookTestGroupVisible(row({ page_id: 'page-a', join_status: 'joined' }), null)).toBe(false);
  });
  it('allows an explicitly pasted manual-test link without treating other pending groups as ready', () => {
    expect(isFacebookTestGroupVisible(row({ source: 'manual_test', join_status: 'not_joined' }), 'page-a')).toBe(true);
    expect(isFacebookTestGroupVisible(row({ source: 'manual', join_status: 'not_joined' }), 'page-a')).toBe(false);
  });
  it('keeps pending, reserve, unselected and blocked groups out of test mode', () => {
    expect(isFacebookTestGroupVisible(row({ join_status: 'pending' }), 'page-a')).toBe(false);
    expect(isFacebookTestGroupVisible(row({ pool_status: 'waiting' }), 'page-a')).toBe(false);
    expect(isFacebookTestGroupVisible(row({ is_selected: false }), 'page-a')).toBe(false);
    expect(isFacebookTestGroupVisible(row({ is_blocked: true }), 'page-a')).toBe(false);
  });
});
