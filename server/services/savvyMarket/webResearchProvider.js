/**
 * Authorized research providers.
 * Fixture providers are injected by tests and are never selected here.
 */

const { secretConfigured } = require('../../config/savvyMarketDiscoveryConfig');
const { isBestBuyIntegrationEnabled } = require('../../config/bestBuyConfig');
const { looksLikePlaceholder } = require('../../config/envValidation');

function ebayConfigured() {
  return secretConfigured('EBAY_CLIENT_ID') && secretConfigured('EBAY_CLIENT_SECRET');
}

function braveConfigured() {
  return secretConfigured('SAVVY_MARKET_BRAVE_API_KEY');
}

function lodgingConfigured() {
  const raw = String(process.env.SAVVY_MARKET_LODGING_API_KEY || '').trim();
  return Boolean(raw) && !looksLikePlaceholder(raw);
}

function providerMode() {
  return String(process.env.SAVVY_MARKET_RESEARCH_PROVIDER || 'auto').trim().toLowerCase();
}

function mapEbayItem(item) {
  const buying = Array.isArray(item.buyingOptions) ? item.buyingOptions : [];
  const auctionOnly = buying.includes('AUCTION') && !buying.includes('FIXED_PRICE');
  const value = Number(item.price?.value);
  return {
    title: item.title,
    price: Number.isFinite(value) ? value : null,
    currency: item.price?.currency || null,
    sourceUrl: item.itemWebUrl || item.itemAffiliateWebUrl || null,
    seller: item.seller?.username || null,
    condition: item.condition || null,
    providerId: 'ebay_browse',
    evidenceType: auctionOnly ? 'auction_bid' : 'listing_price',
    auctionOnly,
    availability: item.itemEndDate ? 'listing_active' : null,
    observedAt: new Date().toISOString(),
    retentionStatus: 'permitted_api_display',
    offerType: auctionOnly ? 'current_bid' : 'asking',
  };
}

function mapBestBuyProduct(product) {
  const price = Number(product.price ?? product.salePrice ?? product.regularPrice);
  return {
    title: product.title || product.name,
    price: Number.isFinite(price) ? price : null,
    currency: product.currency || 'USD',
    sourceUrl: product.productUrl || product.url || null,
    seller: product.seller?.name || 'Best Buy',
    condition: product.conditionLabel || product.condition || 'New',
    providerId: 'bestbuy_products',
    evidenceType: 'retail_price',
    availability: product.availability || null,
    observedAt: new Date().toISOString(),
    retentionStatus: 'permitted_api_display',
    offerType: 'asking',
  };
}

async function searchEbay(query, limit) {
  const { ebayBrowseGet } = require('../ebayBrowseClient');
  const data = await ebayBrowseGet('item_summary/search', {
    q: query,
    limit: String(limit),
  });
  return (data.itemSummaries || []).map(mapEbayItem);
}

async function searchBestBuy(query, limit) {
  const { searchBestBuyProducts } = require('../bestBuy/bestBuyProvider');
  const result = await searchBestBuyProducts({ query, pageSize: limit });
  return (result?.items || []).map(mapBestBuyProduct);
}

async function searchBrave(query, limit) {
  const fetchModule = require('node-fetch');
  const fetch = fetchModule.default || fetchModule;
  const response = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`,
    {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': process.env.SAVVY_MARKET_BRAVE_API_KEY,
      },
    }
  );
  if (!response.ok) {
    const err = new Error('Brave Search request failed.');
    err.status = response.status;
    throw err;
  }
  const data = await response.json();
  return (data.web?.results || []).slice(0, limit).map((row) => ({
    title: row.title,
    price: null,
    currency: null,
    sourceUrl: row.url,
    seller: null,
    providerId: 'brave_search',
    evidenceType: 'listing_price',
    observedAt: new Date().toISOString(),
    retentionStatus: 'permitted_api_display',
    unstructured: true,
  }));
}

function resolveLiveProvider() {
  const mode = providerMode();
  const ebay = ebayConfigured();
  const bestbuy = isBestBuyIntegrationEnabled();
  const brave = braveConfigured();
  const lodging = lodgingConfigured();

  let id = 'none';
  if (mode === 'none') id = 'none';
  else if (mode === 'ebay') id = ebay ? 'ebay_browse' : 'none';
  else if (mode === 'bestbuy') id = bestbuy ? 'bestbuy_products' : 'none';
  else if (mode === 'brave') id = brave ? 'brave_search' : 'none';
  else if (ebay) id = 'ebay_browse';
  else if (bestbuy) id = 'bestbuy_products';
  else if (brave) id = 'brave_search';

  const configured = id !== 'none';
  return {
    id,
    configured,
    live: configured,
    testOnly: false,
    lodgingConfigured: lodging,
    lodgingAdapter: false,
    message: configured ? 'Authorized provider selected.' : 'Research provider not configured',
    supports(category) {
      if (!configured) return false;
      if (category === 'hotel') return false;
      if (category === 'vehicle') return id === 'ebay_browse' || id === 'brave_search';
      if (category === 'microphone') return id === 'ebay_browse' || id === 'bestbuy_products' || id === 'brave_search';
      return false;
    },
    unsupportedMessage(category) {
      if (category === 'hotel') {
        return lodging
          ? 'A lodging key is present, but no licensed hotel adapter is implemented. No rates were created.'
          : 'Research provider not configured';
      }
      if (!configured || !this.supports(category)) return 'Research provider not configured';
      return 'Authorized provider selected.';
    },
    async search({ query, limit, callsUsed }) {
      if (callsUsed >= 1 && id === 'brave_search') return [];
      if (id === 'ebay_browse') return searchEbay(query, limit);
      if (id === 'bestbuy_products') return searchBestBuy(query, limit);
      if (id === 'brave_search') return searchBrave(query, limit);
      return [];
    },
  };
}

function publicProviderStatus(provider) {
  if (!provider) {
    return { configured: false, id: null, message: 'Research provider not configured', live: false };
  }
  return {
    configured: Boolean(provider.configured),
    id: provider.configured ? provider.id : null,
    live: Boolean(provider.live),
    testOnly: Boolean(provider.testOnly),
    message: provider.configured ? 'Authorized provider selected.' : 'Research provider not configured',
    lodgingAdapter: Boolean(provider.lodgingAdapter),
  };
}

module.exports = {
  resolveLiveProvider,
  publicProviderStatus,
  ebayConfigured,
  mapEbayItem,
  mapBestBuyProduct,
};
