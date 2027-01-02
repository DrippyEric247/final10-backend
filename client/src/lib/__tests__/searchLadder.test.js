import fs from 'fs';
import path from 'path';
import {
  DEAL_PACK_CAPACITY,
  customerFacingLadderReason,
  dedupeListings,
  explainLadderOutcome,
  filterListingsForStage,
  isVerifiedBestMoveCandidate,
  listingViolatesHardConstraints,
  runSearchLadder,
} from '../searchLadder';
import {
  beginHuntSearchAccounting,
  readHuntSearchAccounting,
  recordHuntLadderRequest,
  resetHuntSearchAccountingForTests,
} from '../searchLadderAccounting';

function listing(id, extra = {}) {
  return {
    itemId: id,
    title: extra.title || `Nike Dunk Low ${id}`,
    price: extra.price ?? 80,
    buyNowPrice: extra.buyNowPrice ?? extra.price ?? 80,
    currentBidPrice: extra.currentBidPrice,
    shippingCost: extra.shippingCost ?? 0,
    isBuyNow: extra.isBuyNow ?? true,
    isAuction: extra.isAuction ?? false,
    condition: extra.condition || 'New',
    conditionId: extra.conditionId || '1000',
    imageUrl: 'https://i.ebayimg.com/images/g/x/s-l1600.jpg',
    itemWebUrl: `https://www.ebay.com/itm/${id}`,
    ...extra,
  };
}

function verifiedListing(id, extra = {}) {
  return listing(id, {
    title: extra.title || `Nike Dunk Low Retro ${id}`,
    trustScore: 88,
    trustLevel: 'high',
    safeToRecommend: true,
    sellerFeedbackCount: 240,
    sellerFeedbackPercent: 99.2,
    shippingCost: 0,
    condition: 'New',
    authenticityGuaranteeStatus: 'eligible',
    authenticationStatus: 'CONFIRMED_ELIGIBLE',
    ...extra,
  });
}

function ids(result) {
  return result.items.map((row) => row.itemId);
}

