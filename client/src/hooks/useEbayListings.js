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
  huntBrand = '',
  huntModel = '',
  initialData,
  staleTime = 0,
}) {
  return useQuery({
    queryKey: ['ebayListings', query, categoryId, listingMode, limit, buyerProtectionMode, minPrice, maxPrice, conditionIds, aspectFilter, huntBrand, huntModel],
    enabled,
    queryFn: ({ signal }) =>
      ebayService.searchItems(
        {
          q: query || undefined,
          categoryId: categoryId || undefined,
          listingMode,
          limit,
          ...(minPrice ? { minPrice } : {}),
          ...(maxPrice ? { maxPrice } : {}),
          ...(conditionIds ? { conditionIds } : {}),
          ...(aspectFilter ? { aspectFilter } : {}),
          ...(huntBrand ? { huntBrand } : {}),
          ...(huntModel ? { huntModel } : {}),
          ...(buyerProtectionMode ? { buyerProtectionMode } : {}),
        },
        { signal }
      ),
    retry: 1,
    staleTime,
    ...(initialData ? { initialData, initialDataUpdatedAt: staleTime > 0 ? Date.now() : 0 } : {}),
  });
}

