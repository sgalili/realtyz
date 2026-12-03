import { queryOptions } from '@tanstack/react-query';
import { searchLocalListings } from './propertySearch';
import { accountRetryDelay, retryAccountRead } from './readResilience';

/** Only the currently authorized account/workspace may share an inventory cache. */
export const localInventoryOptions = (accountId: string, workspaceId: string) => queryOptions({
  queryKey: ['properties-search', accountId, workspaceId, 'local-default'],
  queryFn: () => searchLocalListings({ workspace_owner_id: workspaceId, listing_type: 'all' }),
  staleTime: 30_000,
  retry: retryAccountRead,
  retryDelay: accountRetryDelay,
});