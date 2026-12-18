import { useQuery } from '@tanstack/react-query';
import ebayService from '../services/ebayService';

export function useEbayListings({
  enabled = false,
  query = '',
  categoryId = '',
  listingMode = 'mixed',
  limit = 24,
  buyerProtectionMode = '',
  minPrice = '',
  maxPrice = '',
  conditionIds = '',
  aspectFilter = '',
}) {
  return useQuery({
    queryKey: ['ebayListings', query, categoryId, listingMode, limit, buyerProtectionMode, minPrice, maxPrice, conditionIds, aspectFilter],
    enabled,
    queryFn: () =>
      ebayService.searchItems({
        q: query || undefined,
        categoryId: categoryId || undefined,
        listingMode,
        limit,
        ...(minPrice ? { minPrice } : {}),
        ...(maxPrice ? { maxPrice } : {}),
        ...(conditionIds ? { conditionIds } : {}),
        ...(aspectFilter ? { aspectFilter } : {}),
        ...(buyerProtectionMode ? { buyerProtectionMode } : {}),
      }),
    retry: 1,
  });
}

