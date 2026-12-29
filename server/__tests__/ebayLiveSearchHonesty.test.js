const fs = require('fs');
const path = require('path');
const { canApplyMarketplaceUniqueIndex } = require('../lib/marketplaceListingIndex');

describe('eBay live search honesty', () => {
  test('client-credentials token uses the public application scope first', () => {
    const src = fs.readFileSync(path.join(__dirname, '../services/ebayAuthService.js'), 'utf8');
    expect(src).toMatch(/CLIENT_CREDENTIALS_SCOPE = 'https:\/\/api\.ebay\.com\/oauth\/api_scope'/);
    expect(src).not.toMatch(/oauth\/api_scope\/buy\.browse/);
    expect(src).not.toMatch(/oauth\/api_scope\/buy\.item\.feed/);
    expect(src).toMatch(/buy\/browse\/v1/);
  });

  test('production-facing search routes no longer return unlabeled mock listings', () => {
    const src = fs.readFileSync(path.join(__dirname, '../routes/ebay.js'), 'utf8');
    expect(src).toMatch(/MARKETPLACE_TEMPORARILY_LIMITED/);
    expect(src).toMatch(/allowLabeledEbaySearchDemo/);
    expect(src).toMatch(/withoutSyntheticListings/);
    expect(src).not.toMatch(/EBAY_SEARCH_MOCK_FALLBACK/);
    expect(src).not.toMatch(/eBay Browse: mock fallback/);
    const browseSrc = fs.readFileSync(path.join(__dirname, '../services/ebayBrowseClient.js'), 'utf8');
    expect(browseSrc).not.toMatch(/Showing sample deals/);
  });

  test('unique marketplace index apply stays off unless explicitly enabled', () => {
    const prev = process.env.MARKETPLACE_UNIQUE_INDEX_APPLY;
    delete process.env.MARKETPLACE_UNIQUE_INDEX_APPLY;
    expect(canApplyMarketplaceUniqueIndex()).toBe(false);
    if (prev === undefined) delete process.env.MARKETPLACE_UNIQUE_INDEX_APPLY;
    else process.env.MARKETPLACE_UNIQUE_INDEX_APPLY = prev;
  });
});
