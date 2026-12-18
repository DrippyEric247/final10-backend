/**
 * Collector Intelligence discovery entry point.
 * V1 never marks a result as a live market discovery. Fixture rows are used
 * only when a caller explicitly allows them, which the public route does not.
 */

const { identifyCollectible } = require('./productIdentity');
const { rankCollectorMoves } = require('./rankCollectorMoves');
const { applyDiscoveryMode } = require('./discoveryModes');
const { sampleCandidates } = require('./sampleEvidence');
const { describeSourceGaps } = require('./sourceGaps');
const { DISCOVERY_MODES } = require('./constants');
const { assertCollectorRecordWritable } = require('./collectorRecordGuard');

const DISCLAIMER =
  'Sample or supplied evidence only. This is not a live market discovery.';

function demandSignalFromStore(row, identity) {
  const subject = String(row.normalizedSubject || '').toLowerCase();
  const tokens = [identity.brand, identity.model]
    .filter(Boolean)
    .map((part) => String(part).toLowerCase())
    .filter((part) => part.length > 2);
  if (!tokens.length || !tokens.every((token) => subject.includes(token))) return null;
  return {
    kind: 'aggregated_search',
    aggregateCount: row.aggregateCount,
    providerId: 'savvy_market_search_demand',
    observedAt: row.lastSearchedAt,
    privacy: 'aggregate_only',
  };
}

async function loadStoreDemand(store) {
  if (!store || typeof store.listDemand !== 'function') return [];
  const rows = await store.listDemand();
  return Array.isArray(rows) ? rows : [];
}

function attachStoreDemand(candidate, demandRows) {
  const identity = candidate.identity || identifyCollectible(candidate.listing?.title);
  const extra = demandRows
    .map((row) => demandSignalFromStore(row, identity))
    .filter(Boolean);
  return {
    ...candidate,
    identity,
    signals: [...(candidate.signals || []), ...extra],
  };
}

async function persistRecords(store, recommendations) {
  if (!store || typeof store.saveCollectorRecord !== 'function') return;
  for (const item of recommendations) {
    const writable = assertCollectorRecordWritable(item.record, store.kind || 'mongo');
    await store.saveCollectorRecord(writable);
  }
}

async function discoverCollectorMoves(input = {}, deps = {}) {
  const mode = DISCOVERY_MODES.includes(input.mode) ? input.mode : 'personalized_collector_finds';
  const allowFixtures = deps.allowFixtures === true;
  const now = input.now || new Date().toISOString();
  if (allowFixtures && deps.store && deps.store.kind && deps.store.kind !== 'memory') {
    return {
      success: false,
      code: 'MOCK_COLLECTOR_RECORD_BLOCKED',
      liveMarketDiscovery: false,
      evidenceOrigin: 'mock_fixture',
      disclaimer: 'Fixture collector evidence cannot be written to the market database.',
      mode,
      recommendations: [],
      heldBack: [],
      fallback: null,
      sourcesNeeded: describeSourceGaps(),
    };
  }
  let evidenceOrigin = 'supplied_evidence';
  let candidates = Array.isArray(input.candidates) ? input.candidates : null;

  if (!candidates || candidates.length === 0) {
    if (!allowFixtures) {
      return {
        success: true,
        liveMarketDiscovery: false,
        evidenceOrigin: 'none',
        disclaimer: 'No permitted sold-comps provider is connected. Mock examples are not returned on this path.',
        mode,
        recommendations: [],
        heldBack: [],
        fallback: {
          applied: 'no_substitution',
          reason: 'Collector discovery has no verified evidence to rank. Low-priced listings were not used as a fallback.',
        },
        sourcesNeeded: describeSourceGaps(),
      };
    }
    candidates = sampleCandidates();
    evidenceOrigin = 'mock_fixture';
  }

  if (candidates.some((candidate) => candidate.evidenceOrigin === 'mock_fixture')) {
    evidenceOrigin = 'mock_fixture';
  }

  const demandRows = await loadStoreDemand(deps.store);
  const prepared = candidates.map((candidate) =>
    attachStoreDemand(
      {
        ...candidate,
        evidenceOrigin: candidate.evidenceOrigin || evidenceOrigin,
      },
      demandRows
    )
  );
  const ranked = rankCollectorMoves(prepared, { now, allowFixtures });
  const viewed = applyDiscoveryMode(ranked, { mode, preferences: input.preferences });
  const recommendations = viewed.recommendations.map((item) => ({
    ...item,
    liveMarketDiscovery: false,
    evidenceOrigin: item.evidenceOrigin || evidenceOrigin,
    disclaimer: DISCLAIMER,
  }));
  await persistRecords(deps.store, recommendations);

  return {
    success: true,
    liveMarketDiscovery: false,
    evidenceOrigin,
    disclaimer: DISCLAIMER,
    mode,
    recommendations,
    heldBack: viewed.heldBack.map((item) => ({
      ...item,
      liveMarketDiscovery: false,
      disclaimer: DISCLAIMER,
    })),
    fallback: viewed.fallback,
    sourcesNeeded: describeSourceGaps(),
  };
}

module.exports = {
  discoverCollectorMoves,
  DISCLAIMER,
};
