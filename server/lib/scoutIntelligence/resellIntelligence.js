const { acquisitionFromListing, computeCouponAcquisition } = require('./couponAcquisition');
const { compareChannels, estimateNetProceeds } = require('./marketplaceProceeds');
const OWNERSHIP_DAYS = [30, 90, 180, 365];

const NO_RESELL_MESSAGE =
  'Savvy Scout has not identified a reliable profitable resale opportunity yet.';

function round2(n) {
  return Math.round(n * 100) / 100;
}

function evidenceFromMarket(item) {
  const confidence = String(item?.marketConfidence || item?.marketStats?.confidence || '').toLowerCase();
  const evidenceType = String(item?.marketEvidenceType || item?.marketStats?.evidenceType || '').toLowerCase();
  const count = Number(item?.marketStats?.count ?? item?.marketCompCount);
  const market = Number(item?.marketValue);
  const soldHistory = item?.soldPriceHistory || item?.recentSoldPrices;

  let score = 0.25;
  let label = 'insufficient';
  if (evidenceType.includes('completed') || evidenceType.includes('sold')) score += 0.35;
  else if (evidenceType.includes('asking')) score += 0.1;
  if (confidence === 'high') score += 0.25;
  else if (confidence === 'medium') score += 0.12;
  if (Number.isFinite(count) && count >= 5) score += 0.15;
  else if (Number.isFinite(count) && count >= 3) score += 0.08;
  if (Array.isArray(soldHistory) && soldHistory.length >= 3) score += 0.12;
  if (Number.isFinite(market) && market > 0) {
    label = score >= 0.55 ? 'estimated' : 'weak';
  }
  if (score >= 0.72) label = 'verified_partial';
  return {
    evidenceConfidence: Math.min(1, round2(score)),
    marketValue: Number.isFinite(market) ? market : null,
    label,
    demand: item?.marketDemandStatus || 'unknown',
    saturation: item?.marketSaturationStatus || 'unknown',
  };
}

function resaleRange(marketValue, confidence) {
  const mv = Number(marketValue);
  if (!Number.isFinite(mv) || mv <= 0) return null;
  const spread = confidence >= 0.7 ? 0.08 : confidence >= 0.5 ? 0.14 : 0.22;
  return {
    low: round2(mv * (1 - spread)),
    mid: round2(mv),
    high: round2(mv * (1 + spread * 0.65)),
    claimType: confidence >= 0.7 ? 'estimated' : 'wide_estimate',
  };
}

function buildAcquisition(input) {
  if (input?.listing) return acquisitionFromListing(input.listing, input);
  return computeCouponAcquisition(input);
}

/**
 * Quick Flip — short hold resale math.
 */
function analyzeQuickFlip(params) {
  const acquisition = buildAcquisition(params);
  const acqTotal = acquisition.acquisitionTotal ?? acquisition.acquisitionBeforeTax;
  const categoryHint = params?.categoryHint || params?.listing?.title || '';
  const market = evidenceFromMarket(params?.listing || params);
  const range = resaleRange(market.marketValue, market.evidenceConfidence);
  const channelId = params?.sellChannelId || 'ebay';
  const resaleMid = range?.mid ?? null;

  if (acqTotal == null || resaleMid == null) {
    return {
      mode: 'quick_flip',
      supported: false,
      message: 'Insufficient market data to estimate resale proceeds.',
      acquisition,
      market,
      evidenceConfidence: market.evidenceConfidence,
    };
  }

  const outboundShipping = Number(params?.outboundShipping) || 12;
  const packaging = Number(params?.packaging) || 5;
  const insurance = Number(params?.insurance) || 0;
  const proceeds = estimateNetProceeds(
    {
      resalePrice: resaleMid,
      channelId,
      outboundShipping,
      packaging,
      insurance,
      otherExpenses: Number(params?.otherExpenses) || 0,
    },
    categoryHint
  );
  const netProfit = proceeds.netProceeds != null ? round2(proceeds.netProceeds - acqTotal) : null;
  const roi = netProfit != null && acqTotal > 0 ? round2((netProfit / acqTotal) * 100) : null;
  const breakEvenResale =
    acqTotal != null
      ? round2(acqTotal + (proceeds.marketplaceFee || 0) + outboundShipping + packaging + insurance)
      : null;

  const capital = acqTotal;
  const desiredProfit = Number(params?.targetProfit) || 0;
  const desiredRoi = Number(params?.targetRoiPercent);
  let maxPurchasePrice = null;
  if (proceeds.netProceeds != null) {
    maxPurchasePrice = round2(proceeds.netProceeds - desiredProfit);
    if (Number.isFinite(desiredRoi) && desiredRoi > 0) {
      const capByRoi = round2(proceeds.netProceeds / (1 + desiredRoi / 100));
      maxPurchasePrice = Math.min(maxPurchasePrice, capByRoi);
    }
  }

  const profitable = netProfit != null && netProfit > 0 && market.evidenceConfidence >= 0.45;

  return {
    mode: 'quick_flip',
    supported: true,
    profitable,
    acquisition,
    acquisitionCost: acqTotal,
    expectedResaleRange: range,
    sellingChannel: proceeds,
    marketplaceComparison: compareChannels(
      {
        resalePrice: resaleMid,
        outboundShipping,
        packaging,
        insurance,
      },
      categoryHint
    ),
    estimatedNetProfit: netProfit,
    estimatedRoiPercent: roi,
    breakEvenResalePrice: breakEvenResale,
    maxPurchasePrice,
    estimatedSellingTime:
      params?.estimatedSellingTime ||
      (market.demand === 'high' ? '1–3 weeks (estimate)' : 'unknown'),
    evidenceConfidence: Math.min(market.evidenceConfidence, proceeds.evidenceConfidence),
    capitalRequired: capital,
    priceTrend: params?.priceTrend || 'unknown',
    message: profitable ? null : NO_RESELL_MESSAGE,
  };
}

