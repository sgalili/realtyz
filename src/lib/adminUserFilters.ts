export type AdminUserFilters = { role: string; status: string; gender: string; origin: string; joined: string; listings: string; phone: string; login: string };
export const emptyAdminUserFilters: AdminUserFilters = { role: 'all', status: 'all', gender: 'all', origin: 'all', joined: 'all', listings: 'all', phone: 'all', login: 'all' };
export const hasNewAdminItems = (count: number | undefined) => typeof count === 'number' && count > 0;
export function matchesAdminUser(profile: { full_name?: string | null; email?: string | null; phone?: string | null; city?: string | null; gender?: string | null; is_suspended?: boolean | null; office_name?: string | null }, roles: string[], search: string, filters: AdminUserFilters) {
  // Hebrew spelling variants (וויטמן / ויטמן, דיויד / דייוויד) and phone formats (052-297, 972522...) all match.
  const normalize = (value: string) => value.toLowerCase().replace(/["״'׳\-]/g, '').replace(/וו/g, 'ו').replace(/יי/g, 'י').replace(/\s+/g, ' ').trim();
  const digits = (value: string) => value.replace(/\D/g, '').replace(/^972/, '0');
  const text = normalize([profile.full_name, profile.email, profile.city, profile.office_name].filter(Boolean).join(' '));
  const q = normalize(search);
  const qDigits = digits(search);
  const phoneHit = qDigits.length >= 3 && /^[\d\s+\-()]+$/.test(search.trim()) && digits(profile.phone ?? '').includes(qDigits);
  return (!q || q.split(' ').every(w => text.includes(w)) || normalize(profile.phone ?? '').includes(q) || phoneHit) &&
    (filters.role === 'all' || roles.includes(filters.role)) &&
    (filters.status === 'all' || (filters.status === 'suspended' ? !!profile.is_suspended : !profile.is_suspended)) &&
    (filters.gender === 'all' || profile.gender === filters.gender);
}