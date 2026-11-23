/**
 * Comparable-only asking-price median.
 * Different trims, dates, conditions, regions, and offer types stay apart.
 * Completed sales are never inferred.
 */

const { getSavvyMarketLimits } = require('../../config/savvyMarketDiscoveryConfig');
const { buildValuationProfiles, conditionKey } = require('./valuationProfiles');

function frameKey(observation, identity) {
  return [
    identity.model || identity.canonicalKey,
    identity.attributes?.year || '',
    identity.attributes?.trim || '',
    identity.attributes?.checkIn || '',
    identity.attributes?.checkOut || '',
    identity.attributes?.occupancy || '',
    identity.region,
    conditionKey(observation.condition),
    observation.offerType,
    observation.currency,
  ].join('|');
}

function estimateMarketValue(observations, identity, limits = getSavvyMarketLimits()) {
  const profiles = buildValuationProfiles(observations, identity, { minSample: limits.minComparableSample });
  const fair = profiles.fairMarket;
  const basis = (observations || []).filter(
    (row) => row.verificationStatus === 'verified' && row.evidenceType === fair.evidenceType && row.listingStatus !== 'auction_open'
  );
  const dates = basis.map((row) => new Date(row.observedAt).getTime()).filter((n) => Number.isFinite(n));
  if (!fair.available) {
    return {
      available: false,
      reason: 'Not enough comparable observations',
      sampleSize: 0,
      offerType: 'asking',
      method: null,
      profiles,
      transactionPricesIncluded: false,
      estimatedSellingTime: fair.estimatedSellingTime,
    };
  }
  return {
    available: true,
    estimate: fair.estimate,
    lowerBound: profiles.quickSell.estimate,
    upperBound: profiles.patientSeller.estimate,
    currency: fair.currency,
    method: fair.method,
    offerType: fair.evidenceType === 'active_asking_price' ? 'asking' : 'transaction',
    condition: fair.condition,
    region: identity.region,
    sampleSize: fair.sampleSize,
    observedFrom: dates.length ? new Date(Math.min(...dates)).toISOString() : null,
    observedTo: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
    dataQuality: fair.confidence === 'limited' ? 'limited' : 'adequate',
    reason: fair.reason,
    profiles,
    transactionPricesIncluded: fair.evidenceType !== 'active_asking_price',
    estimatedSellingTime: fair.estimatedSellingTime,
  };
}

module.exports = {
  estimateMarketValue,
  conditionKey,
  frameKey,
};
