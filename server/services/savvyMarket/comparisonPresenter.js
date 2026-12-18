const { getMarketForecast } = require('./forecastingService');
const { previousYearSnapshot, changeOverTwelveMonths } = require('./marketHistoryService');
const { UI_STATUS } = require('./constants');

function ageLabel(iso, now = new Date()) {
  if (!iso) return null;
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / (24 * 60 * 60 * 1000));
  if (!Number.isFinite(days) || days < 0) return null;
  if (days === 0) return 'Last verified today';
  if (days === 1) return 'Last verified 1 day ago';
  return `Last verified ${days} days ago`;
}

function offerView(offer) {
  return {
    id: offer.id,
    seller: offer.seller,
    price: offer.price,
    currency: offer.currency,
    condition: offer.condition,
    offerType: offer.offerType,
    evidenceType: offer.evidenceType,
    verificationStatus: offer.verificationStatus,
    sourceUrl: offer.sourceUrl,
    providerId: offer.providerId,
    observedAt: offer.observedAt,
    lastVerifiedAt: offer.lastVerifiedAt || offer.observedAt,
    listingStatus: offer.listingStatus || null,
    provenance: offer.provenance || null,
  };
}

async function buildComparison(store, entity, { stale = false, now = new Date() } = {}) {
  if (!entity) return null;
  const offers = await store.listOffers(entity.id);
  const relationships = await store.listRelationships(entity.id);
  const snapshots = await store.listSnapshots(entity.id);
  const observations = await store.listObservations(entity.id);
  const latest = [...snapshots].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;
  const history = previousYearSnapshot(snapshots, now);
  const change = changeOverTwelveMonths(latest?.estimate, history);
  const verifiedOffers = offers.filter((row) => row.verificationStatus === 'verified');
  const dates = verifiedOffers.map((row) => row.observedAt).filter(Boolean).sort();

  const competitors = [];
  const accessories = [];
  for (const rel of relationships) {
    const related = await store.getEntity(rel.relatedEntityId);
    if (!related?.brand || !related?.model) continue;
    const relatedOffers = await store.listOffers(rel.relatedEntityId);
    const card = {
      relationshipType: rel.relationshipType,
      rationale: rel.rationale,
      evidenceIds: rel.evidenceIds,
      name: related?.canonicalName || 'Related listing',
      offers: relatedOffers.map(offerView),
    };
    if (rel.relationshipType === 'related_accessory') accessories.push(card);
    else competitors.push(card);
  }

  return {
    entity: {
      id: entity.id,
      canonicalName: entity.canonicalName,
      category: entity.category,
      industry: entity.industry,
      brand: entity.brand,
      model: entity.model,
      attributes: entity.attributes,
      region: entity.region,
      currency: entity.currency,
      benefits: entity.benefits || [],
      benefitNote: (entity.benefits || []).length
        ? null
        : 'No source-backed benefit statements were published by the provider.',
      tracked: Boolean(entity.tracked),
      lastVerifiedAt: entity.lastVerifiedAt,
      nextRefreshAt: entity.nextRefreshAt,
      ageLabel: ageLabel(entity.lastVerifiedAt, now),
      stale,
    },
    offers: verifiedOffers.map(offerView),
    competitors,
    accessories,
    valuation: latest
      ? {
          available: true,
          label: latest.offerType === 'asking' || String(latest.method || '').includes('asking')
            ? 'Provisional asking-price benchmarks'
            : 'Verified sale benchmarks',
          estimate: latest.estimate,
          lowerBound: latest.lowerBound,
          upperBound: latest.upperBound,
          currency: latest.currency,
          method: latest.method,
          dataQuality: latest.dataQuality,
          sampleSize: latest.sampleSize,
          offerType: latest.offerType,
          observedFrom: latest.observedFrom,
          observedTo: latest.observedTo,
          profiles: latest.profiles || null,
          estimatedSellingTime: latest.profiles?.fairMarket?.estimatedSellingTime || {
            available: false,
            reason: 'Not enough evidence to estimate selling time',
          },
          explanation: latest.profiles?.fairMarket?.reason
            || 'Median of verified asking prices for the same normalized model, condition, region, and offer type. Listing prices are not treated as completed sales.',
        }
      : {
          available: false,
          label: 'Current estimated market value',
          reason: 'Not enough comparable observations',
          profiles: null,
          estimatedSellingTime: { available: false, reason: 'Not enough evidence to estimate selling time' },
        },
    previousYear: history.available
      ? {
          available: true,
          label: history.label,
          estimate: history.snapshot.estimate,
          currency: history.snapshot.currency,
          createdAt: history.snapshot.createdAt,
        }
      : { available: false, label: 'Not enough historical data' },
    changeOver12Months: change,
    forecast: getMarketForecast(),
    evidence: {
      count: observations.length,
      sourceCount: new Set(verifiedOffers.map((row) => row.sourceUrl)).size,
      from: dates[0] || null,
      to: dates[dates.length - 1] || null,
      standard: 'Savvy Evidence Standard: every price is tied to a source URL, provider, timestamp, listing status, condition, and provenance. An asking price is never labeled as a verified sale. Unsupported guesses are omitted.',
    },
  };
}

function emptyStatus(message, extra = {}) {
  return {
    uiStatus: UI_STATUS.unavailable,
    message,
    comparison: null,
    ...extra,
  };
}

module.exports = {
  buildComparison,
  ageLabel,
  emptyStatus,
};
