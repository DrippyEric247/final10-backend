/**
 * Savvy Scout Market Discovery V0.1 — fixture-backed proof tests.
 * Live providers are not called. Fixture rows are rejected unless a test provider opts in.
 */

const fs = require('fs');
const path = require('path');
const { normalizeQuery, offersShareComparisonFrame } = require('../services/savvyMarket/queryNormalizer');
const { createMemoryMarketStore } = require('../services/savvyMarket/memoryMarketStore');
const { searchMarket } = require('../services/savvyMarket/marketSearchService');
const { runDueRefreshes } = require('../services/savvyMarket/researchScheduler');
const { resolveLiveProvider } = require('../services/savvyMarket/webResearchProvider');
const { parseRobotsAllows, fetchPageIfAllowed } = require('../services/savvyMarket/sourceAccess');
const { getMarketForecast } = require('../services/savvyMarket/forecastingService');
const {
  clearSavvyMarketDiscoveryRuntimeOverride,
  isSavvyMarketDiscoveryEnabled,
  setSavvyMarketDiscoveryRuntimeEnabled,
} = require('../config/savvyMarketDiscoveryConfig');
const { previousYearSnapshot } = require('../services/savvyMarket/marketHistoryService');

function hit(partial) {
  return {
    testFixture: true,
    providerId: 'ebay_browse',
    currency: 'USD',
    condition: 'New',
    seller: 'fixture-seller',
    evidenceType: 'listing_price',
    retentionStatus: 'permitted_api_display',
    observedAt: '2026-11-22T12:00:00.000Z',
    ...partial,
  };
}

const MICROPHONE_ROWS = [
  hit({
    title: 'Shure SM7B Dynamic Vocal Microphone',
    price: 399,
    sourceUrl: 'https://www.ebay.com/itm/111',
    seller: 'proaudio',
  }),
  hit({
    title: 'Shure SM7B Cardioid Dynamic Microphone',
    price: 379,
    sourceUrl: 'https://www.ebay.com/itm/112',
    seller: 'studiohub',
  }),
  hit({
    title: 'Shure SM7B Dynamic Microphone',
    price: 349,
    sourceUrl: 'https://www.ebay.com/itm/113',
    condition: 'Used',
    seller: 'micshop',
  }),
  hit({
    title: 'Rode PodMic Dynamic Podcasting Microphone',
    price: 99,
    sourceUrl: 'https://www.ebay.com/itm/114',
    seller: 'rodestore',
  }),
  hit({
    title: 'Elgato Wave 3 USB Condenser Microphone',
    price: 149,
    sourceUrl: 'https://www.ebay.com/itm/116',
  }),
  hit({
    title: 'HyperX SoloCast USB Gaming Microphone',
    price: 69,
    sourceUrl: 'https://www.ebay.com/itm/117',
  }),
  hit({
    title: 'Fifine K669 USB Gaming Microphone',
    price: 45,
    sourceUrl: 'https://www.ebay.com/itm/118',
  }),
  hit({
    title: 'Shure SM7B Shock Mount',
    price: 39,
    sourceUrl: 'https://www.ebay.com/itm/115',
    seller: 'parts',
  }),
];

const VEHICLE_ROWS = [
  hit({
    title: '2018 BMW M760i xDrive Sedan',
    price: 42000,
    condition: 'Used',
    sourceUrl: 'https://www.ebay.com/itm/201',
  }),
  hit({
    title: '2018 BMW M760i Sedan',
    price: 45000,
    condition: 'Used',
    sourceUrl: 'https://www.ebay.com/itm/202',
  }),
  hit({
    title: '2018 BMW 740i Sedan',
    price: 28000,
    condition: 'Used',
    sourceUrl: 'https://www.ebay.com/itm/203',
  }),
];

function fixtureProvider(rows, categories) {
  return {
    id: 'fixture',
    configured: true,
    live: false,
    testOnly: true,
    supports: (category) => categories.includes(category),
    unsupportedMessage: () => 'Research provider not configured',
    async search() {
      return rows;
    },
  };
}

