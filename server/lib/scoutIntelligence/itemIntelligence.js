const { acquisitionFromListing } = require('./couponAcquisition');
const { analyzeQuickFlip, analyzeBuyEnjoyResell, analyzeHoldValue, evidenceFromMarket } = require('./resellIntelligence');
const { compareChannels } = require('./marketplaceProceeds');

function round2(n) {
  return Math.round(n * 100) / 100;
}

function conditionBucket(item) {
  const c = String(item?.condition || '').toLowerCase();
  if (!c) return 'unknown';
  if (c.includes('new')) return 'new';
  if (c.includes('refurb')) return 'refurbished';
  if (c.includes('damaged') || c.includes('for parts')) return 'damaged_or_incomplete';
  if (c.includes('used') || c.includes('pre-owned') || c.includes('preowned')) return 'used';
  return 'other';
}

function smartestPriceToPay(marketValue, evidenceConfidence) {
  const mv = Number(marketValue);
  if (!Number.isFinite(mv) || mv <= 0 || evidenceConfidence < 0.45) {
    return { amount: null, status: 'insufficient_market_data' };
  }
  const cushion = evidenceConfidence >= 0.7 ? 0.08 : evidenceConfidence >= 0.55 ? 0.12 : 0.18;
  return {
    amount: round2(mv * (1 - cushion)),
    status: 'estimated',
    note: 'Target buy price below typical market, adjusted for evidence strength.',
  };
}

/**
 * Assemble read-model intelligence for a listing + optional research entity payload.
 */
function buildItemIntelligence(input = {}) {
  const listing = input.listing || input;
  const entity = input.entity || null;
  const market = evidenceFromMarket(listing);
  const acquisition = acquisitionFromListing(listing, input.acquisitionOptions || {});
  const condition = conditionBucket(listing);
  const smartPay = smartestPriceToPay(market.marketValue, market.evidenceConfidence);

  const soldHistory = listing.soldPriceHistory || entity?.soldHistory || [];
  const askingOnly =
    String(listing.marketEvidenceType || '').includes('asking') ||
    String(entity?.valuation?.evidenceType || '').includes('asking');

  const identification = {
    title: listing.title || entity?.canonicalName || null,
    brand: listing.brand || entity?.brand || null,
    model: listing.model || entity?.model || null,
    reference: listing.referenceNumber || listing.mpn || entity?.attributes?.reference || null,
    condition,
    authenticityStatus:
      listing.authenticityGuaranteeStatus ||
      listing.authenticityStatus ||
      (listing.authenticityVerified ? 'verified_signal' : 'unknown'),
  };

  const valuation = {
    typicalMarketValue: market.marketValue,
    verifiedComparables: Number.isFinite(listing.marketStats?.count) ? listing.marketStats.count : null,
    recentSoldHistory: Array.isArray(soldHistory) ? soldHistory.slice(0, 12) : [],
    evidenceConfidence: market.evidenceConfidence,
    evidenceLabel:
      market.marketValue == null
        ? 'insufficient_market_data'
        : askingOnly
          ? 'asking_benchmark'
          : market.label === 'verified_partial'
            ? 'verified_market_evidence'
            : 'estimated_market_evidence',
    priceTrend: listing.priceTrend || entity?.priceTrend || 'unknown',
    demand: market.demand,
    saturation: market.saturation,
    timeToSell: listing.estimatedTimeToSell || 'unknown',
  };

  const hold = analyzeHoldValue({ listing, priceTrend: valuation.priceTrend });
  const quickFlip = analyzeQuickFlip({ listing, categoryHint: identification.title });
  const enjoy = analyzeBuyEnjoyResell({ listing, priceTrend: valuation.priceTrend });
  const channels =
    market.marketValue != null
      ? compareChannels({ resalePrice: market.marketValue, outboundShipping: 12, packaging: 5 }, identification.title)
      : [];

  return {
    version: 'savvy_scout_item_intelligence.v1',
    identification,
    valuation,
    quickSellValue: hold.quickSellValue,
    holdValue: hold.holdValue,
    smartestPriceToPay: smartPay,
    trueAcquisitionCost: acquisition,
    coupon: acquisition.coupon
      ? {
          available: true,
          applied: acquisition.applied,
          verificationStatus: acquisition.verificationStatus,
          breakdown: acquisition,
        }
      : { available: false, applied: false, verificationStatus: acquisition.verificationStatus },
    resell: {
      quickFlip,
      buyEnjoyResell: enjoy,
      holdValue: hold,
      marketplaceComparison: channels,
    },
    sellerReputation: {
      trustScore: listing.trustScore ?? null,
      feedbackCount: listing.sellerFeedbackCount ?? listing.seller?.feedbackScore ?? null,
      feedbackPercent: listing.sellerFeedbackPercent ?? listing.seller?.feedbackPercentage ?? null,
    },
    disclaimers: [
      'Active asking prices are not completed sales unless labeled verified.',
      'Coupon eligibility may be account-specific; confirm before checkout.',
    ],
  };
}

module.exports = {
  buildItemIntelligence,
  smartestPriceToPay,
  conditionBucket,
};