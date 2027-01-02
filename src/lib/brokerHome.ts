/**
 * Where a broker lands right after signing in. "/properties" no longer has a page of its own for brokers: it resolves to the
 * properties tab of sellers (all sale), landlords (all rent) or all clients (both or none), by the workspace's listings.
 */
export const BROKER_HOME = '/properties';

export function brokerPropertiesPath(counts?: { sellers?: number; landlords?: number } | null): string {
  const sale = counts?.sellers ?? 0;
  const rent = counts?.landlords ?? 0;
  if (sale > 0 && rent === 0) return '/clients/all?view=properties&deal=sale';
  if (rent > 0 && sale === 0) return '/clients/all?view=properties&deal=rent';
  return '/clients/all?view=properties';
}
