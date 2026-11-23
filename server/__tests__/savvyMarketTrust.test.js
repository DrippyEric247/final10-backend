/**
 * Savvy Market Intelligence Network V1 trust checks.
 * These tests do not call live providers or the hosted production API.
 */

const net = require('net');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const { normalizeQuery } = require('../services/savvyMarket/queryNormalizer');
const { createMemoryMarketStore } = require('../services/savvyMarket/memoryMarketStore');
const { createResearchQueue } = require('../services/savvyMarket/researchQueue');
const { validateMarketHit } = require('../services/savvyMarket/evidenceValidator');
const { estimateMarketValue } = require('../services/savvyMarket/marketValueEstimator');
const { extractListingIdentity } = require('../services/savvyMarket/listingIdentity');
const { searchMarket } = require('../services/savvyMarket/marketSearchService');
const {
  describeMarketDatabase,
  marketDatabaseGuard,
  getRegisteredMarketModels,
  resetMarketConnectionForTests,
} = require('../services/savvyMarket/marketConnection');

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

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    const done = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(800);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
  });
}

describe('Savvy Market Intelligence Network V1', () => {
  const envSnapshot = {};

  beforeEach(() => {
    ['SAVVY_MARKET_MONGODB_URI', 'MONGODB_URI'].forEach((key) => {
      envSnapshot[key] = process.env[key];
    });
  });

  afterEach(async () => {
    resetMarketConnectionForTests();
    Object.entries(envSnapshot).forEach(([key, value]) => {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    });
  });

  test('database isolation refuses a missing or shared connection and does not register market models on the app connection', async () => {
    delete process.env.SAVVY_MARKET_MONGODB_URI;
    require('../models/MarketEntity');
    require('../models/MarketOffer');
    expect(mongoose.modelNames().filter((name) => name.startsWith('Market'))).toEqual([]);
    expect(describeMarketDatabase().code).toBe('MARKET_DB_MISSING');

    const res = mockRes();
    let continued = false;
    marketDatabaseGuard({}, res, () => {
      continued = true;
    });
    expect(continued).toBe(false);
    expect(res.statusCode).toBe(503);
    expect(res.body.code).toBe('MARKET_DB_MISSING');

    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/final10';
    process.env.SAVVY_MARKET_MONGODB_URI = 'mongodb://127.0.0.1:27017/final10';
    expect(describeMarketDatabase().code).toBe('MARKET_DB_NOT_ISOLATED');
    process.env.SAVVY_MARKET_MONGODB_URI = 'mongodb://127.0.0.1:27017/admin';
    expect(describeMarketDatabase().code).toBe('MARKET_DB_NOT_ISOLATED');
    process.env.MONGODB_URI = 'mongodb+srv://beta-user:pw@cluster.mongodb.net/final10';
    process.env.SAVVY_MARKET_MONGODB_URI = 'mongodb+srv://market-user:pw@cluster.mongodb.net/final10';
    expect(describeMarketDatabase().code).toBe('MARKET_DB_NOT_ISOLATED');
    process.env.SAVVY_MARKET_MONGODB_URI = 'mongodb+srv://market-user:pw@cluster.mongodb.net/savvy_market_beta';
    expect(describeMarketDatabase().ok).toBe(true);
    expect(describeMarketDatabase().databaseName).toBe('savvy_market_beta');

    process.env.SAVVY_MARKET_MONGODB_URI = 'mongodb://127.0.0.1:27017/savvy_market_poc';
    const configured = describeMarketDatabase();
    expect(configured.ok).toBe(true);
    expect(configured.databaseName).toBe('savvy_market_poc');

    if (!(await portOpen(27017))) return;

    process.env.SAVVY_MARKET_MONGODB_URI = 'mongodb://127.0.0.1:27017/savvy_market_v1_isolation';
    const models = await getRegisteredMarketModels();
    expect(Object.keys(models)).toEqual(expect.arrayContaining(['MarketEntity', 'MarketOffer', 'MarketObservation']));
    expect(Object.keys(models)).not.toContain('User');
    expect(models.MarketEntity.db.name).toBe('savvy_market_v1_isolation');
    expect(mongoose.connection.name || '').not.toBe('savvy_market_v1_isolation');
    await models.MarketEntity.createIndexes();
    const collections = await models.MarketEntity.db.db.listCollections().toArray();
    const names = collections.map((row) => row.name);
    expect(names.some((name) => name === 'users' || name === 'auctions' || name === 'alerts')).toBe(false);
    expect(names.every((name) => name.toLowerCase().startsWith('market'))).toBe(true);
    await models.MarketEntity.db.dropDatabase();
    await models.MarketEntity.db.close();
  });

  test('identity matching rejects title fragments and keeps a validated brand and model', () => {
    expect(extractListingIdentity('sm7b sm7b').valid).toBe(false);
    expect(extractListingIdentity('lightly sm7db').valid).toBe(false);
    expect(extractListingIdentity('cable for SM7B').valid).toBe(false);

    const product = extractListingIdentity('Shure SM7B Dynamic Vocal Microphone');
    expect(product.valid).toBe(true);
    expect(product.brand).toBe('shure');
    expect(product.model).toBe('SM7B');
    expect(product.category).toBe('microphone');
    expect(product.role).toBe('product');

    const accessory = extractListingIdentity('Shure SM7B Shock Mount');
    expect(accessory.valid).toBe(true);
    expect(accessory.role).toBe('accessory');
    expect(accessory.canonicalKey).not.toBe(product.canonicalKey);
  });

  test('repeated searches reuse the canonical entity and snapshots stay append-only', async () => {
    const store = createMemoryMarketStore();
    const first = await store.upsertEntity({
      canonicalKey: 'microphone|US|shure|SM7B',
      canonicalName: 'shure SM7B microphone',
      category: 'microphone',
      brand: 'shure',
      model: 'SM7B',
      region: 'US',
      currency: 'USD',
    });
    const second = await store.upsertEntity({
      canonicalKey: 'microphone|US|shure|SM7B',
      canonicalName: 'shure SM7B',
      category: 'microphone',
      brand: 'shure',
      model: 'SM7B',
      region: 'US',
      currency: 'USD',
    });
    expect(second.id).toBe(first.id);
    const early = await store.insertSnapshot({
      entityId: first.id,
      estimate: 389,
      currency: 'USD',
      method: 'median_comparable_asking',
      offerType: 'asking',
      sampleSize: 2,
      createdAt: '2026-11-01T00:00:00.000Z',
    });
    const later = await store.insertSnapshot({
      entityId: first.id,
      estimate: 399,
      currency: 'USD',
      method: 'median_comparable_asking',
      offerType: 'asking',
      sampleSize: 3,
      createdAt: '2026-11-22T00:00:00.000Z',
    });
    const history = await store.listSnapshots(first.id);
    expect(history.map((row) => row.id)).toEqual([early.id, later.id]);
    expect(history[0].estimate).toBe(389);
  });

  test('evidence classification never labels an asking price as a verified sale', () => {
    const asking = validateMarketHit(hit({
      title: 'Shure SM7B Dynamic Vocal Microphone',
      price: 399,
      sourceUrl: 'https://www.ebay.com/itm/111',
    }), { allowFixtures: true });
    expect(asking.ok).toBe(true);
    expect(asking.observation.evidenceType).toBe('active_asking_price');
    expect(asking.observation.listingStatus).toBe('active');
    expect(asking.observation.provenance.sourceUrl).toMatch(/^https:\/\//);

    const openAuction = validateMarketHit(hit({
      title: 'Shure SM7B Dynamic Vocal Microphone',
      price: 250,
      sourceUrl: 'https://www.ebay.com/itm/112',
      auctionOnly: true,
      evidenceType: 'auction_bid',
    }), { allowFixtures: true });
    expect(openAuction.observation.evidenceType).toBe('active_asking_price');
    expect(openAuction.observation.listingStatus).toBe('auction_open');
    expect(openAuction.observation.evidenceType).not.toBe('auction_final_sale');

    const unlabeledSale = validateMarketHit(hit({
      title: 'Shure SM7B Dynamic Vocal Microphone',
      price: 360,
      sourceUrl: 'https://www.ebay.com/itm/113',
      evidenceType: 'sold_price',
    }), { allowFixtures: true });
    expect(unlabeledSale.ok).toBe(false);

    const authorizedSale = validateMarketHit(hit({
      title: 'Shure SM7B Dynamic Vocal Microphone',
      price: 360,
      sourceUrl: 'https://www.ebay.com/itm/114',
      evidenceType: 'verified_completed_sale',
      authorizedSale: true,
    }), { allowFixtures: true });
    expect(authorizedSale.observation.evidenceType).toBe('verified_completed_sale');
    expect(authorizedSale.observation.listingStatus).toBe('ended_sold');
  });

  test('three valuations stay withheld without enough comparable evidence', () => {
    const identity = { model: 'SM7B', region: 'US', attributes: {} };
    const one = estimateMarketValue([
      {
        verificationStatus: 'verified',
        evidenceType: 'active_asking_price',
        offerType: 'asking',
        metric: 'asking_price',
        listingStatus: 'active',
        value: 399,
        currency: 'USD',
        condition: 'New',
        observedAt: '2026-11-22T12:00:00.000Z',
      },
    ], identity, { minComparableSample: 2 });
    expect(one.available).toBe(false);
    expect(one.profiles.quickSell.available).toBe(false);
    expect(one.profiles.fairMarket.estimate).toBeNull();
    expect(one.profiles.patientSeller.estimatedSellingTime.available).toBe(false);

    const three = estimateMarketValue([
      { verificationStatus: 'verified', evidenceType: 'active_asking_price', offerType: 'asking', metric: 'asking_price', listingStatus: 'active', value: 349, currency: 'USD', condition: 'New', observedAt: '2026-11-20T12:00:00.000Z' },
      { verificationStatus: 'verified', evidenceType: 'active_asking_price', offerType: 'asking', metric: 'asking_price', listingStatus: 'active', value: 399, currency: 'USD', condition: 'New', observedAt: '2026-11-21T12:00:00.000Z' },
      { verificationStatus: 'verified', evidenceType: 'active_asking_price', offerType: 'asking', metric: 'asking_price', listingStatus: 'active', value: 429, currency: 'USD', condition: 'New', observedAt: '2026-11-22T12:00:00.000Z' },
      { verificationStatus: 'verified', evidenceType: 'active_asking_price', offerType: 'current_bid', metric: 'current_bid', listingStatus: 'auction_open', value: 50, currency: 'USD', condition: 'New', observedAt: '2026-11-22T12:00:00.000Z' },
    ], identity, { minComparableSample: 2 });
    expect(three.profiles.quickSell.estimate).toBe(349);
    expect(three.profiles.fairMarket.estimate).toBe(399);
    expect(three.profiles.patientSeller.estimate).toBe(429);
    expect(three.profiles.fairMarket.evidenceType).toBe('active_asking_price');
    expect(three.profiles.fairMarket.sampleSize).toBe(3);
    expect(three.profiles.fairMarket.condition).toBe('new');
    expect(three.profiles.fairMarket.confidence).toBe('limited');
    expect(three.transactionPricesIncluded).toBe(false);
    expect(three.estimatedSellingTime.available).toBe(false);
  });

  test('the research worker processes a queued job and does not save fragment competitors', async () => {
    const store = createMemoryMarketStore();
    const normalized = normalizeQuery('Shure SM7B microphone');
    const created = await store.createJob({
      subjectKey: normalized.subjectKey,
      normalizedQuery: normalized,
      trigger: 'search',
    });
    const rows = [
      hit({ title: 'Shure SM7B Dynamic Vocal Microphone', price: 399, sourceUrl: 'https://www.ebay.com/itm/301' }),
      hit({ title: 'Shure SM7B Cardioid Dynamic Microphone', price: 379, sourceUrl: 'https://www.ebay.com/itm/302' }),
      hit({ title: 'sm7b sm7b', price: 10, sourceUrl: 'https://www.ebay.com/itm/303' }),
      hit({ title: 'lightly sm7db', price: 12, sourceUrl: 'https://www.ebay.com/itm/304' }),
      hit({ title: 'Rode PodMic Dynamic Podcasting Microphone', price: 99, sourceUrl: 'https://www.ebay.com/itm/305' }),
    ];
    const queue = createResearchQueue({
      store,
      allowFixtures: true,
      limits: {
        freshnessMs: 7 * 24 * 60 * 60 * 1000,
        jobTimeoutMs: 5000,
        maxAttempts: 2,
        sourceBudget: 1,
        maxResultsPerSearch: 10,
        maxCompetitors: 5,
        maxAccessories: 3,
        minComparableSample: 2,
      },
      getProvider: () => ({
        id: 'fixture',
        configured: true,
        live: false,
        testOnly: true,
        supports: () => true,
        async search() {
          return rows;
        },
      }),
    });
    queue.start();
    const finished = await new Promise((resolve, reject) => {
      const started = Date.now();
      const timer = setInterval(async () => {
        const job = await store.getJob(created.job.id);
        if (job && (job.status === 'completed' || job.status === 'unavailable' || job.status === 'failed')) {
          clearInterval(timer);
          queue.stop();
          resolve(job);
        } else if (Date.now() - started > 5000) {
          clearInterval(timer);
          queue.stop();
          reject(new Error('worker did not finish'));
        }
      }, 100);
    });
    expect(finished.status).toBe('completed');
    expect(await store.findEntityByKey('microphone|related|sm7b sm7b|US')).toBeNull();
    expect(await store.findEntityByKey('microphone|related|lightly sm7db|US')).toBeNull();
    const competitor = await store.findEntityByKey('microphone|US|rode|PODMIC|product');
    expect(competitor).toBeTruthy();
    expect(competitor.brand).toBe('rode');
    expect(competitor.model).toBe('PODMIC');

    const again = await searchMarket({ query: 'Shure SM7B microphone' }, {
      store,
      provider: { configured: true, live: false, testOnly: true, supports: () => true, async search() { return rows; } },
      isEnabled: () => true,
      runInline: true,
      allowFixtures: true,
      workerRunning: true,
    });
    expect(again.body.cache).toBe('hit');
  });

  test('market search routes require authentication before they read the market database', async () => {
    const res = mockRes();
    await auth(
      { header: () => undefined, originalUrl: '/api/savvy-market/search', method: 'POST' },
      res,
      () => {
        throw new Error('anonymous request should stop');
      }
    );
    expect(res.statusCode).toBe(401);
    expect(res.body.code).toBe('NO_TOKEN');
  });
});
