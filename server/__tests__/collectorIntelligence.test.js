/**
 * Collector Intelligence V1.
 * Fixture rows stay labeled as mock evidence. No live provider is called.
 */

const fs = require('fs');
const path = require('path');
const { identifyCollectible } = require('../services/savvyMarket/collectorIntelligence/productIdentity');
const { classifyDemandSignal, summarizeEvidence } = require('../services/savvyMarket/collectorIntelligence/demandEvidence');
const { discoverCollectorMoves } = require('../services/savvyMarket/collectorIntelligence/collectorDiscoveryService');
const { IDENTITY_FIXTURES, sampleCandidates } = require('../services/savvyMarket/collectorIntelligence/sampleEvidence');
const { createMemoryMarketStore } = require('../services/savvyMarket/memoryMarketStore');
const { validateMarketHit } = require('../services/savvyMarket/evidenceValidator');
const { DISCOVERY_MODES } = require('../services/savvyMarket/collectorIntelligence/constants');
const { assertCollectorRecordWritable } = require('../services/savvyMarket/collectorIntelligence/collectorRecordGuard');

const NOW = '2026-11-22T15:00:00.000Z';

function byId(result, id) {
  return [...result.recommendations, ...result.heldBack].find((item) => item.listing.id === id);
}

describe('Collector Intelligence V1', () => {
  test('identifies exact collectibles and leaves category keywords generic', () => {
    for (const fixture of IDENTITY_FIXTURES) {
      const identity = identifyCollectible(fixture.title);
      expect(identity.category).toBe(fixture.category);
      expect(identity.specificity).toBe(fixture.specificity);
    }
    const card = identifyCollectible('PSA 10 Pokemon Charizard Base Set 4/102 Unlimited Holo');
    expect(card.model).toBe('Charizard');
    expect(card.identifiers).toContain('4/102');
    expect(card.edition).toBe('Unlimited');
    expect(card.condition).toBe('PSA 10');
  });

  test('keeps verified demand separate from missing sales and invented scarcity', () => {
    const verified = classifyDemandSignal({
      kind: 'aggregated_search',
      aggregateCount: 6,
      providerId: 'savvy_market_search_demand',
      observedAt: NOW,
    });
    expect(verified.signal.status).toBe('verified');
    expect(verified.signal.privacy).toBe('aggregate_only');

    const personal = classifyDemandSignal({
      kind: 'aggregated_search',
      aggregateCount: 6,
      providerId: 'savvy_market_search_demand',
      userId: 'user-1',
    });
    expect(personal.ok).toBe(false);

    const fixtureSold = classifyDemandSignal(
      {
        kind: 'sold_comparable',
        evidenceType: 'sold_price',
        price: 100,
        sourceUrl: 'https://example.test/sold/1',
        providerId: 'mock_sold_feed',
        observedAt: NOW,
        testFixture: true,
      },
      { allowFixtures: false }
    );
    expect(fixtureSold.signal.status).toBe('unavailable');
    expect(fixtureSold.signal.value).toBeNull();

    const incompleteSold = classifyDemandSignal({
      kind: 'sold_comparable',
      price: 100,
      providerId: 'sold_feed',
    });
    expect(incompleteSold.signal.status).toBe('unavailable');
    expect(incompleteSold.signal.value).toBeNull();

    const missingBid = classifyDemandSignal({ kind: 'bid_activity', providerId: 'ebay_browse' });
    expect(missingBid.signal.reason).toBe('activity_not_observed');

    const observedZero = classifyDemandSignal({
      kind: 'bid_activity',
      count: 0,
      observed: true,
      providerId: 'ebay_browse',
      observedAt: NOW,
    });
    expect(observedZero.signal.status).toBe('verified');
    expect(observedZero.signal.count).toBe(0);

    const summary = summarizeEvidence([
      { kind: 'asking_price', price: 25, sourceUrl: 'https://example.test/ask/1', providerId: 'ebay_browse', observedAt: NOW },
      { kind: 'scarcity', statement: 'rare', population: null },
    ]);
    expect(summary.soldMedian).toBeNull();
    expect(summary.askingMedian).toBe(25);
    expect(summary.soldComparablesVerified).toBe(false);
    expect(summary.scarcity.status).toBe('unavailable');
    expect(summary.interest.trend).toBe('unknown');
    expect(summary.hasVerifiedCollectorDemand).toBe(false);
  });

  test('does not let the market-value validator treat a sold price as an asking observation', () => {
    const result = validateMarketHit({
      title: 'PSA 10 Pokemon Charizard Base Set 4/102 Unlimited Holo',
      price: 4000,
      currency: 'USD',
      sourceUrl: 'https://example.test/sold/1',
      providerId: 'mock_sold_feed',
      evidenceType: 'sold_price',
      offerType: 'transaction',
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('transaction_not_authorized');
  });

  test('dedupes the same listing and ranks evidence ahead of a low price', async () => {
    const store = createMemoryMarketStore();
    const result = await discoverCollectorMoves(
      { mode: 'personalized_collector_finds', candidates: sampleCandidates(), now: NOW },
      { store, allowFixtures: true }
    );

    expect(result.liveMarketDiscovery).toBe(false);
    expect(result.evidenceOrigin).toBe('mock_fixture');
    expect(result.recommendations.every((item) => item.liveMarketDiscovery === false)).toBe(true);
    expect(result.disclaimer).toMatch(/not a live market discovery/i);

    const charizardIds = [...result.recommendations, ...result.heldBack].filter((item) =>
      String(item.listing.title).includes('Charizard')
    );
    expect(charizardIds).toHaveLength(1);
    const charizard = charizardIds[0];
    expect(charizard.highConfidenceBestMove).toBe(true);
    expect(charizard.comparableSales.basis).toBe('verified_sold');
    expect(charizard.comparableSales.sampleSize).toBe(2);
    expect(charizard.listing.totalCost).toBe(4214);

    const pallet = byId(result, 'mock-pallet');
    const jordan = byId(result, 'mock-jordan');
    expect(pallet.recommendation).toBe('held_back');
    expect(pallet.highConfidenceBestMove).toBe(false);
    expect(jordan.recommendation).toBe('held_back');
    expect(jordan.blocks).toContain('seller_trust');
    expect(jordan.confidence).not.toBe('high');

    const records = await store.listCollectorRecords();
    expect(records.length).toBe(result.recommendations.length);
    expect(records.every((row) => row.liveMarketDiscovery === false)).toBe(true);
  });

  test('holds a wholesale lot unless demand, sold comps, and trust all pass', async () => {
    const result = await discoverCollectorMoves(
      { mode: 'undervalued_collectibles', candidates: sampleCandidates(), now: NOW },
      { allowFixtures: true }
    );
    const mixed = byId(result, 'mock-pallet');
    const trout = byId(result, 'mock-trout-lot');
    expect(mixed.wholesaleLot || mixed.identity.specificity === 'generic').toBe(true);
    expect(mixed.recommendation).toBe('held_back');
    expect(trout.wholesaleLot).toBe(true);
    expect(trout.highConfidenceBestMove).toBe(true);
    expect(result.recommendations.map((item) => item.listing.id)).toEqual(
      expect.arrayContaining(['mock-charizard', 'mock-mario', 'mock-trout-lot'])
    );
    expect(result.recommendations.map((item) => item.listing.id)).not.toContain('mock-pallet');
  });

  test('missing shipping, sold comps, or mode matches do not fall back to cheap inventory', async () => {
    const ranked = await discoverCollectorMoves(
      { mode: 'personalized_collector_finds', candidates: sampleCandidates(), now: NOW },
      { allowFixtures: true }
    );
    const rolex = byId(ranked, 'mock-rolex');
    const emerging = byId(ranked, 'mock-nwc');
    expect(rolex.highConfidenceBestMove).toBe(false);
    expect(rolex.blocks).toContain('purchase_cost_incomplete');
    expect(rolex.comparableSales.median).toBe(13350);
    expect(emerging.comparableSales.available).toBe(false);
    expect(emerging.recommendation).not.toBe('best_move');

    const undervalued = await discoverCollectorMoves(
      { mode: 'undervalued_collectibles', candidates: sampleCandidates(), now: NOW },
      { allowFixtures: true }
    );
    expect(undervalued.recommendations.every((item) => item.listing.price > 19)).toBe(true);
    expect(undervalued.recommendations.map((item) => item.listing.id)).not.toContain('mock-rolex');

    const empty = await discoverCollectorMoves(
      {
        mode: 'low_competition_auctions',
        candidates: sampleCandidates().filter((item) => item.listing.id !== 'mock-mario'),
        now: NOW,
      },
      { allowFixtures: true }
    );
    expect(empty.recommendations).toEqual([]);
    expect(empty.fallback.applied).toBe('no_substitution');

    const disconnected = await discoverCollectorMoves({ mode: 'trending_collector_hunts' }, { allowFixtures: false });
    expect(disconnected.recommendations).toEqual([]);
    expect(disconnected.liveMarketDiscovery).toBe(false);
    expect(disconnected.sourcesNeeded.neededBeforeLiveDiscovery.map((item) => item.id)).toContain('completed_sales');
  });

  test('discovery modes and preferences stay inside their evidence', async () => {
    const trending = await discoverCollectorMoves(
      { mode: 'trending_collector_hunts', candidates: sampleCandidates(), now: NOW },
      { allowFixtures: true }
    );
    expect(trending.recommendations.every((item) => item.demand.interest.trend === 'rising')).toBe(true);
    expect(trending.recommendations.map((item) => item.listing.id)).not.toContain('mock-jordan');

    const auctions = await discoverCollectorMoves(
      { mode: 'low_competition_auctions', candidates: sampleCandidates(), now: NOW },
      { allowFixtures: true }
    );
    expect(auctions.recommendations.map((item) => item.listing.id)).toEqual(['mock-mario']);

    const emerging = await discoverCollectorMoves(
      { mode: 'emerging_collector_markets', candidates: sampleCandidates(), now: NOW },
      { allowFixtures: true }
    );
    expect(emerging.recommendations.map((item) => item.listing.id)).toEqual(['mock-nwc']);
    expect(emerging.recommendations[0].confidence).not.toBe('high');

    const personalized = await discoverCollectorMoves(
      {
        mode: 'personalized_collector_finds',
        preferences: { categories: ['trading_cards'] },
        candidates: sampleCandidates(),
        now: NOW,
      },
      { allowFixtures: true }
    );
    const outside = personalized.recommendations.filter((item) => item.outsideStatedInterests);
    expect(personalized.recommendations[0].identity.category).toBe('trading_cards');
    expect(outside.length).toBeLessThanOrEqual(2);
    expect(outside.every((item) => item.confidence === 'high' || item.confidence === 'medium')).toBe(true);
    expect(DISCOVERY_MODES).toHaveLength(5);
  });

  test('store search demand can verify interest without a user id', async () => {
    const store = createMemoryMarketStore();
    await store.recordDemand({
      subjectKey: 'pokemon|charizard',
      normalizedSubject: 'pokemon charizard base set',
      category: 'trading_cards',
      locale: 'en-US',
      now: '2026-11-01T15:00:00.000Z',
    });
    await store.recordDemand({
      subjectKey: 'pokemon|charizard',
      normalizedSubject: 'pokemon charizard base set',
      category: 'trading_cards',
      locale: 'en-US',
      now: NOW,
    });
    const rows = await store.listDemand();
    expect(rows[0].aggregateCount).toBe(2);
    expect(rows[0].userId).toBeUndefined();

    const lone = sampleCandidates().find((item) => item.listing.id === 'mock-nwc');
    const withoutSearch = {
      ...lone,
      signals: lone.signals.filter((signal) => signal.kind !== 'aggregated_search'),
    };
    const result = await discoverCollectorMoves(
      { mode: 'emerging_collector_markets', candidates: [withoutSearch], now: NOW },
      { store, allowFixtures: true }
    );
    expect(result.recommendations[0].demand.discussionCount).toBe(1);
    expect(JSON.stringify(result.recommendations[0].record)).not.toMatch(/userId/);
  });

  test('blocks fixture records from the market database and keeps the public route off fixtures', async () => {
    expect(() =>
      assertCollectorRecordWritable(
        { identityKey: 'card|charizard', evidenceOrigin: 'mock_fixture', liveMarketDiscovery: false },
        'mongo'
      )
    ).toThrow(/market database/);

    const labeled = assertCollectorRecordWritable(
      { identityKey: 'card|charizard', evidenceOrigin: 'supplied_evidence', liveMarketDiscovery: false },
      'mongo'
    );
    expect(labeled.liveMarketDiscovery).toBe(false);
    expect(() =>
      assertCollectorRecordWritable(
        { identityKey: 'card|charizard', evidenceOrigin: 'supplied_evidence', liveMarketDiscovery: true },
        'memory'
      )
    ).toThrow(/live market discoveries/);

    let writes = 0;
    const blocked = await discoverCollectorMoves(
      { candidates: sampleCandidates(), now: NOW },
      {
        allowFixtures: true,
        store: {
          kind: 'mongo',
          async saveCollectorRecord() {
            writes += 1;
          },
        },
      }
    );
    expect(blocked.success).toBe(false);
    expect(blocked.code).toBe('MOCK_COLLECTOR_RECORD_BLOCKED');
    expect(blocked.recommendations).toEqual([]);
    expect(writes).toBe(0);

    const route = fs.readFileSync(path.join(__dirname, '../routes/savvyMarketRoutes.js'), 'utf8');
    const discoverAt = route.indexOf("router.post('/collector/discover'");
    const adminAt = route.indexOf("router.use('/admin', requireAdminAccess()");
    const sampleAt = route.indexOf("router.get('/admin/collector/sample'");
    expect(discoverAt).toBeGreaterThan(route.indexOf('router.use(auth)'));
    expect(route.slice(discoverAt, discoverAt + 500)).toContain('allowFixtures: false');
    expect(route.slice(discoverAt, discoverAt + 500)).not.toContain('now:');
    expect(adminAt).toBeGreaterThan(0);
    expect(sampleAt).toBeGreaterThan(adminAt);
    expect(route.slice(sampleAt, sampleAt + 500)).toContain('createMemoryMarketStore()');
    expect(route.slice(sampleAt, sampleAt + 700)).toContain('allowFixtures: true');
  });
});
