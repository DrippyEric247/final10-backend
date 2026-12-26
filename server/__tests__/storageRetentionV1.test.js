const {
  classifyListing,
  isMockListing,
  liveDiscoveryFilter,
  resolveListingStatus,
} = require('../lib/listingProvenance');
const mongoose = require('mongoose');
const {
  getRetentionPolicy,
  canApplyListingExpiration,
  canApplyRateLimitTtl,
} = require('../config/retentionPolicy');
const { applyListingRetention } = require('../services/listingRetentionService');
const SimpleScraper = require('../services/scrapers/SimpleScraper');

describe('listing provenance', () => {
  test('flags synthetic Facebook and Mercari rows as mock', () => {
    expect(isMockListing({
      title: 'hey Savvy set me an alert - Facebook Marketplace',
      source: { platform: 'facebook', externalId: 'facebook_123_0.4', url: 'https://facebook.com/marketplace/item/123' },
      images: [{ url: 'https://via.placeholder.com/300x300' }],
    })).toBe(true);

    expect(isMockListing({
      title: 'iPhone - Mercari Item 1',
      source: { platform: 'mercari', externalId: 'mercari_123_0.2', url: 'https://mercari.com/item/123' },
    })).toBe(true);
  });

  test('does not treat a real eBay listing as mock or as a sale merely because it expired', () => {
    const info = classifyListing({
      title: 'Sony PlayStation 5 Console',
      status: 'active',
      endTime: new Date(Date.now() - 86400000),
      source: { platform: 'ebay', externalId: '123456789012', url: 'https://www.ebay.com/itm/123456789012' },
    });
    expect(info.isMock).toBe(false);
    expect(info.provenance).toBe('marketplace_ebay');
    expect(info.expiredByTime).toBe(true);
    expect(info.isVerifiedCompletedSale).toBe(false);
    expect(info.treatExpiryAsSale).toBe(false);
  });

  test('resolveListingStatus ends expired rows without marking them sold', () => {
    expect(resolveListingStatus({
      endTime: new Date(Date.now() - 1000),
      requestedStatus: 'active',
    })).toBe('ended');
    expect(resolveListingStatus({
      endTime: new Date(Date.now() + 60000),
      requestedStatus: 'active',
    })).toBe('active');
    expect(resolveListingStatus({
      endTime: new Date(Date.now() - 1000),
      requestedStatus: 'sold',
    })).toBe('sold');
  });

  test('live discovery filter excludes mock clauses and past end times', () => {
    const filter = liveDiscoveryFilter({ category: 'electronics' });
    expect(filter.status).toBe('active');
    expect(filter.category).toBe('electronics');
    expect(filter.endTime.$gte).toBeInstanceOf(Date);
    expect(filter.$and[0].$nor.length).toBeGreaterThan(3);
  });
});

describe('mock marketplace ingest defaults', () => {
  const prev = process.env.ALLOW_MOCK_MARKETPLACE_LISTINGS;

  afterEach(() => {
    if (prev === undefined) delete process.env.ALLOW_MOCK_MARKETPLACE_LISTINGS;
    else process.env.ALLOW_MOCK_MARKETPLACE_LISTINGS = prev;
  });

  test('SimpleScraper returns no Facebook or Mercari mocks unless explicitly enabled', async () => {
    delete process.env.ALLOW_MOCK_MARKETPLACE_LISTINGS;
    const scraper = new SimpleScraper();
    await expect(scraper.searchFacebook('nintendo', 3)).resolves.toEqual([]);
    await expect(scraper.searchMercari('nintendo', 3)).resolves.toEqual([]);
    await expect(scraper.searchOfferUp('iphone', 3)).resolves.toEqual([]);
  });
});

describe('retention policy defaults', () => {
  test('destructive apply flags stay off by default', async () => {
    const policy = getRetentionPolicy();
    expect(policy.listingRetentionApply).toBe(false);
    expect(policy.alertMatchRetentionApply).toBe(false);
    expect(policy.treatExpiredListingAsSale).toBe(false);
    const apply = await applyListingRetention();
    expect(apply.applied).toBe(false);
  });

  test('production expiration and TTL stay off unless explicit apply flags are set', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevBeta = process.env.BETA_MODE;
    const prevExpire = process.env.LISTING_EXPIRATION_APPLY;
    const prevTtl = process.env.RATE_LIMIT_TTL_APPLY;
    const prevReadyState = mongoose.connection.readyState;
    const prevName = mongoose.connection.name;
    process.env.NODE_ENV = 'production';
    process.env.BETA_MODE = 'true';
    delete process.env.LISTING_EXPIRATION_APPLY;
    delete process.env.RATE_LIMIT_TTL_APPLY;
    Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, value: 1 });
    Object.defineProperty(mongoose.connection, 'name', { configurable: true, value: 'test' });
    expect(canApplyListingExpiration()).toBe(false);
    expect(canApplyRateLimitTtl()).toBe(false);
    process.env.LISTING_EXPIRATION_APPLY = 'true';
    process.env.RATE_LIMIT_TTL_APPLY = 'true';
    expect(canApplyListingExpiration()).toBe(true);
    expect(canApplyRateLimitTtl()).toBe(true);
    Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, value: prevReadyState });
    Object.defineProperty(mongoose.connection, 'name', { configurable: true, value: prevName });
    process.env.NODE_ENV = prevEnv;
    if (prevBeta === undefined) delete process.env.BETA_MODE;
    else process.env.BETA_MODE = prevBeta;
    if (prevExpire === undefined) delete process.env.LISTING_EXPIRATION_APPLY;
    else process.env.LISTING_EXPIRATION_APPLY = prevExpire;
    if (prevTtl === undefined) delete process.env.RATE_LIMIT_TTL_APPLY;
    else process.env.RATE_LIMIT_TTL_APPLY = prevTtl;
  });
});
