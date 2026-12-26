const {
  mapEbayCondition,
  isMockEbayItemId,
  marketplaceIdentity,
  auctionSeedQueries,
  DEFAULT_AUCTION_SEED_QUERIES,
  liveTimeRemainingSeconds,
  withLiveTimeRemaining,
} = require('../lib/ebayAuctionFields');
const { liveDiscoveryFilter, resolveListingStatus } = require('../lib/listingProvenance');

describe('eBay auction field mapping', () => {
  test('maps marketplace conditions onto the auction schema enum', () => {
    expect(mapEbayCondition('New')).toBe('new');
    expect(mapEbayCondition('Like New')).toBe('like-new');
    expect(mapEbayCondition('Open box')).toBe('like-new');
    expect(mapEbayCondition('Used')).toBe('good');
    expect(mapEbayCondition('Acceptable')).toBe('fair');
    expect(mapEbayCondition('For parts or not working')).toBe('poor');
  });

  test('rejects mock Browse item IDs and builds stable marketplace identities', () => {
    expect(isMockEbayItemId('f10-mock-playstation-0-1')).toBe(true);
    expect(isMockEbayItemId('v1|327523628695|0')).toBe(false);
    expect(marketplaceIdentity('ebay', 'v1|327523628695|0')).toBe('ebay:v1|327523628695|0');
  });

  test('seed queries stay independent of an empty or expired cache', () => {
    expect(auctionSeedQueries([])).toEqual(DEFAULT_AUCTION_SEED_QUERIES);
    expect(auctionSeedQueries(['Sony PlayStation 5 Console'])).toContain('playstation 5');
    expect(auctionSeedQueries(['Sony PlayStation 5 Console'])).toContain('Sony');
    expect(auctionSeedQueries(['(12-12)-Pikachu Promo'])).toEqual(DEFAULT_AUCTION_SEED_QUERIES);
  });

  test('countdown seconds come from endTime rather than a stale stored snapshot', () => {
    const endTime = new Date(Date.now() + 45000);
    expect(liveTimeRemainingSeconds(endTime)).toBeGreaterThanOrEqual(44);
    expect(liveTimeRemainingSeconds(endTime)).toBeLessThanOrEqual(45);
    expect(withLiveTimeRemaining({ endTime, timeRemaining: 2225 }).timeRemaining).toBeLessThanOrEqual(45);
  });
});

describe('auction discovery and expiry', () => {
  test('live discovery requires active status and a future end time', () => {
    const filter = liveDiscoveryFilter();
    expect(filter.status).toBe('active');
    expect(filter.endTime.$gte).toBeInstanceOf(Date);
  });

  test('expired auctions become ended rather than sold', () => {
    expect(resolveListingStatus({
      endTime: new Date(Date.now() - 1000),
      requestedStatus: 'active',
    })).toBe('ended');
  });
});

describe('auction refresh path', () => {
  test('aggregator refresh uses Browse cache ingest instead of HTML scrape terms', () => {
    const src = require('fs').readFileSync(
      require('path').join(__dirname, '../services/AuctionAggregator.js'),
      'utf8'
    );
    expect(src).toMatch(/refreshEbayAuctionCache/);
    expect(src).not.toMatch(/this\.scraper\.searchEBay/);
  });
});
