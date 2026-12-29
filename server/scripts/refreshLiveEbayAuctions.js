/**
 * Immediate live eBay Browse auction refresh.
 *
 * Intended for use after an approved production deployment so customers are
 * not left with an empty live auction feed. This script writes only auction
 * cache rows from the authorized Browse API. It does not delete records,
 * change balances, or apply retention.
 *
 * Usage:
 *   node scripts/refreshLiveEbayAuctions.js
 */

const mongoose = require('mongoose');
const { refreshEbayAuctionCache } = require('../services/ebayBrowseIngestService');
const { liveDiscoveryFilter } = require('../lib/listingProvenance');
const Auction = require('../models/Auction');

(async () => {
  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) {
    console.error('MONGODB_URI is required');
    process.exit(1);
  }
  await mongoose.connect(uri);
  const before = {
    database: mongoose.connection.name,
    auctions: await Auction.countDocuments(),
    liveEbay: await Auction.countDocuments(liveDiscoveryFilter({ 'source.platform': 'ebay' })),
    ebay: await Auction.countDocuments({ 'source.platform': 'ebay' }),
  };
  const summary = await refreshEbayAuctionCache();
  const after = {
    auctions: await Auction.countDocuments(),
    liveEbay: await Auction.countDocuments(liveDiscoveryFilter({ 'source.platform': 'ebay' })),
    ebay: await Auction.countDocuments({ 'source.platform': 'ebay' }),
  };
  console.log(JSON.stringify({
    ok: summary.errors.length === 0 && after.liveEbay > 0,
    before,
    after,
    savedCount: summary.savedCount,
    queries: summary.queries,
    errors: summary.errors,
    index: summary.index,
  }, null, 2));
  await mongoose.disconnect();
  if (summary.errors.length || after.liveEbay === 0) process.exit(1);
})().catch(async (err) => {
  console.error(String(err && err.message ? err.message : err));
  try { await mongoose.disconnect(); } catch (_e) {}
  process.exit(1);
});
