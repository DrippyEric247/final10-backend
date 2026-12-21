/**
 * Stable Final10 deep links for one marketplace listing's unwrapped Deal Card.
 * Links never point at a marketplace URL or a generic search page.
 */

const MARKETPLACES = Object.freeze({
  ebay: {
    id: 'ebay',
    label: 'eBay',
    listingIdPattern: /^(?:v1\|\d{6,20}\|\d{1,6}|\d{6,20})$/,
  },
});

function normalizeMarketplace(raw) {
  const id = String(raw || 'ebay').trim().toLowerCase();
  return MARKETPLACES[id] ? id : null;
}

function normalizeListingId(marketplace, raw) {
  const market = MARKETPLACES[marketplace];
  if (!market) return null;
  let id = String(raw || '').trim();
  if (!id) return null;
  try {
    id = decodeURIComponent(id);
  } catch {
    return null;
  }
  id = id.trim();
  if (!market.listingIdPattern.test(id)) return null;
  return id;
}

function marketplaceLabel(marketplace) {
  return MARKETPLACES[marketplace]?.label || null;
}

function supportedMarketplaces() {
  return Object.keys(MARKETPLACES);
}

/**
 * @param {string} baseUrl public app origin, no trailing slash
 * @param {{ marketplace?: string, listingId?: string }} listing
 * @returns {string|null}
 */
function buildDealCardDeepLink(baseUrl, listing = {}) {
  const marketplace = normalizeMarketplace(listing.marketplace || 'ebay');
  const listingId = marketplace ? normalizeListingId(marketplace, listing.listingId) : null;
  const origin = String(baseUrl || '').replace(/\/$/, '');
  if (!marketplace || !listingId || !/^https:\/\//i.test(origin)) return null;
  return `${origin}/deal-card/${encodeURIComponent(marketplace)}/${encodeURIComponent(listingId)}`;
}

function parseDealCardPath(pathname) {
  const match = /^\/deal-card\/([^/]+)\/([^/]+)\/?$/.exec(String(pathname || ''));
  if (!match) return null;
  const marketplace = normalizeMarketplace(match[1]);
  const listingId = marketplace ? normalizeListingId(marketplace, match[2]) : null;
  if (!marketplace || !listingId) return null;
  return { marketplace, listingId };
}

module.exports = {
  MARKETPLACES,
  normalizeMarketplace,
  normalizeListingId,
  marketplaceLabel,
  supportedMarketplaces,
  buildDealCardDeepLink,
  parseDealCardPath,
};
