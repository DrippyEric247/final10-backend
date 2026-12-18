/**
 * Rank collector listings into Best Move, watch, or held-back.
 * High confidence requires verified demand, verified sold comps, full purchase
 * cost, fresh evidence, exact identity, and the existing seller-trust gate.
 */

const { evaluateListingTrust } = require('../../../lib/listingRanking/trustScoreEngine');
const { summarizeEvidence } = require('./demandEvidence');
const { identifyCollectible } = require('./productIdentity');
const {
  AUTHENTICITY_SENSITIVE,
  FRESH_HIGH_MS,
  FRESH_MEDIUM_MS,
  UNDERVALUE_GAP,
  LOW_COMPETITION_BIDS,
} = require('./constants');

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function httpsUrl(value) {
  return /^https:\/\//i.test(String(value || '').trim());
}

function ageMs(iso, now) {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return null;
  return now.getTime() - time;
}

function authenticitySatisfied(identity, listing) {
  if (!AUTHENTICITY_SENSITIVE.includes(identity.category)) {
    return { ok: true, reason: 'no_extra_authenticity_requirement' };
  }
  const status = String(listing.authenticityGuaranteeStatus || '').toLowerCase();
  if (status === 'eligible') return { ok: true, reason: 'marketplace_authenticity_guarantee' };
  const blob = `${identity.condition || ''} ${identity.raw || ''}`.toLowerCase();
  if (/\b(psa|bgs|cgc|sgc|pcgs|ngc)\b/.test(blob) && /\d/.test(blob)) {
    return { ok: true, reason: 'grading_or_authentication_label' };
  }
  if (/psa\/dna|psa dna|\bjsa\b/.test(blob)) {
    return { ok: true, reason: 'third_party_authentication_label' };
  }
  return { ok: false, reason: 'authenticity_evidence_missing' };
}

function purchaseCost(listing) {
  const price = finite(listing.price ?? listing.currentBid ?? listing.buyNowPrice);
  const shipping = finite(listing.shippingCost);
  const fees = listing.feesStated === true ? finite(listing.fees) : null;
  const shippingKnown = shipping != null && shipping >= 0;
  const feesKnown = fees != null && fees >= 0;
  const priceKnown = price != null && price > 0;
  return {
    price,
    shippingCost: shippingKnown ? shipping : null,
    fees: feesKnown ? fees : null,
    totalCost: priceKnown && shippingKnown && feesKnown ? Math.round((price + shipping + fees) * 100) / 100 : null,
    partialCost: priceKnown && shippingKnown ? Math.round((price + shipping) * 100) / 100 : price,
    totalKnown: Boolean(priceKnown && shippingKnown && feesKnown),
  };
}

function sellerBlocks(trust) {
  if (!trust) return ['seller_trust'];
  if (trust.riskFlags?.includes('severe_fraud_signal')) return ['seller_trust'];
  if (!trust.safeToRecommend) return ['seller_trust'];
  if (trust.trustLevel === 'low' || trust.trustLevel === 'unverified') return ['seller_trust'];
  return [];
}

