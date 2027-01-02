const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { stockxGet } = require('../stockxApiClient');
const { getFounderConnectionStatus } = require('../stockxOAuthService');
const {
  areStockXCredentialsConfigured,
  isStockXCustomerFacingEnabled,
} = require('../../config/stockxConfig');
const { parseMarketPayload, summarizeProduct, variantRows } = require('../../lib/stockxMarketParse');
const { runTask } = require('./aiGatewayRuntime');
const { ebayBrowseGet } = require('../ebayBrowseClient');

const REQUEST_GAP_MS = Number(process.env.STOCKX_INTELLIGENCE_GAP_MS || 1100);
const CACHE_TTL_MS = Number(process.env.STOCKX_INTELLIGENCE_TTL_MS || 5 * 60 * 1000);
const RATE_LIMIT_RETRY_MS = 8000;

let corePromise = null;
let cache = null;
let lastRequestAt = 0;
let queue = Promise.resolve();
const ebayItemCache = new Map();
const usage = {
  stockxRequests: 0,
  cacheHits: 0,
  duplicatePrevented: 0,
  aiCalls: 0,
};

function resolveCoreModulePath() {
  const candidates = [
    path.join(__dirname, '../../../packages/savvy-core/src/marketplaceIntelligence/index.js'),
    path.join(__dirname, '../../packages/savvy-core/src/marketplaceIntelligence/index.js'),
    path.join(__dirname, '../../lib/savvyCoreMarketplaceIntelligence/index.js'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Savvy Core marketplace intelligence module is not available in this runtime');
  return found;
}

function loadCore() {
  if (!corePromise) corePromise = import(pathToFileURL(resolveCoreModulePath()).href);
  return corePromise;
}

async function getCache() {
  if (!cache) {
    const core = await loadCore();
    cache = core.createIntelligenceCache({ ttlMs: CACHE_TTL_MS });
  }
  return cache;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueStockX(factory) {
  const run = queue.then(async () => {
    const wait = Math.max(0, REQUEST_GAP_MS - (Date.now() - lastRequestAt));
    if (wait) await sleep(wait);
    lastRequestAt = Date.now();
    usage.stockxRequests += 1;
    let result = await factory();
    if (result?.status === 429) {
      await sleep(RATE_LIMIT_RETRY_MS);
      lastRequestAt = Date.now();
      usage.stockxRequests += 1;
      result = await factory();
    }
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

function pacedGet(pathname, params) {
  return enqueueStockX(() => stockxGet(pathname, { params }));
}

function productLink(product) {
  if (!product?.urlKey) return null;
  return `https://stockx.com/${product.urlKey}`;
}

function conditionRisks(identity, listing = {}) {
  const risks = [];
  const condition = String(identity.condition || listing.condition || '').toLowerCase();
  if (!condition) {
    risks.push('Listing condition was not confirmed, so StockX new/deadstock quotes are not treated as comparable.');
  } else if (!/new|deadstock|brand new|new with/.test(condition) || /pre-?owned|used|worn/.test(condition)) {
    risks.push('Listing condition is not confirmed new. StockX quotes typically reflect new/deadstock inventory.');
  }
  if (identity.sizeAmbiguous) {
    risks.push('Size evidence is ambiguous, so a size-specific StockX quote was not forced.');
  } else if (!identity.normalizedSize && (identity.category === 'sneakers' || identity.productType === 'sneaker')) {
    risks.push('Size was not identified, so a size-specific StockX quote was not forced.');
  }
  if (listing.isAuction || listing.isCurrentBid) {
    risks.push('The current auction bid is not a final acquisition cost.');
  }
  return risks;
}

function listingIdOf(listing = {}) {
  return listing.listingId || listing.itemId || listing.id || null;
}

async function enrichListingFromEbayItem(listing = {}) {
  const listingId = listingIdOf(listing);
  if (!listingId || listing.isSynthetic || String(listingId).startsWith('f10-mock')) {
    return { listing, ebayItemLookup: 'skipped' };
  }
  const cached = ebayItemCache.get(String(listingId));
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { listing: { ...listing, ...cached.fields }, ebayItemLookup: cached.status };
  }
  try {
    const item = await ebayBrowseGet(`item/${encodeURIComponent(listingId)}`);
    const aspects = Array.isArray(item?.localizedAspects) ? item.localizedAspects : [];
    const fields = {
      title: listing.title || item.title || listing.name,
      condition: listing.condition || item.condition || null,
      shortDescription: listing.shortDescription || item.shortDescription || null,
      aspects: listing.aspects || listing.localizedAspects || aspects,
      localizedAspects: listing.localizedAspects || aspects,
      brand: listing.brand || item.brand || null,
      category: listing.category || item.categoryPath || listing.category,
    };
    ebayItemCache.set(String(listingId), { at: Date.now(), fields, status: 'ok' });
    return { listing: { ...listing, ...fields }, ebayItemLookup: 'ok' };
  } catch (err) {
    ebayItemCache.set(String(listingId), { at: Date.now(), fields: {}, status: 'failed' });
    return { listing, ebayItemLookup: err?.status === 429 ? 'rate_limited' : 'failed' };
  }
}

async function maybeAiAssist(identity, listing, allowAi) {
  if (!allowAi) return { identity, ai: { used: false, source: 'savvy_native' } };
  if (identity.styleId || identity.nativeMatchQuality === 'high') {
    return { identity, ai: { used: false, source: 'savvy_native' } };
  }
  try {
    const result = await runTask('product_identify', { title: listing.title, query: listing.title });
    usage.aiCalls += result.source === 'ai_gateway' ? 1 : 0;
    const next = { ...identity };
    if (!next.brand && result.result?.brand) next.brand = result.result.brand;
    if (!next.model && result.result?.model) next.model = result.result.model;
    if (!next.category && result.result?.category) next.category = result.result.category;
    next.searchQuery = next.styleId || [next.brand, next.model, next.title].filter(Boolean).join(' ').slice(0, 80);
    return {
      identity: next,
      ai: {
        used: result.source === 'ai_gateway',
        source: result.source,
        cacheHit: Boolean(result.cacheHit),
      },
    };
  } catch (err) {
    return { identity, ai: { used: false, source: 'savvy_native', error: err.code || 'ai_unavailable' } };
  }
}

async function matchListingToStockX(listing = {}, { allowAi = false } = {}) {
  const core = await loadCore();
  const memory = await getCache();
  const retrievedAt = new Date().toISOString();
  const base = {
    founderOnly: true,
    customerFacingEnabled: isStockXCustomerFacingEnabled(),
    attribution: core.STOCKX_FOUNDER_ATTRIBUTION,
    retrievedAt,
    bidsAreNotSales: true,
    asksAreNotSales: true,
  };

  if (!areStockXCredentialsConfigured()) {
    return { ...base, matched: false, reason: 'stockx_not_configured', market: null };
  }
  const connection = await getFounderConnectionStatus();
  if (!connection?.connected) {
    return { ...base, matched: false, reason: 'stockx_not_connected', market: null };
  }

  const enriched = await enrichListingFromEbayItem(listing);
  listing = enriched.listing;
  let identity = core.extractListingIdentity(listing);
  const exclusion = core.rejectReasonForListing(identity);
  if (exclusion) {
    return {
      ...base,
      matched: false,
      reason: exclusion,
      identity,
      market: null,
      risks: ['Accessory, replica, or incomplete listings are excluded from StockX matching.'],
    };
  }

  const assisted = await maybeAiAssist(identity, listing, allowAi);
  identity = assisted.identity;

  const cacheKey = [
    'match-v2',
    listingIdOf(listing) || listing.title,
    identity.styleId || '',
    identity.silhouette || '',
    identity.collab || '',
    identity.normalizedSize || '',
    identity.sizeSystem || '',
    listing.condition || '',
    listing.price || '',
  ].join('|');

  const remembered = await memory.remember(cacheKey, async () => {
    const queries = (identity.searchQueries && identity.searchQueries.length
      ? identity.searchQueries
      : [identity.searchQuery || identity.title]
    ).map((query) => String(query).slice(0, 100));
    let picked = { matched: false, reason: 'no_candidate', confidence: 'none', product: null, score: 0 };
    let lastSearchFailure = null;
    const attemptedQueries = [];
    for (const query of queries) {
      attemptedQueries.push(query);
      const search = await pacedGet('/catalog/search', {
        query,
        pageNumber: 1,
        pageSize: 8,
      });
      if (!search.ok) {
        lastSearchFailure = {
          matched: false,
          reason: search.status === 429 ? 'rate_limited' : 'stockx_search_failed',
          httpStatus: search.status,
          identity,
        };
        if (search.status === 429) return lastSearchFailure;
        continue;
      }
      const products = (Array.isArray(search.data?.products) ? search.data.products : []).map(summarizeProduct).filter(Boolean);
      picked = core.pickBestProduct(identity, products);
      if (picked.matched) break;
    }
    if (!picked.matched) {
      if (lastSearchFailure && picked.reason === 'no_candidate') return lastSearchFailure;
      return {
        matched: false,
        reason: picked.reason,
        confidence: picked.confidence,
        identity,
        closestTitle: picked.closestTitle || null,
        attemptedQueries,
      };
    }

    const product = picked.product;
    const variantsResult = await pacedGet(`/catalog/products/${encodeURIComponent(product.productId)}/variants`);
    if (!variantsResult.ok) {
      return {
        matched: false,
        reason: 'stockx_variants_failed',
        httpStatus: variantsResult.status,
        identity,
        product,
      };
    }
    const variants = variantRows(variantsResult.data);
    const variantPick = core.pickVariant(identity, variants);
    if (!variantPick.matched) {
      return {
        matched: true,
        productMatched: true,
        variantMatched: false,
        reason: variantPick.reason,
        confidence: picked.confidence,
        identity,
        product,
        market: null,
        risks: conditionRisks(identity, listing).concat(['Exact size/variant was not confirmed, so live bid/ask quotes were not attached.']),
      };
    }

    const variantId = variantPick.variant.variantId || variantPick.variant.id;
    const marketResult = await pacedGet(
      `/catalog/products/${encodeURIComponent(product.productId)}/variants/${encodeURIComponent(variantId)}/market-data`,
      { currencyCode: listing.currency || 'USD' }
    );
    if (!marketResult.ok) {
      return {
        matched: true,
        productMatched: true,
        variantMatched: true,
        reason: marketResult.status === 429 ? 'rate_limited' : 'stockx_market_failed',
        httpStatus: marketResult.status,
        identity,
        product,
        variant: {
          variantId,
          size: variantPick.variant.variantValue || variantPick.variant.size || identity.size,
        },
        market: null,
      };
    }
    const market = parseMarketPayload(marketResult.data, { productId: product.productId, variantId });
    return {
      matched: Boolean(market.ok),
      productMatched: true,
      variantMatched: true,
      reason: market.ok ? 'exact_variant_match' : market.error,
      confidence: variantPick.sizeExact ? 'high' : picked.confidence,
      identity,
      product,
      variant: {
        variantId,
        size: variantPick.variant.variantValue || variantPick.variant.size || identity.size,
        sizeExact: Boolean(variantPick.sizeExact),
      },
      market: market.ok ? market : null,
    };
  });

  if (remembered.cacheHit) usage.cacheHits += 1;
  if (remembered.duplicatePrevented) usage.duplicatePrevented += 1;

  const value = remembered.value;
  const spread = value.market
    ? core.buildResaleSpread({ listing, market: value.market })
    : core.buildResaleSpread({ listing, market: {} });

  return {
    ...base,
    ...value,
    ai: assisted.ai,
    cacheHit: remembered.cacheHit,
    duplicatePrevented: remembered.duplicatePrevented,
    freshness: {
      retrievedAt,
      cacheHit: remembered.cacheHit,
      ttlMs: CACHE_TTL_MS,
    },
    productLink: productLink(value.product),
    ebayLink: listing.sourceUrl || listing.itemWebUrl || listing.url || null,
    spread,
    diagnostics: {
      ebayItemLookup: enriched.ebayItemLookup,
      sizeReason: identity.sizeReason || null,
      sizeSource: identity.sizeSource || null,
      sizeAmbiguous: Boolean(identity.sizeAmbiguous),
      silhouette: identity.silhouette || null,
      collab: identity.collab || null,
      styleId: identity.styleId || null,
      variantMatched: Boolean(value.variantMatched),
      marketAttached: Boolean(value.market),
    },
    risks: (value.risks || []).concat(conditionRisks(identity, listing)).concat(
      spread.missing.length ? [`Missing information: ${spread.missing.join(', ')}.`] : []
    ),
    evidence: {
      highestBid: { class: core.MARKETPLACE_EVIDENCE_CLASSES.LIVE_BID, completedSale: false },
      lowestAsk: { class: core.MARKETPLACE_EVIDENCE_CLASSES.LIVE_ASK, completedSale: false },
      sellFaster: { class: core.MARKETPLACE_EVIDENCE_CLASSES.SELLING_RECOMMENDATION, completedSale: false },
      earnMore: { class: core.MARKETPLACE_EVIDENCE_CLASSES.SELLING_RECOMMENDATION, completedSale: false },
    },
  };
}

async function compareBestMove({ auction, buyNow, resell } = {}, options = {}) {
  const slots = [
    { key: 'auction', listing: auction?.item || auction },
    { key: 'buyNow', listing: buyNow?.item || buyNow },
    { key: 'resell', listing: resell?.item || resell },
  ].filter((row) => row.listing && (row.listing.title || row.listing.name));

  const comparisons = [];
  for (const slot of slots) {
    const intelligence = await matchListingToStockX(slot.listing, options);
    comparisons.push({
      slot: slot.key,
      title: slot.listing.title,
      ebayPrice: slot.listing.price ?? slot.listing.currentBidPrice ?? null,
      intelligence,
    });
  }

  const withMarket = comparisons.filter((row) => row.intelligence?.market);
  const purchase = [...withMarket].sort((a, b) => {
    const aAsk = Number(a.intelligence.market.lowestAskAmount);
    const bAsk = Number(b.intelligence.market.lowestAskAmount);
    const aPrice = Number(a.ebayPrice);
    const bPrice = Number(b.ebayPrice);
    const aGap = Number.isFinite(aAsk) && Number.isFinite(aPrice) ? aAsk - aPrice : -Infinity;
    const bGap = Number.isFinite(bAsk) && Number.isFinite(bPrice) ? bAsk - bPrice : -Infinity;
    return bGap - aGap;
  })[0] || null;

  const quick = [...withMarket].sort((a, b) => {
    const aNet = a.intelligence.spread?.quickResale?.grossSpread;
    const bNet = b.intelligence.spread?.quickResale?.grossSpread;
    return (Number(bNet) || -Infinity) - (Number(aNet) || -Infinity);
  })[0] || null;

  const longer = [...withMarket].sort((a, b) => {
    const aNet = a.intelligence.spread?.longerTermResale?.grossSpread;
    const bNet = b.intelligence.spread?.longerTermResale?.grossSpread;
    return (Number(bNet) || -Infinity) - (Number(aNet) || -Infinity);
  })[0] || null;

  return {
    founderOnly: true,
    guaranteed: false,
    bidsAreNotSales: true,
    asksAreNotSales: true,
    purchaseOpportunity: purchase
      ? {
          slot: purchase.slot,
          title: purchase.title,
          note: 'Best purchase opportunity uses the current eBay price against the live StockX lowest ask. This is not a completed sale.',
        }
      : { slot: null, note: 'No size-matched StockX ask was available for the current Best Move listings.' },
    quickResaleOpportunity: quick
      ? {
          slot: quick.slot,
          title: quick.title,
          grossSpread: quick.intelligence.spread?.quickResale?.grossSpread ?? null,
          note: 'Potential quick resale uses the live StockX highest bid, which is not a completed sale.',
        }
      : { slot: null, note: 'No size-matched StockX bid was available for a quick-resale comparison.' },
    longerTermResaleOpportunity: longer
      ? {
          slot: longer.slot,
          title: longer.title,
          grossSpread: longer.intelligence.spread?.longerTermResale?.grossSpread ?? null,
          note: 'Potential longer-term resale uses the live StockX lowest ask, which is not a completed sale.',
        }
      : { slot: null, note: 'No size-matched StockX ask was available for a longer-term comparison.' },
    comparisons,
  };
}

function getUsageSnapshot() {
  return { ...usage, cacheTtlMs: CACHE_TTL_MS, requestGapMs: REQUEST_GAP_MS };
}

module.exports = {
  loadCore,
  matchListingToStockX,
  compareBestMove,
  getUsageSnapshot,
};
