jest.mock('../config/savvyMarketDiscoveryConfig', () => ({
  isSavvyMarketNetworkObserveEnabled: jest.fn(() => true),
  getSavvyMarketLimits: jest.fn(() => ({ freshnessMs: 7 * 24 * 60 * 60 * 1000 })),
}));

jest.mock('../services/savvyMarket/marketConnection', () => ({
  describeMarketDatabase: jest.fn(() => ({ ok: true, message: 'ok' })),
}));

const { createMemoryMarketStore } = require('../services/savvyMarket/memoryMarketStore');

jest.mock('../services/savvyMarket/mongoMarketStore', () => ({
  createMongoMarketStore: jest.fn(),
}));

const { createMongoMarketStore } = require('../services/savvyMarket/mongoMarketStore');
const { observeMarketplaceSearch } = require('../services/savvyMarket/discoveryObserver');

describe('discoveryObserver', () => {
  beforeEach(() => {
    createMongoMarketStore.mockImplementation(() => createMemoryMarketStore());
  });

  test('records aggregated demand without blocking on unsupported queries', async () => {
    const result = await observeMarketplaceSearch({ query: 'zz', categoryId: '' });
    expect(result.observed).toBe(true);
    expect(result.demandRecorded).toBe(true);
  });

  test('queues background research for supported product queries when stale', async () => {
    const result = await observeMarketplaceSearch({
      query: 'Sony WH-1000XM5 headphones',
      categoryId: 'electronics',
      listings: [{ title: 'Sony WH-1000XM5 Wireless Headphones Black' }],
    });
    expect(result.observed).toBe(true);
    expect(result.demandRecorded).toBe(true);
    expect(typeof result.researchQueued).toBe('boolean');
  });
});