function assessCollectorCandidate(candidate, options = {}) {
  const now = options.now ? new Date(options.now) : new Date();
  const allowFixtures = options.allowFixtures === true;
  const listing = candidate.listing || {};
  const identity = candidate.identity || identifyCollectible(listing.title);
  const evidence = summarizeEvidence(candidate.signals || [], { allowFixtures });
  const trust = evaluateListingTrust({
    ...listing,
    title: listing.title,
    seller: listing.seller,
  });
  const cost = purchaseCost(listing);
  const auth = authenticitySatisfied(identity, listing);
  const verifiedAt = evidence.lastVerifiedAt || listing.observedAt || null;
  const evidenceAge = ageMs(verifiedAt, now);
  const freshHigh = evidenceAge != null && evidenceAge >= 0 && evidenceAge <= FRESH_HIGH_MS;
  const freshMedium = evidenceAge != null && evidenceAge >= 0 && evidenceAge <= FRESH_MEDIUM_MS;

  const blocks = [];
  if (!httpsUrl(listing.sourceUrl)) blocks.push('unverified_listing');
  if (identity.specificity !== 'exact') blocks.push('generic_identity');
  blocks.push(...sellerBlocks(trust));
  if (
    identity.wholesaleLot &&
    !(evidence.hasVerifiedCollectorDemand && evidence.soldComparablesVerified && sellerBlocks(trust).length === 0)
  ) {
    blocks.push('wholesale_without_verified_support');
  }
  if (!evidence.soldComparablesVerified) blocks.push('sold_comparables_unavailable');
  if (!evidence.hasVerifiedCollectorDemand) blocks.push('collector_demand_not_verified');
  if (!cost.totalKnown) blocks.push('purchase_cost_incomplete');
  if (!freshMedium) blocks.push('stale_or_missing_evidence');
  if (!auth.ok) blocks.push(auth.reason);

  const uniqueBlocks = Array.from(new Set(blocks));
  const hardStop = uniqueBlocks.some((block) =>
    ['unverified_listing', 'generic_identity', 'seller_trust', 'wholesale_without_verified_support'].includes(block)
  );

  let confidence = 'insufficient';
  if (!hardStop && identity.specificity === 'exact') {
    const highReady =
      evidence.soldComparablesVerified &&
      evidence.hasVerifiedCollectorDemand &&
      cost.totalKnown &&
      freshHigh &&
      auth.ok &&
      !uniqueBlocks.includes('seller_trust');
    confidence = highReady ? 'high' : 'medium';
    if (!freshMedium) confidence = 'low';
  } else if (identity.specificity === 'partial' && !uniqueBlocks.includes('seller_trust') && !uniqueBlocks.includes('unverified_listing')) {
    confidence = 'low';
  }

  if (confidence === 'high' && uniqueBlocks.includes('sold_comparables_unavailable')) confidence = 'medium';
  if (confidence === 'high' && uniqueBlocks.includes('purchase_cost_incomplete')) confidence = 'medium';
  if (confidence === 'high' && uniqueBlocks.includes('authenticity_evidence_missing')) confidence = 'medium';
  if (confidence === 'high' && !freshHigh) confidence = 'medium';

  const valueGap =
    evidence.soldMedian != null && cost.totalCost != null && evidence.soldMedian > 0
      ? (evidence.soldMedian - cost.totalCost) / evidence.soldMedian
      : null;

  let recommendation = 'held_back';
  if (!hardStop && confidence === 'high' && valueGap != null && valueGap >= UNDERVALUE_GAP) {
    recommendation = 'best_move';
  } else if (!hardStop && (confidence === 'high' || confidence === 'medium')) {
    recommendation = evidence.soldComparablesVerified ? 'candidate' : 'watch';
  } else if (!hardStop && confidence === 'low') {
    recommendation = 'watch';
  }

  if (uniqueBlocks.includes('seller_trust') || uniqueBlocks.includes('unverified_listing') || uniqueBlocks.includes('generic_identity')) {
    recommendation = 'held_back';
    if (confidence === 'high') confidence = 'low';
  }
  if (uniqueBlocks.includes('wholesale_without_verified_support')) {
    recommendation = 'held_back';
  }

  const lowCompetition =
    Boolean(listing.isAuction) &&
    evidence.bidObserved &&
    evidence.bidCount != null &&
    evidence.bidCount <= LOW_COMPETITION_BIDS &&
    evidence.hasVerifiedCollectorDemand;

  const score =
    (recommendation === 'best_move' ? 100 : recommendation === 'candidate' ? 60 : recommendation === 'watch' ? 40 : 0) +
    (valueGap != null ? Math.round(valueGap * 100) : 0) +
    (identity.specificity === 'exact' ? 10 : 0) +
    Math.round((trust.trustScore || 0) / 10) +
    (lowCompetition ? 5 : 0);

  const reasons = [];
  if (recommendation === 'best_move') {
    reasons.push('Verified sold comps, collector demand, seller trust, and full purchase cost support this move.');
  }
  if (uniqueBlocks.includes('sold_comparables_unavailable')) {
    reasons.push('No verified completed-sale sample. Asking prices were not converted into a market value.');
  }
  if (uniqueBlocks.includes('collector_demand_not_verified')) {
    reasons.push('Collector demand is not demonstrated by search counts, sold comps, or cited discussion.');
  }
  if (uniqueBlocks.includes('seller_trust')) {
    reasons.push('Seller-trust evidence does not clear the existing recommendation bar.');
  }
  if (uniqueBlocks.includes('purchase_cost_incomplete')) {
    reasons.push('Shipping or buyer fees are missing, so total purchase cost is incomplete.');
  }
  if (uniqueBlocks.includes('generic_identity')) {
    reasons.push('The listing is not tied to a specific model, variant, edition, or identifier.');
  }
  if (uniqueBlocks.includes('wholesale_without_verified_support')) {
    reasons.push('This wholesale lot lacks verified demand, sold comps, and seller trust together.');
  }
  if (evidence.scarcity.status !== 'verified') {
    reasons.push('Scarcity was not sourced. Title wording was not treated as population data.');
  }

  return {
    recommendation,
    highConfidenceBestMove: recommendation === 'best_move' && confidence === 'high',
    confidence,
    score,
    liveMarketDiscovery: false,
    evidenceOrigin: candidate.evidenceOrigin || (allowFixtures ? 'mock_fixture' : 'supplied_evidence'),
    identity,
    listing: {
      id: listing.id || null,
      title: listing.title || identity.raw,
      sourceUrl: httpsUrl(listing.sourceUrl) ? listing.sourceUrl : null,
      currency: listing.currency || evidence.soldCurrency || 'USD',
      condition: listing.condition || identity.condition,
      isAuction: Boolean(listing.isAuction),
      seller: listing.seller || null,
      ...cost,
    },
    sellerTrust: {
      trustScore: trust.trustScore,
      trustLevel: trust.trustLevel,
      safeToRecommend: trust.safeToRecommend,
      riskFlags: trust.riskFlags,
    },
    demand: {
      hasVerifiedCollectorDemand: evidence.hasVerifiedCollectorDemand,
      searchDemandCount: evidence.searchDemandCount,
      soldSampleSize: evidence.soldSampleSize,
      watchCount: evidence.watchCount,
      bidCount: evidence.bidObserved ? evidence.bidCount : null,
      bidObserved: evidence.bidObserved,
      discussionCount: evidence.discussionCount,
      discussions: evidence.discussions,
      interest: evidence.interest,
      scarcity: evidence.scarcity,
      unavailableCount: evidence.unavailable.length,
    },
    comparableSales: evidence.soldComparablesVerified
      ? {
          available: true,
          basis: 'verified_sold',
          median: evidence.soldMedian,
          sampleSize: evidence.soldSampleSize,
          currency: evidence.soldCurrency,
          valueGap,
        }
      : {
          available: false,
          basis: 'unavailable',
          median: null,
          sampleSize: evidence.soldSampleSize,
          currency: null,
          valueGap: null,
          note: 'Verified sold comps are below the minimum sample. Asking prices were not substituted.',
        },
    priceHistory: evidence.priceHistory,
    lastVerifiedAt: verifiedAt,
    freshness: {
      ageMs: evidenceAge,
      fresh: freshHigh,
      window: freshHigh ? '14d' : freshMedium ? '45d' : 'stale',
    },
    authenticity: auth,
    lowCompetition,
    wholesaleLot: identity.wholesaleLot,
    valueGap: evidence.soldComparablesVerified ? valueGap : null,
    blocks: uniqueBlocks,
    reasons,
    record: {
      identityKey: identity.identityKey,
      canonicalName: identity.canonicalName,
      category: identity.category,
      evidenceOrigin: candidate.evidenceOrigin || (allowFixtures ? 'mock_fixture' : 'supplied_evidence'),
      liveMarketDiscovery: false,
      confidence,
      lastVerifiedAt: verifiedAt,
      demand: {
        searchDemandCount: evidence.searchDemandCount,
        soldSampleSize: evidence.soldSampleSize,
        interest: evidence.interest,
      },
      comparableSalesAvailable: evidence.soldComparablesVerified,
    },
  };
}