function deps(store, provider, extra = {}) {
  return {
    store,
    provider,
    isEnabled: () => true,
    runInline: true,
    allowFixtures: true,
    workerRunning: true,
    limits: {
      freshnessMs: 7 * 24 * 60 * 60 * 1000,
      jobTimeoutMs: 5000,
      maxAttempts: 2,
      sourceBudget: 2,
      maxResultsPerSearch: 10,
      maxCompetitors: 5,
      maxAccessories: 3,
      minComparableSample: 2,
      schedulerBatch: 5,
    },
    ...extra,
  };
}

describe('Savvy Scout Market Discovery V0.1', () => {
  const envSnapshot = {};

  beforeEach(() => {
    ['SAVVY_MARKET_DISCOVERY_ENABLED', 'EBAY_CLIENT_ID', 'EBAY_CLIENT_SECRET', 'BESTBUY_API_KEY', 'BBY_API_KEY', 'BEST_BUY_API_KEY', 'SAVVY_MARKET_BRAVE_API_KEY', 'SAVVY_MARKET_RESEARCH_PROVIDER', 'NODE_ENV', 'BETA_MODE'].forEach((key) => {
      envSnapshot[key] = process.env[key];
    });
    clearSavvyMarketDiscoveryRuntimeOverride();
  });

  afterEach(() => {
    Object.entries(envSnapshot).forEach(([key, value]) => {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    });
    clearSavvyMarketDiscoveryRuntimeOverride();
  });

  test('1. Shure SM7B on an empty store creates evidence and a completed job', async () => {
    const store = createMemoryMarketStore();
    const result = await searchMarket(
      { query: 'Shure SM7B microphone' },
      deps(store, fixtureProvider(MICROPHONE_ROWS, ['microphone', 'vehicle']))
    );
    expect(result.body.cache).toBe('miss');
    expect(result.body.job.status).toBe('completed');
    expect(result.body.uiStatus).toBe('Comparison ready');
    expect(result.body.comparison.entity.canonicalName.toLowerCase()).toContain('sm7b');
    expect(result.body.comparison.offers.length).toBeGreaterThan(0);
    expect(result.body.comparison.offers.every((offer) => offer.sourceUrl.startsWith('https://'))).toBe(true);
    expect(result.body.comparison.offers.every((offer) => offer.offerType !== 'transaction')).toBe(true);
    expect(result.body.comparison.accessories.length).toBeGreaterThan(0);
    expect(result.body.comparison.valuation.available).toBe(true);
    expect(result.body.comparison.forecast.available).toBe(false);
    const counts = await store.counts();
    expect(counts.entities).toBeGreaterThan(0);
    expect(counts.snapshots).toBe(1);
  });

  test('2. a second search reuses the saved record', async () => {
    const store = createMemoryMarketStore();
    const provider = fixtureProvider(MICROPHONE_ROWS, ['microphone']);
    let calls = 0;
    const counting = {
      ...provider,
      async search() {
        calls += 1;
        return MICROPHONE_ROWS;
      },
    };
    await searchMarket({ query: 'Shure SM7B microphone' }, deps(store, counting));
    const again = await searchMarket({ query: 'Shure SM7B microphone' }, deps(store, counting));
    expect(again.body.cache).toBe('hit');
    expect(again.body.job).toBeNull();
    expect(calls).toBeGreaterThan(0);
    const callsAfterFirst = calls;
    await searchMarket({ query: 'Shure SM7B microphone' }, deps(store, counting));
    expect(calls).toBe(callsAfterFirst);
    const jobs = await store.listJobs();
    expect(jobs.filter((job) => job.status === 'completed')).toHaveLength(1);
  });

  test('3. gaming microphone discovers alternatives without one blended value', async () => {
    const store = createMemoryMarketStore();
    const result = await searchMarket(
      { query: 'gaming microphone' },
      deps(store, fixtureProvider(MICROPHONE_ROWS, ['microphone']))
    );
    expect(result.body.job.status).toBe('completed');
    expect(result.body.comparison.competitors.length).toBeGreaterThanOrEqual(3);
    expect(result.body.comparison.competitors.length).toBeLessThanOrEqual(5);
    expect(result.body.comparison.valuation.available).toBe(false);
    expect(result.body.comparison.valuation.reason).toMatch(/Not enough comparable/);
  });

  test('4. 2018 BMW M760i stays separate from a different trim', async () => {
    const store = createMemoryMarketStore();
    const result = await searchMarket(
      { query: '2018 BMW M760i' },
      deps(store, fixtureProvider(VEHICLE_ROWS, ['vehicle']))
    );
    expect(result.body.comparison.entity.model).toBe('M760I');
    expect(result.body.comparison.entity.attributes.year).toBe(2018);
    expect(result.body.comparison.entity.attributes.trim).toBe('M760I');
    const otherTrim = result.body.comparison.competitors.find((row) => /740i/i.test(row.name));
    expect(otherTrim).toBeTruthy();
    expect(otherTrim.rationale).toMatch(/Different trim/);
    expect(result.body.comparison.offers.every((offer) => offer.price !== 28000)).toBe(true);
    expect(result.body.comparison.valuation.estimate).toBe(43500);
  });

  test('5. hotel comparisons require matching dates and do not invent rates', async () => {
    const missingDates = normalizeQuery('Hilton Midtown New York');
    expect(missingDates.comparisonBlocked).toBe(true);
    expect(missingDates.blockReason).toBe('travel_dates_required');
    const june = normalizeQuery('Hilton Midtown New York 2026-06-12 to 2026-06-14 2 guests');
    const july = normalizeQuery('Hilton Midtown New York 2026-07-12 to 2026-07-14 2 guests');
    expect(june.subjectKey).not.toBe(july.subjectKey);
    expect(offersShareComparisonFrame(june, july)).toBe(false);
    const store = createMemoryMarketStore();
    let called = false;
    const result = await searchMarket(
      { query: 'Hilton Midtown New York 2026-06-12 to 2026-06-14 2 guests' },
      deps(store, {
        configured: false,
        live: false,
        testOnly: false,
        supports: () => false,
        unsupportedMessage: () => 'Research provider not configured',
        async search() {
          called = true;
          return [];
        },
      })
    );
    expect(called).toBe(false);
    expect(result.body.outcome).toBe('provider_unconfigured');
    expect(result.body.message).toBe('Research provider not configured');
    expect((await store.counts()).entities).toBe(0);
    const blocked = await searchMarket(
      { query: 'Hilton Midtown New York' },
      deps(store, fixtureProvider(MICROPHONE_ROWS, ['microphone']))
    );
    expect(blocked.body.outcome).toBe('insufficient_data');
  });

  test('6. an unknown item is refused instead of invented', async () => {
    const store = createMemoryMarketStore();
    let called = false;
    const result = await searchMarket(
      { query: 'quantum waffle iron 9000' },
      deps(store, {
        configured: true,
        supports: () => true,
        async search() {
          called = true;
          return MICROPHONE_ROWS;
        },
      })
    );
    expect(result.body.outcome).toBe('unsupported_category');
    expect(called).toBe(false);
    expect((await store.counts()).entities).toBe(0);
    expect(normalizeQuery('mic').support).toBe('ambiguous');
    expect(normalizeQuery('usb mic').category).toBe('microphone');
  });

  test('7. the feature flag defaults off and existing search stays in place', () => {
    delete process.env.SAVVY_MARKET_DISCOVERY_ENABLED;
    clearSavvyMarketDiscoveryRuntimeOverride();
    expect(isSavvyMarketDiscoveryEnabled()).toBe(false);
    const searchUi = fs.readFileSync(
      path.join(__dirname, '../../client/src/components/search/GlobalSmartSearch.tsx'),
      'utf8'
    );
    expect(searchUi).toMatch(/commitQuery\(trimmed\)/);
    expect(searchUi).toMatch(/marketDiscoveryEnabled && marketDiscoveryQuery/);
    const route = fs.readFileSync(path.join(__dirname, '../routes/savvyMarketRoutes.js'), 'utf8');
    expect(route).toMatch(/market_discovery_disabled/);
    expect(route).toMatch(/router\.use\(auth\)/);
  });

  test('8. concurrent searches share one research job', async () => {
    const store = createMemoryMarketStore();
    const provider = fixtureProvider(MICROPHONE_ROWS, ['microphone']);
    const [first, second] = await Promise.all([
      searchMarket({ query: 'Shure SM7B microphone' }, deps(store, provider, { runInline: false })),
      searchMarket({ query: 'Shure SM7B microphone' }, deps(store, provider, { runInline: false })),
    ]);
    expect(first.body.job.id).toBe(second.body.job.id);
    const jobs = await store.listJobs();
    expect(jobs).toHaveLength(1);
  });

  test('9. a weekly refresh keeps the earlier snapshot', async () => {
    const store = createMemoryMarketStore();
    const provider = fixtureProvider(MICROPHONE_ROWS, ['microphone']);
    const first = await searchMarket({ query: 'Shure SM7B microphone' }, deps(store, provider));
    const entityId = first.body.comparison.entity.id;
    const before = await store.listSnapshots(entityId);
    expect(before).toHaveLength(1);
    const yearAgo = {
      ...before[0],
      id: 'snap_year_ago',
      estimate: 499,
      createdAt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString(),
    };
    await store.insertSnapshot(yearAgo);
    await store.setNextRefreshAt(entityId, new Date(Date.now() - 60 * 1000).toISOString());
    const refresh = await runDueRefreshes({
      store,
      provider,
      runInline: true,
      deps: { allowFixtures: true },
    });
    expect(refresh.started[0].created).toBe(true);
    const after = await store.listSnapshots(entityId);
    expect(after.map((row) => row.estimate)).toEqual(expect.arrayContaining([before[0].estimate, 499]));
    expect(after.length).toBeGreaterThanOrEqual(3);
    const history = previousYearSnapshot(after, new Date());
    expect(history.available).toBe(true);
    expect(history.snapshot.estimate).toBe(499);
    expect(getMarketForecast().prediction).toBeNull();
  });

  test('10. missing source credentials fabricate nothing', async () => {
    delete process.env.EBAY_CLIENT_ID;
    delete process.env.EBAY_CLIENT_SECRET;
    delete process.env.BESTBUY_API_KEY;
    delete process.env.BBY_API_KEY;
    delete process.env.BEST_BUY_API_KEY;
    delete process.env.SAVVY_MARKET_BRAVE_API_KEY;
    process.env.SAVVY_MARKET_RESEARCH_PROVIDER = 'auto';
    const provider = resolveLiveProvider();
    expect(provider.configured).toBe(false);
    expect(provider.testOnly).toBe(false);
    expect(provider.id).not.toBe('fixture');
    const store = createMemoryMarketStore();
    const result = await searchMarket({ query: 'Shure SM7B microphone' }, deps(store, provider));
    expect(result.body.message).toBe('Research provider not configured');
    expect(result.body.comparison).toBeNull();
    expect((await store.counts()).entities).toBe(0);
    expect((await store.counts()).offers).toBe(0);
  });

  test('robots and page fetch stay closed by default', async () => {
    expect(parseRobotsAllows('User-agent: *\nDisallow: /private\n', '/private/item')).toBe(false);
    expect(parseRobotsAllows('User-agent: *\nDisallow: /private\n', '/itm/1')).toBe(true);
    delete process.env.SAVVY_MARKET_PAGE_FETCH;
    const page = await fetchPageIfAllowed('https://www.google.com/search?q=sm7b');
    expect(page.fetched).toBe(false);
    expect(page.reason).toBe('page_fetch_disabled');
  });

  test('production admin flag override stays locked', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.BETA_MODE;
    expect(() => setSavvyMarketDiscoveryRuntimeEnabled(true)).toThrow(/beta/i);
  });
});