function depreciationFactor(days, trend) {
  const t = String(trend || 'stable').toLowerCase();
  const annual =
    t === 'appreciating' ? -0.06 : t === 'declining' ? 0.18 : t === 'volatile' ? 0.12 : 0.1;
  const years = days / 365;
  return Math.max(0.55, 1 - annual * years);
}

/**
 * Buy, Enjoy & Resell — ownership horizon scenarios.
 */
function analyzeBuyEnjoyResell(params) {
  const base = analyzeQuickFlip(params);
  const acqTotal = base.acquisitionCost;
  const market = base.market?.marketValue ?? evidenceFromMarket(params?.listing || params).marketValue;
  if (acqTotal == null || market == null) {
    return {
      mode: 'buy_enjoy_resell',
      supported: false,
      message: 'Insufficient historical evidence for ownership forecasts.',
      horizons: [],
    };
  }
  const trend = params?.priceTrend || 'stable';
  const enjoymentCostPerMonth = Number(params?.enjoymentCostPerMonth) || 0;
  const horizons = OWNERSHIP_DAYS.map((days) => {
    const factor = depreciationFactor(days, trend);
    const projectedMid = round2(market * factor);
    const months = days / 30;
    const ownershipExtras = round2(enjoymentCostPerMonth * months);
    const flip = analyzeQuickFlip({
      ...params,
      listing: {
        ...(params?.listing || {}),
        marketValue: projectedMid,
        marketConfidence: base.evidenceConfidence >= 0.6 ? 'medium' : 'low',
      },
    });
    const totalOwnershipCost = round2(acqTotal + ownershipExtras);
    const netResale = flip.estimatedNetProfit != null ? round2(flip.estimatedNetProfit - ownershipExtras) : null;
    return {
      days,
      projectedResaleRange: flip.expectedResaleRange,
      ownershipExpenses: ownershipExtras,
      totalCostOfOwnership: totalOwnershipCost,
      potentialProfit: netResale,
      display:
        netResale != null && netResale > 0
          ? { kind: 'profit', amount: netResale }
          : { kind: 'cost', amount: totalOwnershipCost },
      evidenceConfidence: flip.evidenceConfidence,
      disclaimer: 'Forecast only — not a guarantee of future resale value.',
    };
  });
  return {
    mode: 'buy_enjoy_resell',
    supported: base.supported,
    acquisition: base.acquisition,
    horizons,
    evidenceConfidence: base.evidenceConfidence,
  };
}

/**
 * Hold Value — longer horizon retention view.
 */
function analyzeHoldValue(params) {
  const market = evidenceFromMarket(params?.listing || params);
  const range = resaleRange(market.marketValue, market.evidenceConfidence);
  if (!range) {
    return {
      mode: 'hold_value',
      supported: false,
      message: 'Insufficient market data for hold-value analysis.',
      quickSellValue: null,
      holdValue: null,
    };
  }
  const quickSell = round2(range.low * 0.92);
  const holdMid = range.mid;
  const trend = params?.priceTrend || 'unknown';
  return {
    mode: 'hold_value',
    supported: true,
    quickSellValue: quickSell,
    holdValue: holdMid,
    historicalTrend: trend,
    uncertaintyBand: { low: range.low, high: range.high },
    marketRisks: [
      'Condition and completeness drive luxury resale more than asking averages.',
      'Authentication and seller reputation can shift realized prices.',
    ],
    evidenceConfidence: market.evidenceConfidence,
    demand: market.demand,
    saturation: market.saturation,
    disclaimer: 'Hold projections use historical signals when present; otherwise labeled unknown.',
  };
}

function scoreResellOpportunity(listing, context = {}) {
  const flip = analyzeQuickFlip({ listing, ...context });
  if (!flip.supported || !flip.profitable) {
    return { qualifying: false, flip, score: -1, message: flip.message || NO_RESELL_MESSAGE };
  }
  const profit = flip.estimatedNetProfit || 0;
  const roi = flip.estimatedRoiPercent || 0;
  const trust = Number(listing?.trustScore) || 0;
  const auth =
    listing?.authenticityGuaranteeStatus === 'eligible' ? 12 : listing?.authenticityVerified ? 8 : 0;
  const evidence = (flip.evidenceConfidence || 0) * 40;
  const profitScore = Math.min(25, profit / 200);
  const roiScore = Math.min(20, roi * 0.35);
  const capitalPenalty = flip.capitalRequired > 5000 ? 8 : flip.capitalRequired > 1500 ? 4 : 0;
  const score = evidence + profitScore + roiScore + trust * 0.15 + auth - capitalPenalty;
  return {
    qualifying: flip.evidenceConfidence >= 0.48 && profit > 0,
    flip,
    score: round2(score),
    estimatedNetProfit: profit,
    estimatedRoiPercent: roi,
    evidenceConfidence: flip.evidenceConfidence,
    message: null,
  };
}

module.exports = {
  NO_RESELL_MESSAGE,
  OWNERSHIP_DAYS,
  analyzeQuickFlip,
  analyzeBuyEnjoyResell,
  analyzeHoldValue,
  scoreResellOpportunity,
  evidenceFromMarket,
  resaleRange,
};