function evidenceWeight(assessed) {
  return (assessed.demand.soldSampleSize || 0) + (assessed.demand.discussionCount || 0) + (assessed.priceHistory?.length || 0);
}

function dedupeCandidates(candidates, options = {}) {
  const groups = [];
  for (const candidate of candidates || []) {
    const assessed = candidate.blocks ? candidate : assessCollectorCandidate(candidate, options);
    const seller = String(assessed.listing.seller || '').toLowerCase();
    const price = assessed.listing.price == null ? 'na' : Math.round(Number(assessed.listing.price));
    const urlKey = assessed.listing.sourceUrl || null;
    const tradeKey = `${assessed.identity.identityKey}|${seller}|${price}`;
    const group = groups.find(
      (item) => (urlKey && item.urlKey === urlKey) || item.tradeKey === tradeKey
    );
    if (!group) {
      groups.push({ urlKey, tradeKey, assessed });
      continue;
    }
    if (evidenceWeight(assessed) > evidenceWeight(group.assessed)) {
      group.assessed = assessed;
      group.urlKey = urlKey || group.urlKey;
      group.tradeKey = tradeKey;
    }
  }
  return groups.map((group) => group.assessed);
}

function rankCollectorMoves(candidates, options = {}) {
  const unique = dedupeCandidates(candidates, options);
  return unique.sort((a, b) => b.score - a.score || String(a.identity.identityKey).localeCompare(String(b.identity.identityKey)));
}

module.exports = {
  assessCollectorCandidate,
  dedupeCandidates,
  rankCollectorMoves,
  purchaseCost,
};
