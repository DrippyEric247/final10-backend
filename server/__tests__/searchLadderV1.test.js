const fs = require('fs');
const path = require('path');
const { isStockXCustomerFacingEnabled, isStockXIntegrationEnabled } = require('../config/stockxConfig');
const {
  peekLiveScanBudget,
  recordLiveScanSuccess,
  resetMarketplaceScanBucketsForTests,
} = require('../middleware/marketplaceScanLimiter');

describe('Search Ladder V1 server guards', () => {
  const prevBeta = process.env.BETA_MODE;

  beforeEach(() => {
    resetMarketplaceScanBucketsForTests();
    process.env.BETA_MODE = 'true';
  });

  afterEach(() => {
    resetMarketplaceScanBucketsForTests();
    if (prevBeta === undefined) delete process.env.BETA_MODE;
    else process.env.BETA_MODE = prevBeta;
  });

  test('eBay search accepts hunt accounting params without changing honesty failures', () => {
    const src = fs.readFileSync(path.join(__dirname, '../routes/ebay.js'), 'utf8');
    expect(src).toMatch(/huntId/);
    expect(src).toMatch(/ladderStage/);
    expect(src).toMatch(/MARKETPLACE_TEMPORARILY_LIMITED/);
    expect(src).toMatch(/withoutSyntheticListings/);
  });

  test('restricted StockX access stays founder-only', () => {
    expect(isStockXCustomerFacingEnabled()).toBe(false);
    expect(isStockXIntegrationEnabled()).toBe(false);
    const stockxRoutes = fs.readFileSync(path.join(__dirname, '../routes/stockxRoutes.js'), 'utf8');
    expect(stockxRoutes).toMatch(/founderOnly/);
  });

  test('invalid hunt ids cannot collapse unrelated searches into one scan', () => {
    const req = { ip: '4.4.4.4', user: { _id: 'u4' }, query: { huntId: 'no' } };
    recordLiveScanSuccess(req, { liveExternal: true, mock: false, itemCount: 2 });
    recordLiveScanSuccess(req, { liveExternal: true, mock: false, itemCount: 2 });
    expect(peekLiveScanBudget(req).count).toBe(2);
  });
});
