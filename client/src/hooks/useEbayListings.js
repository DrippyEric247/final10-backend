import { useQuery } from '@tanstack/react-query';
import ebayService from '../services/ebayService';

export function useEbayListings({
  enabled = false,
  query = '',
  categoryId = '',
  listingMode = 'mixed',
  limit = 24,
  buyerProtectionMode = '',
}) {
  return useQuery({
    queryKey: ['ebayListings', query, categoryId, listingMode, limit, buyerProtectionMode],
    enabled,
    queryFn: () =>
      ebayService.searchItems({
        q: query || undefined,
        categoryId: categoryId || undefined,
        listingMode,
        limit,
        ...(buyerProtectionMode ? { buyerProtectionMode } : {}),
      }),
    retry: 1,
  });
}

