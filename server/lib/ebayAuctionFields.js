/**
 * Normalize eBay Browse auction fields for Savvy Core cache and Bid Intelligence.
 */

const DEFAULT_AUCTION_SEED_QUERIES = [
  'playstation 5',
  'iphone',
  'nintendo switch',
  'air jordan',
  'pokemon cards',
];

function isMockEbayItemId(itemId) {
  return /^f10-mock-/i.test(String(itemId || '').trim());
}

function mapEbayCondition(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (!value) return 'good';
  if (/(for parts|not working)/.test(value)) return 'poor';
  if (/(acceptable|\bfair\b)/.test(value)) return 'fair';
  if (/(like new|open[ -]?box|new other|new without tags)/.test(value)) return 'like-new';
  if (/^new\b/.test(value) || value === 'brand new' || value === 'new with tags') return 'new';
  return 'good';
}

function marketplaceIdentity(platform, externalId) {
  const p = String(platform || '').trim().toLowerCase();
  const id = String(externalId || '').trim();
  if (!p || !id) return null;
  return `${p}:${id}`;
}

function auctionSeedQueries(extraTitles = []) {
  const extras = extraTitles
    .map((title) => String(title || '').trim().split(/\s+/)[0])
    .filter((term) => /^[A-Za-z][A-Za-z0-9-]{2,}$/.test(term));
  return [...new Set([...DEFAULT_AUCTION_SEED_QUERIES, ...extras])].slice(0, 6);
}

function liveTimeRemainingSeconds(endTime, now = Date.now()) {
  const end = endTime ? new Date(endTime).getTime() : NaN;
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.floor((end - now) / 1000));
}

function withLiveTimeRemaining(auction, now = Date.now()) {
  if (!auction) return auction;
  const obj = typeof auction.toObject === 'function' ? auction.toObject() : { ...auction };
  obj.timeRemaining = liveTimeRemainingSeconds(obj.endTime, now);
  return obj;
}

module.exports = {
  DEFAULT_AUCTION_SEED_QUERIES,
  isMockEbayItemId,
  mapEbayCondition,
  marketplaceIdentity,
  auctionSeedQueries,
  liveTimeRemainingSeconds,
  withLiveTimeRemaining,
};
