jest.mock('../../services/ebayService', () => ({
  __esModule: true,
  default: {
    searchItems: jest.fn(),
    getTrendingItems: jest.fn(),
  },
}));

jest.mock('../serverListingRanking', () => ({
  applyServerRankToListing: (item) => item,
  hasAuthTokenForRanking: () => false,
  indexServerRankResults: () => new Map(),
  listingKey: (item) => String(item?.itemId || item?.id || ''),
  rankListingsOnServer: jest.fn(async () => null),
}));

import { evaluateBestMove } from '../bestMoveEngine';
import { listingModeForSearchMode } from '../dealSearchMode';
import { applyIntentPoolFallback, rankQuickSnipeListings } from '../quickSnipesBestMove';
import {
  assessMarketEvidence,
  expansionPreservesIntent,
  NO_SUITABLE_BEST_MOVE_MESSAGE,
  scoreBestMoveListing,
  selectBestMove,
} from '../bestMoveSelection';
import { NO_PERFECT_MATCH_MESSAGE } from '../bestMoveFallbackConfig';

function listing(overrides) {
  return {
    itemId: overrides.itemId || overrides.title,
    title: overrides.title,
    buyNowPrice: overrides.buyNowPrice,
    currentBidPrice: overrides.currentBidPrice,
    marketValue: overrides.marketValue,
    marketConfidence: overrides.marketConfidence,
    marketStats: overrides.marketStats,
    trustScore: overrides.trustScore,
    trustLevel: overrides.trustLevel || 'high',
    safeToRecommend: overrides.safeToRecommend,
    sellerFeedbackCount: overrides.sellerFeedbackCount,
    sellerFeedbackPercent: overrides.sellerFeedbackPercent,
    condition: overrides.condition,
    shippingCost: overrides.shippingCost,
    isAuction: Boolean(overrides.isAuction),
    isBuyNow: Boolean(overrides.isBuyNow),
    bidCount: overrides.bidCount,
    secondsRemaining: overrides.secondsRemaining,
    category: overrides.category,
    authenticityGuaranteeStatus: overrides.authenticityGuaranteeStatus,
    imageUrl: overrides.imageUrl,
    itemWebUrl: overrides.itemWebUrl,
  };
}

const gamingPc = () =>
  listing({
    itemId: 'pc',
    title: 'Alienware Aurora Gaming PC RTX 4070 Desktop',
    buyNowPrice: 900,
    marketValue: 1100,
    marketConfidence: 'high',
    marketStats: { count: 9 },
    trustScore: 86,
    safeToRecommend: true,
    sellerFeedbackCount: 1800,
    sellerFeedbackPercent: 99.2,
    condition: 'Used',
    shippingCost: 0,
    isBuyNow: true,
    category: 'gaming',
    imageUrl: 'https://i.ebayimg.com/images/g/pc/s-l1600.jpg',
    itemWebUrl: 'https://www.ebay.com/itm/1001',
  });

const powerCable = () =>
  listing({
    itemId: 'cable',
    title: 'AC Power Cable for Gaming PC',
    buyNowPrice: 12,
    marketValue: 800,
    marketConfidence: 'high',
    marketStats: { count: 14 },
    trustScore: 90,
    safeToRecommend: true,
    sellerFeedbackCount: 2200,
    sellerFeedbackPercent: 99.6,
    condition: 'New',
    shippingCost: 0,
    isBuyNow: true,
    category: 'gaming',
    imageUrl: 'https://i.ebayimg.com/images/g/cable/s-l1600.jpg',
    itemWebUrl: 'https://www.ebay.com/itm/1002',
  });