describe('Savvy Intelligent Search Ladder V1', () => {
  beforeEach(() => {
    resetHuntSearchAccountingForTests();
  });

  test('uses the existing deal pack capacity', () => {
    const packSrc = fs.readFileSync(
      path.join(__dirname, '../../components/scoutCards/ScoutDealDiscoveryResults.jsx'),
      'utf8'
    );
    expect(packSrc).toMatch(/export const PACK_SIZE = 6/);
    expect(DEAL_PACK_CAPACITY).toBe(6);
  });

  test('stays on Best Move when verified results fill the pack', async () => {
    const fetchListings = jest.fn(async () => ({
      mock: false,
      normalizedItems: [1, 2, 3, 4, 5, 6].map((n) => verifiedListing(`v${n}`)),
    }));
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
      huntId: 'hunt-1',
    });
    expect(result.stageReached).toBe('best_move');
    expect(result.items).toHaveLength(6);
    expect(result.items.every((row) => row.packFill?.verifiedBestMove)).toBe(true);
    expect(fetchListings).toHaveBeenCalledTimes(1);
    expect(result.accounting.searchCount).toBe(1);
  });

  test('falls back to Buy It Now when Best Move has no suitable verified results', async () => {
    const fetchListings = jest.fn(async ({ listingMode }) => {
      if (listingMode === 'mixed') {
        return { mock: false, normalizedItems: [listing('rep', { title: 'Nike Dunk replica unauthorized' })] };
      }
      if (listingMode === 'buy_now') {
        return { mock: false, normalizedItems: [listing('bin-1')] };
      }
      return { mock: false, normalizedItems: [] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
      huntId: 'hunt-2',
    });
    expect(result.stageReached).toBe('buy_now');
    expect(ids(result)).toEqual(['bin-1']);
    expect(result.items[0].packFill.verifiedBestMove).toBe(false);
    expect(result.items[0].packFill.badge).toMatch(/Buy It Now/);
    expect(result.explanation.why).toMatch(/Buy It Now/);
    expect(result.explanation.why).not.toMatch(/best_move:|no_verified_best_moves|no_suitable_verified_results/);
    expect(result.explanation.packSummary).toMatch(/Partial deal pack/);
  });

  test('falls back to Auctions after Buy It Now is empty', async () => {
    const fetchListings = jest.fn(async ({ listingMode }) => {
      if (listingMode === 'auction') {
        return {
          mock: false,
          normalizedItems: [listing('auc-1', { isAuction: true, isBuyNow: false, currentBidPrice: 55, buyNowPrice: null, price: 55 })],
        };
      }
      return { mock: false, normalizedItems: [] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.stagesTried).toEqual(['best_move', 'buy_now', 'auction', 'all']);
    expect(result.stageReached).toBe('auction');
  });

  test('falls back to All Listings then Market Awareness', async () => {
    const fetchListings = jest.fn(async ({ listingMode, ladderStage }) => {
      if (ladderStage === 'all') {
        return { mock: false, normalizedItems: [listing('all-1', { title: 'Nike Dunk Low Retro' })] };
      }
      if (listingMode === 'mixed' && ladderStage === 'best_move') {
        const error = new Error('best move mixed failed');
        error.code = 'MARKETPLACE_TEMPORARILY_LIMITED';
        throw error;
      }
      return { mock: false, normalizedItems: [] };
    });
    const allResult = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(allResult.stageReached).toBe('all');

    const emptyFetch = jest.fn(async () => ({ mock: false, normalizedItems: [] }));
    const none = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings: emptyFetch,
      query: 'nike dunk',
    });
    expect(none.stageReached).toBe('market_awareness');
    expect(none.explanation.honesty).toMatch(/non-live guidance/);
    expect(none.items).toHaveLength(0);
  });

  test('advances after a supported Best Move search failure', async () => {
    const fetchListings = jest.fn(async ({ listingMode }) => {
      if (listingMode === 'mixed') {
        const error = new Error('marketplace down');
        error.code = 'MARKETPLACE_TEMPORARILY_LIMITED';
        throw error;
      }
      return { mock: false, normalizedItems: [listing('bin-2')] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.stageReached).toBe('buy_now');
    expect(result.reasons.some((reason) => /best_move/.test(reason))).toBe(true);
  });

  test('deduplicates listings across reused evidence', () => {
    const items = dedupeListings([listing('dup'), listing('dup'), listing('other')]);
    expect(items.map((row) => row.itemId)).toEqual(['dup', 'other']);
  });

  test('never silently relaxes budget, size, condition, replica, or accessory constraints', () => {
    const constraints = {
      maxPrice: '100',
      conditionIds: '1000',
      aspectFilter: 'US Shoe Size:10',
    };
    expect(
      listingViolatesHardConstraints(
        listing('over', { price: 90, shippingCost: 20, title: 'Nike Dunk Low Size 10' }),
        constraints,
        'nike dunk'
      )
    ).toBe('over_budget');
    expect(
      listingViolatesHardConstraints(
        listing('size', { title: 'Nike Dunk Low Size 9' }),
        constraints,
        'nike dunk'
      )
    ).toBe('variant');
    expect(
      listingViolatesHardConstraints(
        listing('used', { title: 'Nike Dunk Low Size 10', condition: 'Used', conditionId: '3000' }),
        constraints,
        'nike dunk'
      )
    ).toBe('condition');
    expect(
      listingViolatesHardConstraints(
        listing('rep', { title: 'Nike Dunk Low replica Size 10' }),
        constraints,
        'nike dunk'
      )
    ).toBe('replica');
    expect(
      listingViolatesHardConstraints(
        listing('lace', { title: 'Replacement laces for Nike Dunk Size 10' }),
        constraints,
        'nike dunk'
      )
    ).toBe('accessory');

    const kept = filterListingsForStage(
      [
        listing('ok', { title: 'Nike Dunk Low Size 10', price: 80, shippingCost: 10 }),
        listing('over', { title: 'Nike Dunk Low Size 10', price: 90, shippingCost: 20 }),
      ],
      { stage: 'best_move', query: 'nike dunk', constraints }
    );
    expect(kept.map((row) => row.itemId)).toEqual(['ok']);
  });

  test('does not invent live coverage for mock payloads', async () => {
    const fetchListings = jest.fn(async () => ({
      mock: true,
      normalizedItems: [listing('mock-1')],
    }));
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.stageReached).toBe('market_awareness');
    expect(result.explanation.live).toBe(false);
    expect(explainLadderOutcome({ mock: true, verifiedCount: 1, stageReached: 'best_move' }).coverage).toMatch(/not live/);
  });

  test('keeps a manual mode instead of running the ladder', async () => {
    const fetchListings = jest.fn(async ({ listingMode }) => ({
      mock: false,
      listingMode,
      normalizedItems: [listing('bin1')],
    }));
    const result = await runSearchLadder({
      requestedMode: 'buy_now',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.requestedMode).toBe('buy_now');
    expect(result.stageReached).toBe('buy_now');
    expect(fetchListings).toHaveBeenCalledTimes(1);
    expect(fetchListings.mock.calls[0][0].listingMode).toBe('buy_now');
  });

  test('returns an empty market awareness pack when every stage is empty', async () => {
    const fetchListings = jest.fn(async () => ({ mock: false, normalizedItems: [] }));
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.stageReached).toBe('market_awareness');
    expect(result.items).toHaveLength(0);
  });

  test('keeps a one-card pack honest when later stages add nothing', async () => {
    const fetchListings = jest.fn(async ({ listingMode, ladderStage }) => {
      if (ladderStage === 'best_move') {
        return { mock: false, normalizedItems: [verifiedListing('only-1')] };
      }
      return { mock: false, normalizedItems: [] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].packFill.verifiedBestMove).toBe(true);
    expect(result.stageReached).toBe('best_move');
    expect(result.explanation.packSummary).toMatch(/Partial deal pack: 1/);
  });

  test('fills an underfilled Best Move pack from later eligible stages', async () => {
    const fetchListings = jest.fn(async ({ listingMode, ladderStage }) => {
      if (ladderStage === 'best_move') {
        return { mock: false, normalizedItems: [verifiedListing('bm-1'), verifiedListing('bm-2')] };
      }
      if (listingMode === 'buy_now') {
        return { mock: false, normalizedItems: [listing('bin-a'), listing('bin-b')] };
      }
      if (listingMode === 'auction') {
        return {
          mock: false,
          normalizedItems: [
            listing('auc-a', { isAuction: true, isBuyNow: false, currentBidPrice: 40, buyNowPrice: null, price: 40, secondsRemaining: 600 }),
            listing('auc-b', { isAuction: true, isBuyNow: false, currentBidPrice: 42, buyNowPrice: null, price: 42, secondsRemaining: 800 }),
          ],
        };
      }
      return { mock: false, normalizedItems: [] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.items).toHaveLength(6);
    expect(ids(result).slice(0, 2)).toEqual(['bm-1', 'bm-2']);
    expect(result.items[0].packFill.badge).toBe('Verified Best Move');
    expect(result.items[2].packFill.verifiedBestMove).toBe(false);
    expect(result.stageReached).toBe('auction');
    expect(result.accounting.searchCount).toBe(1);
    expect(fetchListings.mock.calls.length).toBeLessThanOrEqual(4);
  });

  test('stops once the pack is exactly full', async () => {
    const fetchListings = jest.fn(async ({ listingMode, ladderStage }) => {
      if (ladderStage === 'best_move') {
        return { mock: false, normalizedItems: [verifiedListing('full-1'), verifiedListing('full-2')] };
      }
      if (listingMode === 'buy_now') {
        return {
          mock: false,
          normalizedItems: [listing('full-3'), listing('full-4'), listing('full-5'), listing('full-6'), listing('full-7')],
        };
      }
      return { mock: false, normalizedItems: [listing('should-not-need')] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.items.length).toBeGreaterThanOrEqual(6);
    expect(ids(result)).not.toContain('should-not-need');
    expect(fetchListings.mock.calls.some((call) => call[0].listingMode === 'auction')).toBe(false);
  });

  test('does not duplicate cards across stages', async () => {
    const shared = listing('dup-1');
    const fetchListings = jest.fn(async ({ listingMode, ladderStage }) => {
      if (ladderStage === 'best_move') {
        return { mock: false, normalizedItems: [verifiedListing('bm-dup'), shared] };
      }
      if (listingMode === 'buy_now') {
        return { mock: false, normalizedItems: [shared, listing('bin-new')] };
      }
      return { mock: false, normalizedItems: [] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(ids(result).filter((id) => id === 'dup-1')).toHaveLength(1);
    expect(new Set(ids(result)).size).toBe(result.items.length);
  });

  test('returns a partial pack when inventory is exhausted', async () => {
    const fetchListings = jest.fn(async ({ ladderStage }) => {
      if (ladderStage === 'best_move') {
        return { mock: false, normalizedItems: [verifiedListing('ex-1'), listing('ex-2')] };
      }
      return { mock: false, normalizedItems: [] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
    });
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.length).toBeLessThan(DEAL_PACK_CAPACITY);
    expect(result.explanation.packSummary).toMatch(/Partial deal pack/);
  });

  test('does not fill a pack by relaxing hard filters', async () => {
    const constraints = { maxPrice: '100', conditionIds: '1000', aspectFilter: 'US Shoe Size:10' };
    const fetchListings = jest.fn(async ({ listingMode, ladderStage }) => {
      if (ladderStage === 'best_move') {
        return {
          mock: false,
          normalizedItems: [verifiedListing('keep', { title: 'Nike Dunk Low Size 10', price: 80, shippingCost: 10 })],
        };
      }
      return {
        mock: false,
        listingMode,
        normalizedItems: [
          listing('over', { title: 'Nike Dunk Low Size 10', price: 90, shippingCost: 20 }),
          listing('used', { title: 'Nike Dunk Low Size 10', condition: 'Used', conditionId: '3000' }),
          listing('size', { title: 'Nike Dunk Low Size 9' }),
          listing('rep', { title: 'Nike Dunk Low replica Size 10' }),
          listing('lace', { title: 'Replacement laces for Nike Dunk Size 10' }),
          listing('ended', {
            title: 'Nike Dunk Low Size 10',
            isAuction: true,
            isBuyNow: false,
            buyNowPrice: null,
            currentBidPrice: 40,
            price: 40,
            secondsRemaining: 0,
          }),
        ],
      };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
      constraints,
    });
    expect(ids(result)).toEqual(['keep']);
  });

  test('does not treat a general listing as a verified Best Move', () => {
    expect(isVerifiedBestMoveCandidate(verifiedListing('g1'), 'nike dunk')).toBe(true);
    expect(isVerifiedBestMoveCandidate(listing('plain'), 'nike dunk')).toBe(false);
  });

  test('counts one hunt as one standard search across ladder stages', async () => {
    beginHuntSearchAccounting('hunt-account');
    const fetchListings = jest.fn(async ({ listingMode }) => {
      recordHuntLadderRequest('hunt-account');
      if (listingMode === 'buy_now') return { mock: false, normalizedItems: [listing('bin-3')] };
      return { mock: false, normalizedItems: [] };
    });
    const result = await runSearchLadder({
      requestedMode: 'best_move',
      fetchListings,
      query: 'nike dunk',
      huntId: 'hunt-account',
    });
    const accounting = readHuntSearchAccounting('hunt-account');
    expect(result.accounting.searchCount).toBe(1);
    expect(accounting.searchCount).toBe(1);
    expect(accounting.ladderRequests).toBeGreaterThan(1);
  });

  test('translates fallback reason codes into customer-facing language', () => {
    expect(customerFacingLadderReason('best_move:no_verified_best_moves')).toBe(
      'No verified Best Moves matched this hunt.'
    );
    expect(customerFacingLadderReason('best_move_pack_underfilled')).toMatch(/later stages/);
    expect(customerFacingLadderReason('buy_now:no_suitable_verified_results')).toMatch(/Buy It Now/);
    const explanation = explainLadderOutcome({
      requestedMode: 'best_move',
      stageReached: 'buy_now',
      reasons: ['best_move:no_verified_best_moves', 'best_move_pack_underfilled'],
      verifiedCount: 3,
      verifiedBestMoveCount: 0,
    });
    expect(explanation.why).toMatch(/No verified Best Moves matched this hunt/);
    expect(explanation.why).not.toMatch(/best_move:|no_verified_best_moves|best_move_pack_underfilled/);
    expect(explanation.customerReasons.join(' ')).not.toMatch(/_/);
  });

  test('missing price or shipping evidence cannot satisfy a hard budget', () => {
    expect(
      listingViolatesHardConstraints(
        listing('noprice', { price: null, buyNowPrice: null, title: 'Nike Dunk Low' }),
        { maxPrice: '120' },
        'nike dunk'
      )
    ).toBe('missing_price');
    const unknownShip = listing('ship', { title: 'Nike Dunk Low', price: 80, shippingCost: null });
    delete unknownShip.shippingCost;
    expect(listingViolatesHardConstraints(unknownShip, { maxPrice: '70' }, 'nike dunk')).toBe('over_budget');
    expect(listingViolatesHardConstraints(unknownShip, { maxPrice: '90' }, 'nike dunk')).toBe('');
  });
});
