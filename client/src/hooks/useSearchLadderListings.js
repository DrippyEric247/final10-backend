import { useQuery } from '@tanstack/react-query';
import ebayService from '../services/ebayService';
import { listingModeForSearchMode } from '../lib/dealSearchMode';
import { listingModeForLadderStage, runSearchLadder } from '../lib/searchLadder';
import { beginHuntSearchAccounting, recordHuntLadderRequest } from '../lib/searchLadderAccounting';

export function useSearchLadderListings({
  enabled = false,
  query = '',
  categoryId = '',
  mode = 'best_move',
  huntId = '',
  limit = 24,
  buyerProtectionMode = '',
  minPrice = '',
  maxPrice = '',
  conditionIds = '',
  aspectFilter = '',
  huntBrand = '',
  huntModel = '',
  requireAuthenticity = false,
  initialData,
  staleTime = 0,
}) {
  const constraints = {
    minPrice,
    maxPrice,
    conditionIds,
    aspectFilter,
    normalizedBrand: huntBrand,
    normalizedModel: huntModel,
    requireAuthenticity: Boolean(requireAuthenticity),
  };

  return useQuery({
    queryKey: [
      'ebayListings',
      'searchLadderV1',
      query,
      categoryId,
      mode,
      huntId,
      limit,
      buyerProtectionMode,
      minPrice,
      maxPrice,
      conditionIds,
      aspectFilter,
      huntBrand,
      huntModel,
      requireAuthenticity ? '1' : '0',
    ],
    enabled,
    queryFn: async ({ signal }) => {
      beginHuntSearchAccounting(huntId);
      const fetchListings = async ({ listingMode, ladderStage }) => {
        recordHuntLadderRequest(huntId);
        return ebayService.searchItems(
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
            ...(huntId ? { huntId } : {}),
            ...(ladderStage ? { ladderStage } : {}),
          },
          { signal }
        );
      };

      const ladder = await runSearchLadder({
        requestedMode: mode,
        fetchListings,
        query,
        constraints,
        huntId,
      });

      const payload = ladder.payload || {};
      return {
        ...payload,
        success: ladder.stageReached !== 'market_awareness' || !ladder.searchFailed,
        mock: Boolean(ladder.mock),
        items: ladder.items,
        normalizedItems: ladder.items,
        listingMode: ladder.listingMode || listingModeForSearchMode(mode),
        pagination: payload.pagination || { hasNextPage: false },
        ladder,
      };
    },
    retry: 1,
    staleTime,
    ...(initialData ? { initialData, initialDataUpdatedAt: staleTime > 0 ? Date.now() : 0 } : {}),
  });
}

export function listingModeForReachedStage(mode, ladder) {
  if (ladder?.listingMode) return ladder.listingMode;
  if (ladder?.stageReached) return listingModeForLadderStage(ladder.stageReached);
  return listingModeForSearchMode(mode);
}
