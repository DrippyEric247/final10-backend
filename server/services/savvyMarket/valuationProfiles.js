/**
 * Quick Sell, Fair Market, and Patient Seller.
 * Asking prices stay labeled as asking prices. Selling time is withheld
 * until a source actually reports how long a listing took to sell.
 */

const SELLING_TIME_UNAVAILABLE = Object.freeze({
  available: false,
  reason: 'Not enough evidence to estimate selling time',
});

function unavailable(name) {
  return {
    name,
    available: false,
    estimate: null,
    currency: null,
    sampleSize: 0,
    condition: null,
    confidence: 'insufficient',
    evidenceType: null,
    method: null,
    estimatedSellingTime: SELLING_TIME_UNAVAILABLE,
    reason: 'Not enough comparable evidence',
  };
}

function conditionKey(condition) {
  const value = String(condition || 'unspecified').toLowerCase();
  if (/new|brand new/.test(value)) return 'new';
  if (/used|pre-owned|preowned/.test(value)) return 'used';
  if (/refurb/.test(value)) return 'refurbished';
  return value.slice(0, 40) || 'unspecified';
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

function usableRows(observations, evidenceType) {
  return (observations || []).filter((row) => {
    const value = Number(row.value ?? row.price);
    if (row.verificationStatus !== 'verified' || !Number.isFinite(value) || value <= 0) return false;
    if (row.evidenceType !== evidenceType) return false;
    if (row.listingStatus === 'auction_open') return false;
    return true;
  });
}

function buildValuationProfiles(observations, identity, { minSample = 2 } = {}) {
  const empty = {
    quickSell: unavailable('Quick Sell'),
    fairMarket: unavailable('Fair Market'),
    patientSeller: unavailable('Patient Seller'),
  };
  if (identity?.attributes?.generic) return empty;

  const sales = [
    ...usableRows(observations, 'verified_completed_sale'),
    ...usableRows(observations, 'auction_final_sale'),
  ];
  const asking = usableRows(observations, 'active_asking_price').filter((row) => row.offerType === 'asking' || row.metric === 'asking_price');
  const basis = sales.length >= minSample ? sales : asking;
  const evidenceType = sales.length >= minSample
    ? 'verified_completed_sale'
    : 'active_asking_price';
  if (basis.length < minSample) return empty;

  const groups = new Map();
  for (const row of basis) {
    const key = [
      identity.model || identity.canonicalKey,
      identity.attributes?.year || '',
      identity.attributes?.trim || '',
      identity.attributes?.checkIn || '',
      identity.attributes?.checkOut || '',
      identity.attributes?.occupancy || '',
      identity.region,
      conditionKey(row.condition),
      row.currency,
      evidenceType,
    ].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  let best = null;
  for (const rows of groups.values()) {
    if (!best || rows.length > best.length) best = rows;
  }
  if (!best || best.length < minSample) return empty;

  const values = best.map((row) => Number(row.value ?? row.price));
  const low = Math.min(...values);
  const mid = Math.round(median(values) * 100) / 100;
  const high = Math.max(...values);
  const currency = best[0].currency;
  const condition = conditionKey(best[0].condition);
  const confidence = evidenceType === 'active_asking_price' ? 'limited' : (best.length >= 4 ? 'adequate' : 'limited');
  const askingNote = evidenceType === 'active_asking_price'
    ? 'Based on comparable asking prices, not completed sales.'
    : 'Based on verified completed or auction-final prices.';

  function profile(name, estimate, method) {
    return {
      name,
      available: true,
      estimate,
      currency,
      sampleSize: values.length,
      condition,
      confidence,
      evidenceType,
      method,
      estimatedSellingTime: SELLING_TIME_UNAVAILABLE,
      reason: askingNote,
    };
  }

  return {
    quickSell: profile('Quick Sell', low, evidenceType === 'active_asking_price' ? 'lowest_comparable_asking' : 'lowest_comparable_sale'),
    fairMarket: profile('Fair Market', mid, evidenceType === 'active_asking_price' ? 'median_comparable_asking' : 'median_comparable_sale'),
    patientSeller: profile('Patient Seller', high, evidenceType === 'active_asking_price' ? 'highest_comparable_asking' : 'highest_comparable_sale'),
  };
}

module.exports = {
  buildValuationProfiles,
  conditionKey,
  SELLING_TIME_UNAVAILABLE,
};
