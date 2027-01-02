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
      listing: { price: 150, shippingCost: 10, currency: 'USD', condition: 'New with box' },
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

  test('extracts men and half sizes and refuses ambiguous multi-size titles', async () => {
    const core = await loadCore();
    expect(core.extractListingIdentity({ title: "Air Jordan 4 Cool Grey 308497-007 Men's US 10" }).normalizedSize).toBe('10');
    expect(core.extractListingIdentity({ title: "Nike Dunk Low DD1391-100 Men's 6.5" }).normalizedSize).toBe('6.5');
    const london = core.extractListingIdentity({ title: 'Air Jordan 4 London IV6048-001 Men Size' });
    expect(london.styleId).toBe('IV6048-001');
    expect(london.normalizedSize).toBeNull();
    expect(london.brand).toBe('Jordan');
    expect(london.model).toBe('Air Jordan 4');
    const ranged = core.extractListingIdentity({ title: "Adidas Samba US Men's Size 7-12" });
    expect(ranged.sizeAmbiguous).toBe(true);
    expect(ranged.normalizedSize).toBeNull();
    const dual = core.extractListingIdentity({ title: 'Nike Dunk Low Mens 6 Womens 7.5' });
    expect(dual.sizeAmbiguous).toBe(true);
    expect(core.pickVariant(ranged, [{ variantId: 'v7', variantValue: '7' }, { variantId: 'v8', variantValue: '8' }]).matched).toBe(false);
  });

  test('uses item specifics for size and does not attach another size quote', async () => {
    const core = await loadCore();
    const identity = core.extractListingIdentity({
      title: 'Air Jordan 4 London IV6048-001 Men Size',
      aspects: [{ name: 'US Shoe Size', value: '10.5' }],
    });
    expect(identity.normalizedSize).toBe('10.5');
    expect(identity.sizeSource).toBe('ebay_item_specifics');
    const matched = core.pickVariant(identity, [
      { variantId: 'v10', variantValue: '10' },
      { variantId: 'v105', variantValue: '10.5' },
    ]);
    expect(matched.variant.variantId).toBe('v105');
    const mismatch = core.pickVariant(identity, [{ variantId: 'v9', variantValue: '9' }]);
    expect(mismatch.matched).toBe(false);
    expect(mismatch.reason).toBe('size_mismatch');
  });

  test('suppresses actionable net estimates for pre-owned and auction bids', async () => {
    const core = await loadCore();
    const market = { highestBidAmount: 190, lowestAskAmount: 220, currencyCode: 'USD' };
    const preowned = core.buildResaleSpread({
      listing: { price: 150, shippingCost: 10, currency: 'USD', condition: 'Pre-owned' },
      market,
    });
    expect(preowned.hypothetical).toBe(true);
    expect(preowned.quickResale.estimatedNetProfit).toBeNull();
    expect(preowned.quickResale.grossSpread).toBeNull();

    const auction = core.buildResaleSpread({
      listing: { price: 150, shippingCost: 10, currency: 'USD', condition: 'New with box', isAuction: true, isCurrentBid: true },
      market,
    });
    expect(auction.auctionBidOnly).toBe(true);
    expect(auction.quickResale.estimatedNetProfit).toBeNull();
    expect(auction.missing).toEqual(expect.arrayContaining(['final auction acquisition cost']));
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

  test('normalizes Dior style IDs, aliases, and High versus Low', async () => {
    const core = await loadCore();
    expect(core.extractStyleId('CN8607 002 Air Jordan 1 Dior')).toBe('CN8607-002');
    expect(core.extractStyleId('MPN CN8607002')).toBe('CN8607-002');
    expect(core.extractListingIdentity({ title: 'DIOR x NIKE AIR JORDAN 1 RE HI OG Sneakers White' }).silhouette).toBe('high');
    expect(core.extractListingIdentity({ title: 'Air Dior Jordan 1 Low EU 43' }).silhouette).toBe('low');

    const high = core.extractListingIdentity({
      title: 'Jordan 1 High x Dior - Size 9',
      brand: 'Dior',
      condition: 'Pre-owned - Good',
    });
    expect(high.brand).toBe('Jordan');
    expect(high.collab).toBe('dior');
    const catalog = [
      { productId: 'high', title: 'Jordan 1 Retro High Dior', brand: 'Jordan', styleId: 'CN8607-002' },
      { productId: 'low', title: 'Jordan 1 Retro Low Dior', brand: 'Jordan', styleId: 'CN8608-002' },
      { productId: 'chicago', title: 'Jordan 1 Retro High OG Chicago Lost and Found', brand: 'Jordan', styleId: 'DZ5485-612' },
    ];
    const highMatch = core.pickBestProduct(high, catalog);
    expect(highMatch.matched).toBe(true);
    expect(highMatch.product.productId).toBe('high');

    const low = core.extractListingIdentity({ title: 'Air Dior Jordan 1 Low Size 10', brand: 'Dior' });
    const lowMatch = core.pickBestProduct(low, catalog);
    expect(lowMatch.matched).toBe(true);
    expect(lowMatch.product.productId).toBe('low');
    expect(core.pickBestProduct(high, [catalog[1]]).matched).toBe(false);
  });

  test('uses style code aspects and retries with normalized catalog queries', async () => {
    const core = await loadCore();
    const identity = core.extractListingIdentity({
      title: 'CN8607 002 Air Jordan 1 Dior',
      aspects: [
        { name: 'Style Code', value: 'CN8607 002' },
        { name: 'US Shoe Size', value: '11' },
        { name: 'Brand', value: 'Air Jordan' },
        { name: 'Model', value: 'Air Jordan 1 High' },
      ],
    });
    expect(identity.styleId).toBe('CN8607-002');
    expect(identity.normalizedSize).toBe('11');
    expect(identity.searchQueries[0]).toBe('CN8607-002');
    expect(identity.searchQueries).toEqual(expect.arrayContaining(['Jordan 1 high dior']));
    const matched = core.pickBestProduct(identity, [
      { productId: 'high', title: 'Jordan 1 Retro High Dior', brand: 'Jordan', styleId: 'CN8607-002' },
      { productId: 'low', title: 'Jordan 1 Retro Low Dior', brand: 'Jordan', styleId: 'CN8608-002' },
    ]);
    expect(matched.reason).toBe('style_id_exact');
  });

  test('refuses conflicting sizes, EU-only guesses, and non-footwear Dior merch', async () => {
    const core = await loadCore();
    const conflict = core.extractListingIdentity({
      title: 'Jordan 1 High x Dior - Size 9',
      aspects: [{ name: 'US Shoe Size', value: '8.5' }],
    });
    expect(conflict.sizeAmbiguous).toBe(true);
    expect(conflict.sizeReason).toBe('ambiguous_conflicting_size');
    expect(core.pickVariant(conflict, [{ variantId: 'v9', variantValue: '9' }, { variantId: 'v85', variantValue: '8.5' }]).matched).toBe(false);

    const euOnly = core.extractListingIdentity({ title: 'Dior x Air Jordan 1 Retro High OG - Size EUR 40' });
    expect(euOnly.normalizedSize).toBeNull();

    const youth = core.extractListingIdentity({ title: 'NIKE DIOR Air Jordan 1 Retro High CN8607-002 Luxury Sneaker Grey Sz 6.5Y' });
    expect(youth.sizeAmbiguous).toBe(false);
    expect(youth.normalizedSize).toBe('6.5');
    expect(youth.sizeSystem).toBe('youth');

    const deck = core.extractListingIdentity({ title: 'Jordan 1 dior X Steph morris deck Limited to 50 Rare Signed Complexland' });
    expect(core.rejectReasonForListing(deck)).toBe('accessory_excluded');
  });

  test('treats German new-with-box as comparable new and keeps pre-owned hypothetical', async () => {
    const core = await loadCore();
    expect(core.isComparableNewCondition('Neu mit Karton')).toBe(true);
    expect(core.isComparableNewCondition('New with tags')).toBe(true);
    expect(core.isComparableNewCondition('Pre-owned - Good')).toBe(false);
  });

  test('enriches identity independently for every eligible Dior card title', async () => {
    const core = await loadCore();
    const titles = [
      'Jordan 1 High x Dior - Size 9',
      'Air Dior Jordan 1 Low Size 10',
      'Dior Air Jordan 1 High Size 12 Men’s',
      'DIOR x NIKE AIR JORDAN 1 RE HI OG Sneakers White',
      'Size 10 - Jordan 1 x Dior High Gray',
    ];
    const identities = titles.map((title) => core.extractListingIdentity({ title, condition: 'New with box' }));
    expect(identities).toHaveLength(5);
    expect(identities.every((identity) => identity.collab === 'dior')).toBe(true);
    expect(identities.filter((identity) => identity.silhouette === 'high')).toHaveLength(4);
    expect(identities[1].silhouette).toBe('low');
    const catalog = [
      { productId: 'high', title: 'Jordan 1 Retro High Dior', brand: 'Jordan', styleId: 'CN8607-002' },
      { productId: 'low', title: 'Jordan 1 Retro Low Dior', brand: 'Jordan', styleId: 'CN8608-002' },
    ];
    for (const identity of identities) {
      const picked = core.pickBestProduct(identity, catalog);
      expect(picked.matched).toBe(true);
      expect(picked.product.productId).toBe(identity.silhouette === 'low' ? 'low' : 'high');
    }
  });
});
