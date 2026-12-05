import { expect, it } from 'vitest';
import { buildFacebookGroupInventory } from './facebookGroupInventory';
it('includes both connected Pages and personal membership, but excludes foreign Pages', () => {
  const result = buildFacebookGroupInventory([{ group_id: 'fb:111', page_id: '10' }, { group_id: 'fb:222', page_id: '20' }, { group_id: 'fb:333', page_id: null }, { group_id: 'fb:444', page_id: 'foreign' }], [{ id: '10', name: 'Page A' }, { id: '20', name: 'Page B' }]);
  expect(result.groups.map(g => g.group_id).sort()).toEqual(['fb:111', 'fb:222', 'fb:333']);
  expect(result.filteredCount).toBe(1);
});
it('keeps all identity labels without duplicating a physical group or send target', () => {
  const result = buildFacebookGroupInventory([{ group_id: 'fb:111', page_id: '10' }, { group_id: 'fb:111', page_id: '20' }, { group_id: 'manual:111', group_url: 'https://www.facebook.com/groups/111' }], [{ id: '10', name: 'Page A' }, { id: '20', name: 'Page B' }]);
  expect(result.groups).toHaveLength(1);
  expect(result.groups[0]?.identityLabel).toBe('Page A · Page B · פרופיל אישי');
});
it('counts blocked, reserve and unselected groups as filtered, never zero memberships', () => {
  const result = buildFacebookGroupInventory([{ group_id: '111', is_blocked: true }, { group_id: '222', pool_status: 'reserve' }, { group_id: '333', is_selected: false }], []);
  expect(result.groups).toHaveLength(0);
  expect(result.filteredCount).toBe(3);
});