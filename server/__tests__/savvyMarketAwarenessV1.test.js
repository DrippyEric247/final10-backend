const { pathToFileURL } = require('url');
const path = require('path');

function loadCore() {
  const modulePath = path.join(__dirname, '../../packages/savvy-core/src/marketAwareness/index.js');
  return import(pathToFileURL(modulePath).href);
}

describe('Savvy Scout Market Awareness V1', () => {
  test('suggests relevant alternative marketplaces without fabricating listings or prices', async () => {
    const core = await loadCore();
    const sneakers = core.suggestAlternativeMarketplaces({ query: 'jordan 1 size 10', condition: 'new' });
    expect(sneakers.category).toBe('sneakers');
    expect(sneakers.suggestions.some((row) => row.id === 'stockx')).toBe(true);
    expect(sneakers.suggestions.every((row) => row.liveData === false && row.prices == null && row.partnershipClaim === false)).toBe(true);
    expect(sneakers.coverageLabel).toMatch(/best verified option/i);

    const watches = core.suggestAlternativeMarketplaces({ query: 'rolex submariner' });
    expect(watches.suggestions.some((row) => row.id === 'chrono24')).toBe(true);

    const cards = core.suggestAlternativeMarketplaces({ query: 'pokemon charizard' });
    expect(cards.suggestions.some((row) => row.id === 'tcgplayer')).toBe(true);
  });

  test('keeps verified eBay listings distinct from outbound guidance', async () => {
    const core = await loadCore();
    const verified = core.sanitizeVerifiedListings([
      { itemId: 'v1|123|0', title: 'Sony PlayStation 5', price: 399, listingProvenance: 'marketplace_ebay', url: 'https://www.ebay.com/itm/123' },
      { title: 'Fake StockX row', price: 1, source: 'stockx' },
    ]);
    expect(verified).toHaveLength(1);
    expect(verified[0].evidenceClass).toBe('verified_marketplace_listing');
  });

  test('compares customer-submitted offers without treating them as verified', async () => {
    const core = await loadCore();
    const result = core.compareCustomerOffer({
      offer: { marketplace: 'StockX', title: 'Jordan 1', price: 180 },
      verifiedListings: [{ itemId: 'v1|9|0', title: 'Jordan 1', price: 210, listingProvenance: 'marketplace_ebay' }],
    });
    expect(result.ok).toBe(true);
    expect(result.verifiedByFinal10).toBe(false);
    expect(result.comparison.customerOfferBeatsVerified).toBe(true);
  });
});
