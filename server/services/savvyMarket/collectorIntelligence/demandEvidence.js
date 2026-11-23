/**
 * Accept collector-demand evidence only when the source supplied it.
 * Missing sales, watches, bids, and scarcity stay unavailable.
 * This module does not estimate a sold price from asking prices.
 */

const { MIN_SEARCH_DEMAND, MIN_SOLD_SAMPLE, SIGNAL_KINDS } = require('./constants');

function finiteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function httpsUrl(value) {
  return /^https:\/\//i.test(String(value || '').trim());
}

function cleanProvider(value) {
  const providerId = String(value || '').trim();
  return providerId || null;
}

function observedTime(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function unavailable(kind, reason) {
  return {
    kind,
    status: 'unavailable',
    value: null,
    reason,
    sourceUrl: null,
    providerId: null,
  };
}

function classifyDemandSignal(raw, { allowFixtures = false } = {}) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, signal: unavailable('unknown', 'empty_signal') };
  }
  const kind = String(raw.kind || '').trim();
  if (!SIGNAL_KINDS.includes(kind)) {
    return { ok: false, signal: unavailable(kind || 'unknown', 'unknown_kind') };
  }
  if (raw.userId || raw.user_id || raw.email) {
    return { ok: false, signal: unavailable(kind, 'personal_data_not_stored') };
  }
  if (raw.testFixture && !allowFixtures) {
    return { ok: false, signal: unavailable(kind, 'fixture_not_permitted') };
  }
  if (String(raw.status || '').toLowerCase() === 'estimate') {
    return {
      ok: true,
      signal: {
        kind,
        status: 'estimate',
        value: null,
        reason: 'caller_labeled_estimate_withheld',
        sourceUrl: httpsUrl(raw.sourceUrl) ? String(raw.sourceUrl) : null,
        providerId: cleanProvider(raw.providerId),
        observedAt: observedTime(raw.observedAt),
        note: 'Estimates are not used as verified demand or sold prices.',
      },
    };
  }

  if (kind === 'aggregated_search') {
    const count = finiteNumber(raw.aggregateCount);
    const providerId = cleanProvider(raw.providerId);
    if (count == null || count < 0 || providerId !== 'savvy_market_search_demand') {
      return { ok: false, signal: unavailable(kind, 'search_demand_not_from_aggregate_store') };
    }
    const history = Array.isArray(raw.history)
      ? raw.history
          .map((point) => ({
            aggregateCount: finiteNumber(point.aggregateCount),
            observedAt: observedTime(point.observedAt),
          }))
          .filter((point) => point.aggregateCount != null && point.observedAt)
      : [];
    return {
      ok: true,
      signal: {
        kind,
        status: 'verified',
        value: count,
        aggregateCount: count,
        history,
        providerId,
        sourceUrl: null,
        observedAt: observedTime(raw.observedAt),
        privacy: 'aggregate_only',
        reason: null,
      },
    };
  }

  if (kind === 'sold_comparable' || kind === 'asking_price' || kind === 'price_history') {
    const price = finiteNumber(raw.price ?? raw.value);
    const providerId = cleanProvider(raw.providerId);
    const observedAt = observedTime(raw.observedAt);
    const sourceUrl = httpsUrl(raw.sourceUrl) ? String(raw.sourceUrl).trim() : null;
    if (price == null || price <= 0 || !providerId || !observedAt || !sourceUrl) {
      return { ok: false, signal: unavailable(kind, 'price_evidence_incomplete') };
    }
    if (kind === 'sold_comparable' && raw.evidenceType && raw.evidenceType !== 'sold_price') {
      return { ok: false, signal: unavailable(kind, 'not_a_sold_price') };
    }
    return {
      ok: true,
      signal: {
        kind,
        status: 'verified',
        value: price,
        price,
        currency: String(raw.currency || 'USD').toUpperCase(),
        providerId,
        sourceUrl,
        observedAt,
        condition: raw.condition ? String(raw.condition).slice(0, 80) : null,
        testFixture: Boolean(raw.testFixture),
        reason: null,
      },
    };
  }

  if (kind === 'watch_activity' || kind === 'bid_activity') {
    if (raw.count == null || raw.observed !== true) {
      return { ok: false, signal: unavailable(kind, 'activity_not_observed') };
    }
    const count = finiteNumber(raw.count);
    const providerId = cleanProvider(raw.providerId);
    if (count == null || count < 0 || !providerId) {
      return { ok: false, signal: unavailable(kind, 'activity_not_observed') };
    }
    return {
      ok: true,
      signal: {
        kind,
        status: 'verified',
        value: count,
        count,
        providerId,
        sourceUrl: httpsUrl(raw.sourceUrl) ? String(raw.sourceUrl).trim() : null,
        observedAt: observedTime(raw.observedAt),
        reason: null,
      },
    };
  }

  if (kind === 'public_discussion') {
    const sourceUrl = httpsUrl(raw.sourceUrl) ? String(raw.sourceUrl).trim() : null;
    const providerId = cleanProvider(raw.providerId);
    const observedAt = observedTime(raw.observedAt);
    if (!sourceUrl || !providerId || !observedAt) {
      return { ok: false, signal: unavailable(kind, 'discussion_citation_missing') };
    }
    return {
      ok: true,
      signal: {
        kind,
        status: 'verified',
        value: finiteNumber(raw.count),
        title: raw.title ? String(raw.title).slice(0, 160) : null,
        providerId,
        sourceUrl,
        observedAt,
        reason: null,
      },
    };
  }

  const population = finiteNumber(raw.population ?? raw.printRun);
  const sourceUrl = httpsUrl(raw.sourceUrl) ? String(raw.sourceUrl).trim() : null;
  const providerId = cleanProvider(raw.providerId);
  const observedAt = observedTime(raw.observedAt);
  if (population == null || population < 0 || !sourceUrl || !providerId || !observedAt) {
    return { ok: false, signal: unavailable(kind, 'scarcity_not_sourced') };
  }
  return {
    ok: true,
    signal: {
      kind,
      status: 'verified',
      value: population,
      population,
      statement: raw.statement ? String(raw.statement).slice(0, 180) : null,
      providerId,
      sourceUrl,
      observedAt,
      reason: null,
    },
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

function interestTrend(searchSignal) {
  const history = searchSignal?.history || [];
  if (history.length < 2) {
    return { trend: 'unknown', basis: 'single_or_missing_aggregate_snapshot' };
  }
  const ordered = [...history].sort((a, b) => new Date(a.observedAt) - new Date(b.observedAt));
  const first = ordered[0].aggregateCount;
  const last = ordered[ordered.length - 1].aggregateCount;
  if (last >= first + 2) {
    return { trend: 'rising', basis: 'verified_aggregate_search_counts' };
  }
  if (last + 2 <= first) {
    return { trend: 'falling', basis: 'verified_aggregate_search_counts' };
  }
  return { trend: 'steady', basis: 'verified_aggregate_search_counts' };
}

function summarizeEvidence(rawSignals, options = {}) {
  const classified = (rawSignals || []).map((raw) => classifyDemandSignal(raw, options));
  const verified = [];
  const estimates = [];
  const unavailableSignals = [];
  for (const row of classified) {
    if (!row.ok || row.signal.status === 'unavailable') unavailableSignals.push(row.signal);
    else if (row.signal.status === 'estimate') estimates.push(row.signal);
    else verified.push(row.signal);
  }

  const sold = verified.filter((signal) => signal.kind === 'sold_comparable');
  const asking = verified.filter((signal) => signal.kind === 'asking_price');
  const search = verified
    .filter((signal) => signal.kind === 'aggregated_search')
    .sort((a, b) => b.aggregateCount - a.aggregateCount)[0] || null;
  const watches = verified.find((signal) => signal.kind === 'watch_activity') || null;
  const bids = verified.find((signal) => signal.kind === 'bid_activity') || null;
  const discussions = verified.filter((signal) => signal.kind === 'public_discussion');
  const scarcity = verified.find((signal) => signal.kind === 'scarcity') || null;
  const history = verified
    .filter((signal) => signal.kind === 'price_history' || signal.kind === 'sold_comparable')
    .map((signal) => ({
      observedAt: signal.observedAt,
      price: signal.price,
      kind: signal.kind,
      sourceUrl: signal.sourceUrl,
      status: 'verified',
    }))
    .sort((a, b) => new Date(a.observedAt) - new Date(b.observedAt));

  const soldPrices = sold.map((signal) => signal.price);
  const soldSampleSize = soldPrices.length;
  const searchCount = search ? search.aggregateCount : null;
  const hasVerifiedCollectorDemand = Boolean(
    (searchCount != null && searchCount >= MIN_SEARCH_DEMAND) ||
      soldSampleSize >= MIN_SOLD_SAMPLE ||
      discussions.length > 0
  );

  const missingKinds = SIGNAL_KINDS.filter((kind) => !verified.some((signal) => signal.kind === kind));

  return {
    verified,
    estimates,
    unavailable: unavailableSignals,
    missingKinds,
    soldMedian: soldSampleSize ? Math.round(median(soldPrices) * 100) / 100 : null,
    soldSampleSize,
    soldCurrency: sold[0]?.currency || null,
    askingMedian: asking.length ? Math.round(median(asking.map((signal) => signal.price)) * 100) / 100 : null,
    askingSampleSize: asking.length,
    searchDemandCount: searchCount,
    searchHistory: search?.history || [],
    watchCount: watches ? watches.count : null,
    bidCount: bids ? bids.count : null,
    bidObserved: Boolean(bids),
    discussionCount: discussions.length,
    discussions: discussions.map((signal) => ({
      title: signal.title,
      sourceUrl: signal.sourceUrl,
      providerId: signal.providerId,
      observedAt: signal.observedAt,
    })),
    scarcity: scarcity
      ? {
          population: scarcity.population,
          statement: scarcity.statement,
          sourceUrl: scarcity.sourceUrl,
          providerId: scarcity.providerId,
          status: 'verified',
        }
      : { status: 'unavailable', population: null, reason: 'no_sourced_population_or_print_run' },
    priceHistory: history,
    interest: interestTrend(search),
    hasVerifiedCollectorDemand,
    soldComparablesVerified: soldSampleSize >= MIN_SOLD_SAMPLE,
    lastVerifiedAt: verified
      .map((signal) => signal.observedAt)
      .filter(Boolean)
      .sort()
      .slice(-1)[0] || null,
  };
}

module.exports = {
  classifyDemandSignal,
  summarizeEvidence,
  interestTrend,
};
