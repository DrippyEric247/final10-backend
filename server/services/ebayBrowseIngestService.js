const Auction = require('../models/Auction');
const { ebayBrowseGet } = require('./ebayBrowseClient');
const { normalizeEbayItemSummary } = require('./ebayListingNormalizer');
const { auditAlertScan } = require('./auditLogger');
const { resolveListingStatus } = require('../lib/listingProvenance');
const {
  isMockEbayItemId,
  mapEbayCondition,
  auctionSeedQueries,
  liveTimeRemainingSeconds,
} = require('../lib/ebayAuctionFields');
const { ensureMarketplaceListingIndex } = require('../lib/marketplaceListingIndex');

function dealPotentialFromListing(listing) {
  if (listing.confidenceScore != null && Number.isFinite(Number(listing.confidenceScore))) {
    const n = Number(listing.confidenceScore);
    const pct = n <= 1 ? Math.round(n * 100) : Math.round(n);
    return Math.min(100, Math.max(0, pct));
  }
  if (listing.dealScore != null && Number.isFinite(Number(listing.dealScore))) {
    return Math.min(100, Math.max(0, Math.round(Number(listing.dealScore))));
  }
  const savingsPct = Number(listing.savingsPct) || 0;
  return Math.min(100, Math.max(40, Math.round(50 + savingsPct * 0.5)));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Upsert one eBay Browse listing into Auction collection (platform=ebay).
 * Stable identity is source.platform + source.externalId (Browse itemId).
 */
async function upsertEbayBrowseListing(listing) {
  const externalId = String(listing.itemId || listing.id || '').trim();
  if (!externalId || isMockEbayItemId(externalId)) return null;
  if (!listing.itemEndDate) return null;

  const end = new Date(listing.itemEndDate);
  if (Number.isNaN(end.getTime())) return null;

  const price = Number(listing.price ?? listing.currentBidPrice ?? listing.buyNowPrice) || 0;
  const dealPotential = dealPotentialFromListing(listing);
  const bidCount = Number(listing.bidCount) || 0;
  const marketplaceCondition = String(listing.condition || '').trim();

  const doc = await Auction.findOneAndUpdate(
    { 'source.platform': 'ebay', 'source.externalId': externalId },
    {
      $set: {
        title: listing.title,
        description: listing.recommendationReason || listing.title,
        images: listing.imageUrl
          ? [{ url: listing.imageUrl, alt: listing.title, isPrimary: true }]
          : [],
        category: 'electronics',
        condition: mapEbayCondition(marketplaceCondition),
        marketplaceCondition: marketplaceCondition || undefined,
        startingPrice: price,
        currentBid: Number(listing.currentBidPrice) || price,
        buyItNowPrice: Number(listing.buyNowPrice) || price,
        bidCount,
        endTime: end,
        startTime: new Date(),
        timeRemaining: liveTimeRemainingSeconds(end),
        status: resolveListingStatus({ endTime: end, requestedStatus: 'active' }),
        listingProvenance: 'marketplace_ebay',
        seller: listing.sellerUsername || listing.seller || 'eBay',
        sellerFeedbackPercent: listing.sellerFeedbackPercent ?? undefined,
        sellerFeedbackCount: listing.sellerFeedbackCount ?? undefined,
        shippingSummary: listing.shippingSummary || listing.shippingStatus || undefined,
        isAuction: Boolean(listing.isAuction),
        source: {
          platform: 'ebay',
          externalId,
          url: listing.itemWebUrl || listing.url || '',
        },
        aiScore: {
          dealPotential,
          competitionLevel: bidCount > 8 ? 'high' : bidCount > 3 ? 'medium' : 'low',
          trendingScore: Math.min(100, Math.round(Number(listing.rankedAbovePercent) || dealPotential)),
        },
        savings: listing.savings ?? undefined,
        savingsPct: listing.savingsPct ?? undefined,
        marketValue: listing.marketValue ?? undefined,
        lastUpdated: new Date(),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return doc;
}

function browseFilterForMode(listingMode) {
  if (listingMode === 'auction') return 'buyingOptions:{AUCTION}';
  if (listingMode === 'buy_now') return 'buyingOptions:{FIXED_PRICE}';
  return 'buyingOptions:{FIXED_PRICE|AUCTION}';
}

async function searchEbayBrowseListings(query, limit = 5, options = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  const listingMode = options.listingMode || 'all';
  const data = await ebayBrowseGet('item_summary/search', {
    q,
    limit: String(Math.min(50, Math.max(1, limit))),
    sort: 'bestMatch',
    filter: browseFilterForMode(listingMode),
  });
  return (data?.itemSummaries || [])
    .map(normalizeEbayItemSummary)
    .filter((row) => row?.itemId && row?.title && !isMockEbayItemId(row.itemId))
    .filter((row) => (listingMode === 'auction' ? row.isAuction : true));
}

/**
 * Search eBay Browse API and persist listings for Savvy Scout alert matching.
 */
async function searchEbayBrowseAndSave(query, limit = 5, options = {}) {
  const q = String(query || '').trim();
  if (!q) return [];

  const listingMode = options.listingMode || 'all';
  auditAlertScan({ phase: 'browse_search_start', query: q, limit, listingMode });

  let rows;
  try {
    rows = await searchEbayBrowseListings(q, limit, { listingMode });
  } catch (err) {
    const msg = String(err?.message || err).slice(0, 200);
    console.warn(`[SavvyScout] eBay Browse search failed query="${q.slice(0, 80)}" error=${msg}`);
    auditAlertScan({ phase: 'browse_search_error', query: q.slice(0, 80), message: msg });
    if (options.throwOnError) throw err;
    return [];
  }

  const saved = [];
  for (const row of rows) {
    if (!row?.itemId || !row?.title) continue;
    if (listingMode === 'auction' && !row.isAuction) continue;
    try {
      const doc = await upsertEbayBrowseListing(row);
      if (doc) saved.push(doc);
    } catch (err) {
      console.warn('[SavvyScout] upsert failed:', String(err?.message || err).slice(0, 120));
    }
  }

  auditAlertScan({
    phase: 'browse_search_done',
    query: q,
    rawCount: rows.length,
    savedCount: saved.length,
  });

  return saved;
}

/**
 * Refresh the auction cache from authorized eBay Browse search.
 * Seed queries keep ingest alive when the cache is empty or fully expired.
 */
async function refreshEbayAuctionCache(options = {}) {
  const limit = Math.min(12, Math.max(1, Number(options.limit) || 8));
  const delayMs = Math.max(0, Number(options.delayMs) || 1500);
  let extraTitles = Array.isArray(options.extraTitles) ? options.extraTitles : [];

  if (!extraTitles.length) {
    try {
      const { liveDiscoveryFilter } = require('../lib/listingProvenance');
      const titleRows = await Auction.find(liveDiscoveryFilter())
        .select('title')
        .limit(20)
        .lean();
      extraTitles = titleRows.map((row) => row.title);
    } catch (_err) {
      extraTitles = [];
    }
  }

  const queries = auctionSeedQueries(extraTitles);
  const indexReport = await ensureMarketplaceListingIndex();
  const summary = {
    queries,
    savedCount: 0,
    queryResults: [],
    errors: [],
    index: {
      uniquePresent: Boolean(indexReport.uniquePresent),
      applied: Boolean(indexReport.applied),
      pending: Boolean(indexReport.pending),
    },
  };

  for (const query of queries) {
    try {
      const saved = await searchEbayBrowseAndSave(query, limit, {
        listingMode: 'auction',
        throwOnError: true,
      });
      summary.savedCount += saved.length;
      summary.queryResults.push({ query, saved: saved.length });
    } catch (err) {
      const message = String(err?.message || err).slice(0, 200);
      summary.errors.push({ query, message, status: err?.status || null });
      console.warn(`[auction-ingest] Browse refresh failed query="${query}" error=${message}`);
    }
    if (delayMs) await sleep(delayMs);
  }

  return summary;
}

module.exports = {
  searchEbayBrowseAndSave,
  searchEbayBrowseListings,
  upsertEbayBrowseListing,
  refreshEbayAuctionCache,
  dealPotentialFromListing,
};