describe('best move selection', () => {
  test('a relevant gaming PC beats an unrelated cable with a larger discount', () => {
    const result = selectBestMove([powerCable(), gamingPc()], { query: 'gaming pc', category: 'gaming' });
    expect(result.kind).toBe('best_move');
    expect(result.item.title).toMatch(/Alienware Aurora Gaming PC/i);
    expect(result.eligibleRows.map((row) => row.item.itemId)).not.toContain('cable');
    expect(result.reason).not.toMatch(/98%|90%/);
  });

  test('a strong Buy It Now listing beats weaker auction candidates', () => {
    const buyNow = listing({
      itemId: 'bin',
      title: 'Alienware Aurora Gaming PC RTX 4070 Desktop',
      buyNowPrice: 749,
      marketValue: 980,
      marketConfidence: 'high',
      marketStats: { count: 12 },
      trustScore: 88,
      safeToRecommend: true,
      sellerFeedbackCount: 2400,
      sellerFeedbackPercent: 99.4,
      condition: 'New',
      shippingCost: 0,
      isBuyNow: true,
      authenticityGuaranteeStatus: 'eligible',
      imageUrl: 'https://i.ebayimg.com/images/g/bin/s-l1600.jpg',
      itemWebUrl: 'https://www.ebay.com/itm/2001',
    });
    const auction = listing({
      itemId: 'auction',
      title: 'Used Gaming PC Desktop Tower',
      currentBidPrice: 640,
      marketValue: 900,
      marketConfidence: 'low',
      marketStats: { count: 2 },
      trustScore: 76,
      safeToRecommend: true,
      sellerFeedbackCount: 40,
      sellerFeedbackPercent: 97,
      condition: 'Used',
      shippingCost: 18,
      isAuction: true,
      bidCount: 14,
      secondsRemaining: 20 * 60,
      imageUrl: 'https://i.ebayimg.com/images/g/auc/s-l1600.jpg',
      itemWebUrl: 'https://www.ebay.com/itm/2002',
    });

    const result = selectBestMove([auction, buyNow], { query: 'gaming pc', category: 'gaming' });
    expect(result.item.itemId).toBe('bin');
    expect(result.kind).toBe('best_move');
    expect(result.reason).toMatch(/Buy It Now/);
    expect(result.reason).toMatch(/Authenticity Guarantee is confirmed eligible/);
  });

  test('a strong auction beats weaker Buy It Now candidates', () => {
    const auction = listing({
      itemId: 'auction',
      title: 'Gaming PC RTX 4070 Desktop Tower',
      currentBidPrice: 620,
      marketValue: 980,
      marketConfidence: 'high',
      marketStats: { count: 9 },
      trustScore: 90,
      safeToRecommend: true,
      sellerFeedbackCount: 1800,
      sellerFeedbackPercent: 99.1,
      condition: 'Used',
      shippingCost: 12,
      isAuction: true,
      bidCount: 4,
      secondsRemaining: 25 * 60,
      imageUrl: 'https://i.ebayimg.com/images/g/auc2/s-l1600.jpg',
      itemWebUrl: 'https://www.ebay.com/itm/3001',
    });
    const buyNow = listing({
      itemId: 'bin',
      title: 'Gaming PC Desktop',
      buyNowPrice: 960,
      marketValue: 1000,
      marketConfidence: 'medium',
      marketStats: { count: 4 },
      trustScore: 78,
      safeToRecommend: true,
      sellerFeedbackCount: 30,
      sellerFeedbackPercent: 96,
      condition: 'Used',
      shippingCost: 0,
      isBuyNow: true,
      imageUrl: 'https://i.ebayimg.com/images/g/bin2/s-l1600.jpg',
      itemWebUrl: 'https://www.ebay.com/itm/3002',
    });

    const result = selectBestMove([buyNow, auction], { query: 'gaming pc', category: 'gaming' });
    expect(result.item.itemId).toBe('auction');
    expect(result.kind).toBe('best_move');
    expect(result.reason).toMatch(/4 bids/);
    expect(result.reason).toMatch(/high-confidence market comparison/);
  });

  test('an irrelevant category cannot win because of a high discount', () => {
    const hoodie = listing({
      itemId: 'hoodie',
      title: 'Nike Tech Fleece Hoodie',
      category: 'fashion',
      buyNowPrice: 25,
      marketValue: 220,
      marketConfidence: 'high',
      marketStats: { count: 20 },
      trustScore: 95,
      safeToRecommend: true,
      sellerFeedbackCount: 5000,
      sellerFeedbackPercent: 99.8,
      condition: 'New',
      shippingCost: 0,
      isBuyNow: true,
    });
    const paired = selectBestMove([hoodie, gamingPc()], { query: 'gaming pc', category: 'gaming' });
    expect(paired.item.itemId).toBe('pc');
    const alone = selectBestMove([hoodie], { query: 'gaming pc', category: 'gaming' });
    expect(alone.kind).toBe('none');
    expect(alone.item).toBeNull();
  });

  test('weak or missing market evidence does not create a false bargain', () => {
    const weak = listing({
      itemId: 'weak',
      title: 'Gaming PC Desktop Tower',
      buyNowPrice: 40,
      marketValue: 900,
      marketConfidence: 'low',
      marketStats: { count: 2 },
      trustScore: 70,
      safeToRecommend: true,
      sellerFeedbackCount: 80,
      condition: 'Used',
      shippingCost: 0,
      isBuyNow: true,
    });
    const missing = listing({
      itemId: 'missing',
      title: 'Gaming PC Desktop Computer',
      buyNowPrice: 500,
      marketValue: null,
      trustScore: 82,
      safeToRecommend: true,
      sellerFeedbackCount: 100,
      condition: 'Used',
      shippingCost: 0,
      isBuyNow: true,
    });
    const solid = gamingPc();

    expect(scoreBestMoveListing(weak, { query: 'gaming pc' }).valuePoints).toBe(0);
    expect(assessMarketEvidence(weak).credible).toBe(false);
    expect(scoreBestMoveListing(missing, { query: 'gaming pc' }).valuePoints).toBe(0);
    expect(assessMarketEvidence(missing).quality).toBe('missing');

    const result = selectBestMove([weak, missing, solid], { query: 'gaming pc', category: 'gaming' });
    expect(result.item.itemId).toBe('pc');
    expect(result.reason).not.toMatch(/95%|90%/);

    const weakOnly = selectBestMove([weak], { query: 'gaming pc', category: 'gaming' });
    expect(weakOnly.kind).toBe('closest');
    expect(weakOnly.isFallback).toBe(true);
    expect(weakOnly.message).toBe(NO_PERFECT_MATCH_MESSAGE);
    expect(weakOnly.reason).toMatch(/too weak to call this a bargain/);
    expect(weakOnly.reason).not.toMatch(/95%|90%/);
  });

  test('reports honestly when no suitable candidate exists', () => {
    const result = selectBestMove([powerCable(), listing({
      itemId: 'hoodie',
      title: 'Nike Tech Fleece Hoodie',
      category: 'fashion',
      buyNowPrice: 30,
      marketValue: 180,
      marketConfidence: 'high',
      marketStats: { count: 8 },
      trustScore: 91,
      safeToRecommend: true,
      sellerFeedbackCount: 800,
      condition: 'New',
      shippingCost: 0,
      isBuyNow: true,
    })], { query: 'gaming pc', category: 'gaming' });

    expect(result.kind).toBe('none');
    expect(result.item).toBeNull();
    expect(result.message).toBe(NO_SUITABLE_BEST_MOVE_MESSAGE);
    expect(result.reason).toBe(NO_SUITABLE_BEST_MOVE_MESSAGE);
    expect(expansionPreservesIntent('gaming pc', 'playstation 5 console')).toBe(false);
    expect(expansionPreservesIntent('playstation 5', 'playstation 5 console')).toBe(true);
  });

  test('existing search, auction, and reward-adjacent scoring behavior stays in place', () => {
    const decision = evaluateBestMove({
      currentBid: 80,
      buyNowPrice: null,
      marketValue: 120,
      marketConfidence: 'high',
      trustScore: 80,
      bidCount: 2,
      secondsRemaining: 600,
      condition: 'Used',
      shippingCost: 0,
      isAuction: true,
      isBuyNow: false,
    });
    expect(decision.bestMove).toBe('bid');
    expect(decision.recommendationType).toBe('auction_better');
    expect(decision.confidence).toBe('high');
    expect(decision.dealScore).toBe(84);

    expect(listingModeForSearchMode('best_move')).toBe('mixed');
    expect(listingModeForSearchMode('auction')).toBe('auction');
    expect(listingModeForSearchMode('buy_now')).toBe('buy_now');

    const legacy = rankQuickSnipeListings([gamingPc(), powerCable()]);
    expect(legacy[0].item.itemId).toBe('cable');

    const kept = [{ itemId: 'kept', title: 'Gaming PC Desktop' }];
    expect(applyIntentPoolFallback([{ itemId: 'other' }], kept, 0)).toEqual({
      items: kept,
      usedPoolFallback: false,
    });
  });
});
