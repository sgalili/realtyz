export const REAL_LEAD_PHONE_FILTER = 'phone_number.is.null,phone_number.not.like.new-%';
export const REAL_LEAD_IDENTITY_FILTER = 'full_name.is.null,full_name.neq.לקוח חדש,and(email.not.is.null,email.neq.),and(city.not.is.null,city.neq.)';

/** The same persisted predicate is used by category lists and their exact counts. */
export function applyRealLeadFilters<T>(query: T): T {
  const builder = query as any;
  return builder
    .eq('is_demo', false)
    .or(REAL_LEAD_PHONE_FILTER)
    .or(REAL_LEAD_IDENTITY_FILTER) as T;
}

export function isBlankPlaceholderLead(lead: {
  full_name?: string | null;
  phone_number?: string | null;
  email?: string | null;
  city?: string | null;
}): boolean {
  return String(lead?.phone_number ?? '').startsWith('new-') ||
    (String(lead?.full_name ?? '').trim() === 'לקוח חדש' &&
      !String(lead?.email ?? '').trim() &&
      !String(lead?.city ?? '').trim());
}
