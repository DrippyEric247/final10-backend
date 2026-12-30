const { pathToFileURL } = require('url');
const path = require('path');
const { parseMarketPayload, resolveMarketAmounts } = require('../lib/stockxMarketParse');
const { isStockXCustomerFacingEnabled, isStockXIntegrationEnabled } = require('../config/stockxConfig');

function loadCore() {
  const modulePath = path.join(__dirname, '../../packages/savvy-core/src/marketplaceIntelligence/index.js');
  return import(pathToFileURL(modulePath).href);
}

describe('Savvy Core StockX Live Market Intelligence V1', () => {
  test('keeps customer-facing StockX disabled', () => {
    expect(isStockXCustomerFacingEnabled()).toBe(false);
    expect(isStockXIntegrationEnabled()).toBe(false);
  });

  test('extracts style ID and size from a genuine sneaker title', async () => {
    const core = await loadCore();
    const identity = core.extractListingIdentity({
      title: 'Nike Dunk Low Retro White Black Panda DD1391-100 Size 10',
      condition: 'New with box',
    });
    expect(identity.styleId).toBe('DD1391-100');
    expect(identity.normalizedSize).toBe('10');
    expect(core.rejectReasonForListing(identity)).toBeNull();
  });

  test('rejects accessories, replicas, and incomplete products', async () => {
    const core = await loadCore();
    expect(core.rejectReasonForListing(core.extractListingIdentity({ title: 'Jordan 1 replacement laces only' }))).toBe('accessory_excluded');
    expect(core.rejectReasonForListing(core.extractListingIdentity({ title: 'Jordan 1 replica unauthorized' }))).toBe('replica_excluded');
    expect(core.rejectReasonForListing(core.extractListingIdentity({ title: 'PlayStation 5 for parts not working' }))).toBe('incomplete_or_parts_excluded');
  });

  test('matches exact style IDs and refuses uncertain products', async () => {
    const core = await loadCore();
    const identity = core.extractListingIdentity({ title: 'Air Jordan 1 Retro High OG DZ5485-612 Size 9' });
    const exact = core.pickBestProduct(identity, [
      { productId: 'p1', title: 'Jordan 1 Retro High OG Chicago Lost and Found', brand: 'Jordan', styleId: 'DZ5485-612' },
      { productId: 'p2', title: 'Jordan 1 Retro High OG Shadow', brand: 'Jordan', styleId: '555088-035' },
    ]);
    expect(exact.matched).toBe(true);
    expect(exact.product.productId).toBe('p1');
    expect(exact.confidence).toBe('high');

    const uncertain = core.pickBestProduct(
      core.extractListingIdentity({ title: 'Black sneakers size 10' }),
      [
        { productId: 'a', title: 'Nike Dunk Low Black', brand: 'Nike', styleId: 'DD1391-100' },
        { productId: 'b', title: 'Adidas Samba Black', brand: 'Adidas', styleId: 'B75806' },
      ]
    );
    expect(uncertain.matched).toBe(false);
    expect(uncertain.reason).toBe('uncertain_match');
  });

  test('requires an exact size when multiple variants exist', async () => {
    const core = await loadCore();
    const identity = core.extractListingIdentity({ title: 'Nike Dunk Low Panda DD1391-100 Size 10' });
    const matched = core.pickVariant(identity, [
      { variantId: 'v9', variantValue: '9' },
      { variantId: 'v10', variantValue: '10' },
    ]);
    expect(matched.matched).toBe(true);
    expect(matched.variant.variantId).toBe('v10');

    const missing = core.pickVariant(
      core.extractListingIdentity({ title: 'Nike Dunk Low Panda DD1391-100' }),
      [
        { variantId: 'v9', variantValue: '9' },
        { variantId: 'v10', variantValue: '10' },
      ]
    );
    expect(missing.matched).toBe(false);
    expect(missing.reason).toBe('size_required');
  });

  test('parses nested StockX market amounts without treating them as sales', () => {
    const nested = resolveMarketAmounts({
      standardMarketData: { lowestAsk: '210', highestBidAmount: '180', sellFaster: '205', earnMore: '215' },
    });
    expect(nested.amounts.lowestAskAmount).toBe('210');
    expect(nested.amounts.highestBidAmount).toBe('180');

    const parsed = parseMarketPayload({
      productId: 'p1',
      variantId: 'v10',
      currencyCode: 'USD',
      standardMarketData: { lowestAsk: '210', highestBidAmount: '180', sellFaster: '205', earnMore: '215' },
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.lowestAskAmount).toBe('210');
    expect(parsed.highestBidAmount).toBe('180');
  });

  test('calculates acquisition, gross spread, and net only with fee and shipping evidence', async () => {
    const core = await loadCore();
    const complete = core.buildResaleSpread({
      listing: { price: 150, shippingCost: 10, currency: 'USD' },
      market: { highestBidAmount: 190, lowestAskAmount: 220, sellFasterAmount: 215, earnMoreAmount: 225, currencyCode: 'USD' },
    });
    expect(complete.acquisition.total).toBe(160);
    expect(complete.quickResale.grossSpread).toBe(30);
    expect(complete.longerTermResale.grossSpread).toBe(60);
    expect(complete.quickResale.estimatedNetProfit).toBe(11.95);
    expect(complete.longerTermResale.estimatedNetProfit).toBe(39.1);
    expect(complete.quickResale.guaranteed).toBe(false);
    expect(complete.bidsAreNotSales).toBe(true);

    const partial = core.buildResaleSpread({
      listing: { price: 150 },
      market: { highestBidAmount: 190, lowestAskAmount: 220 },
    });
    expect(partial.quickResale.estimatedNetProfit).toBeNull();
    expect(partial.missing).toEqual(expect.arrayContaining(['eBay shipping']));
  });

  test('prevents duplicate in-flight marketplace intelligence requests', async () => {
    const core = await loadCore();
    const cache = core.createIntelligenceCache({ ttlMs: 1000 });
    let calls = 0;
    const factory = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { ok: true };
    };
    const [a, b] = await Promise.all([cache.remember('k', factory), cache.remember('k', factory)]);
    expect(calls).toBe(1);
    expect(a.value.ok).toBe(true);
    expect(b.duplicatePrevented).toBe(true);
    const cached = await cache.remember('k', factory);
    expect(cached.cacheHit).toBe(true);
    expect(calls).toBe(1);
  });
});
