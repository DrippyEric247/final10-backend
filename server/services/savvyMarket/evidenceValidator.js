/**
 * Accept only structured observations that name a source, a value, and a time.
 * An asking price is never stored as a verified sale.
 * Fixture rows are rejected outside an explicit test provider.
 */

const { isProduction } = require('../../config/envValidation');

const ALLOWED_RETENTION = new Set(['permitted_api_display']);

function classifyEvidence(hit) {
  const raw = String(hit.evidenceType || (hit.auctionOnly ? 'auction_bid' : 'listing_price'));
  if (raw === 'auction_final_sale' || hit.auctionFinal === true) {
    if (hit.auctionFinal !== true) return { error: 'auction_final_not_authorized' };
    return {
      evidenceType: 'auction_final_sale',
      offerType: 'transaction',
      metric: 'auction_final_price',
      listingStatus: 'ended_sold',
    };
  }
  if (raw === 'verified_completed_sale' || raw === 'sold_price' || hit.offerType === 'transaction') {
    if (hit.authorizedSale !== true) return { error: 'transaction_not_authorized' };
    return {
      evidenceType: 'verified_completed_sale',
      offerType: 'transaction',
      metric: 'completed_sale_price',
      listingStatus: 'ended_sold',
    };
  }
  if (raw === 'historical_observation' || hit.historical === true) {
    if (hit.historical !== true) return { error: 'historical_not_authorized' };
    return {
      evidenceType: 'historical_observation',
      offerType: hit.offerType === 'current_bid' ? 'current_bid' : 'asking',
      metric: 'historical_price',
      listingStatus: 'historical',
    };
  }
  if (raw === 'auction_bid' || hit.auctionOnly === true) {
    return {
      evidenceType: 'active_asking_price',
      offerType: 'current_bid',
      metric: 'current_bid',
      listingStatus: 'auction_open',
    };
  }
  if (raw === 'listing_price' || raw === 'retail_price' || raw === 'active_asking_price') {
    return {
      evidenceType: 'active_asking_price',
      offerType: 'asking',
      metric: 'asking_price',
      listingStatus: 'active',
    };
  }
  return { error: 'evidence_type' };
}

function validateMarketHit(hit, { allowFixtures = false } = {}) {
  const errors = [];
  if (!hit || typeof hit !== 'object') {
    return { ok: false, errors: ['empty'], observation: null };
  }
  if (hit.testFixture && (isProduction() || !allowFixtures)) {
    errors.push('fixture_not_permitted');
  }
  const sourceUrl = String(hit.sourceUrl || hit.url || '').trim();
  if (!/^https:\/\//i.test(sourceUrl)) errors.push('source_url');
  const providerId = String(hit.providerId || '').trim();
  if (!providerId || providerId === 'fixture') {
    if (!(allowFixtures && hit.testFixture)) errors.push('provider');
  }
  const price = Number(hit.price);
  if (!Number.isFinite(price) || price <= 0) errors.push('price');
  const currency = String(hit.currency || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) errors.push('currency');
  const title = String(hit.title || '').trim();
  if (title.length < 3) errors.push('title');
  const classified = classifyEvidence(hit);
  if (classified.error) errors.push(classified.error);
  const retentionStatus = hit.retentionStatus || 'permitted_api_display';
  if (!ALLOWED_RETENTION.has(retentionStatus)) errors.push('retention');
  const observedAt = hit.observedAt ? new Date(hit.observedAt) : new Date();
  if (Number.isNaN(observedAt.getTime())) errors.push('observed_at');

  if (errors.length) return { ok: false, errors, observation: null };

  const listingStatus = classified.listingStatus;
  return {
    ok: true,
    errors: [],
    observation: {
      title,
      seller: hit.seller ? String(hit.seller).slice(0, 120) : null,
      price,
      currency,
      condition: hit.condition ? String(hit.condition).slice(0, 80) : null,
      sourceUrl,
      providerId: providerId || 'fixture',
      observedAt,
      evidenceType: classified.evidenceType,
      verificationStatus: 'verified',
      retentionStatus,
      offerType: classified.offerType,
      metric: classified.metric,
      listingStatus,
      availability: hit.availability || listingStatus,
      fees: null,
      testFixture: Boolean(hit.testFixture),
      provenance: {
        providerId: providerId || 'fixture',
        sourceUrl,
        observedAt: observedAt.toISOString(),
        listingStatus,
        condition: hit.condition ? String(hit.condition).slice(0, 80) : null,
        evidenceType: classified.evidenceType,
      },
    },
  };
}

module.exports = {
  validateMarketHit,
  classifyEvidence,
};
