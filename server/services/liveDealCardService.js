/**
 * Revalidate one marketplace listing when a Deal Card deep link is opened.
 * Returns only fields the marketplace actually provided.
 */

const { ebayBrowseGet } = require('./ebayBrowseClient');
const { normalizeEbayItemSummary } = require('./ebayListingNormalizer');
const {
  normalizeMarketplace,
  normalizeListingId,
  marketplaceLabel,
} = require('../lib/dealCardDeepLink');

function shippingSummaryFromItem(item) {
  const options = Array.isArray(item?.shippingOptions) ? item.shippingOptions : [];
  const first = options[0];
  if (!first) return null;
  const cost = Number(first.shippingCost?.value);
  if (Number.isFinite(cost) && cost === 0) return 'Free shipping';
  if (Number.isFinite(cost)) {
    const currency = first.shippingCost?.currency || 'USD';
    try {
      return `Shipping ${new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cost)}`;
    } catch {
      return `Shipping $${cost.toFixed(2)}`;
    }
  }
  const type = String(first.shippingCostType || first.type || '').trim();
  return type || null;
}

function listingStatusFromItem(item, normalized) {
  const availability = Array.isArray(item?.estimatedAvailabilities)
    ? item.estimatedAvailabilities[0]
    : null;
  const availabilityStatus = String(
    availability?.estimatedAvailabilityStatus || item?.estimatedAvailabilityStatus || ''
  ).toUpperCase();
  if (availabilityStatus === 'OUT_OF_STOCK') return 'sold';

  const endMs = item?.itemEndDate ? new Date(item.itemEndDate).getTime() : NaN;
  const ended = Number.isFinite(endMs) && endMs <= Date.now();
  if (ended && normalized?.isAuction && !normalized?.isBuyNow) return 'expired';
  if (ended && !normalized?.isBuyNow) return 'unavailable';
  return 'available';
}

function publicListing(item, normalized, marketplace) {
  return {
    marketplace,
    marketplaceLabel: marketplaceLabel(marketplace),
    listingId: normalized.itemId || item.itemId,
    title: normalized.title || item.title || '',
    imageUrl: normalized.imageUrl && normalized.imageUrl !== '/fallback.png' ? normalized.imageUrl : item.image?.imageUrl || null,
    price: normalized.price,
    currency: normalized.currency || 'USD',
    condition: normalized.condition || item.condition || null,
    shippingSummary: shippingSummaryFromItem(item),
    sellerUsername: normalized.sellerUsername && normalized.sellerUsername !== 'unknown' ? normalized.sellerUsername : null,
    sellerFeedbackPercent: normalized.sellerFeedbackPercent,
    sellerFeedbackCount: normalized.sellerFeedbackCount,
    isAuction: Boolean(normalized.isAuction),
    isBuyNow: Boolean(normalized.isBuyNow),
    itemEndDate: normalized.itemEndDate || item.itemEndDate || null,
    secondsRemaining: normalized.secondsRemaining || 0,
    bidCount: normalized.bidCount || 0,
    itemWebUrl: normalized.itemWebUrl || item.itemWebUrl || null,
    buyingOptions: normalized.buyingOptions || [],
    listingStatus: listingStatusFromItem(item, normalized),
    checkedAt: new Date().toISOString(),
  };
}

async function loadLiveDealCard(marketplaceRaw, listingIdRaw) {
  const marketplace = normalizeMarketplace(marketplaceRaw);
  const listingId = marketplace ? normalizeListingId(marketplace, listingIdRaw) : null;
  if (!marketplace || !listingId) {
    const err = new Error('That Deal Card link is not valid.');
    err.status = 400;
    err.code = 'invalid_deal_card_link';
    throw err;
  }
  if (marketplace !== 'ebay') {
    const err = new Error('This marketplace is not available yet.');
    err.status = 404;
    err.code = 'marketplace_unavailable';
    throw err;
  }

  try {
    const item = await ebayBrowseGet(`item/${encodeURIComponent(listingId)}`);
    const normalized = normalizeEbayItemSummary(item);
    return publicListing(item, normalized, marketplace);
  } catch (error) {
    if (error?.status === 404 || error?.code === 'invalid_deal_card_link') {
      return {
        marketplace,
        marketplaceLabel: marketplaceLabel(marketplace),
        listingId,
        listingStatus: 'unavailable',
        title: null,
        checkedAt: new Date().toISOString(),
      };
    }
    throw error;
  }
}

module.exports = {
  loadLiveDealCard,
  listingStatusFromItem,
  shippingSummaryFromItem,
};
