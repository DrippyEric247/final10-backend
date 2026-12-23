/**
 * Listing / cache / alert-history retention simulation and gated apply.
 *
 * Apply paths refuse to run unless the matching env flag is explicitly true.
 * Default behavior is simulation only. Expired listings are never treated as sales.
 */

const Auction = require('../models/Auction');
const Alert = require('../models/Alert');
const DistributedRateLimitBucket = require('../models/DistributedRateLimitBucket');
const { classifyListing } = require('../lib/listingProvenance');
const { getRetentionPolicy } = require('../config/retentionPolicy');
const { collectPreservedListingIds, listingIsPreserved } = require('./listingReferenceGuard');

const POLICY_WINDOWS = [7, 30, 90];

function daysAgo(days, now = new Date()) {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

async function auctionStorageStats() {
  try {
    const stats = await Auction.collection.stats();
    const count = Number(stats.count) || 0;
    const logical = (Number(stats.size) || 0) + (Number(stats.totalIndexSize) || 0);
    return {
      count,
      logicalBytes: logical,
      avgLogicalBytes: count > 0 ? logical / count : 1007,
    };
  } catch (_err) {
    const count = await Auction.countDocuments();
    return { count, logicalBytes: count * 1007, avgLogicalBytes: 1007 };
  }
}

async function simulateListingRetention({ now = new Date(), windows = POLICY_WINDOWS } = {}) {
  const preservedIds = await collectPreservedListingIds();
  const storage = await auctionStorageStats();
  const listings = await Auction.find({})
    .select('_id title status endTime source listingProvenance isMock images')
    .lean();

  const classified = {
    total: listings.length,
    mock: 0,
    marketplaceEbay: 0,
    internal: 0,
    unverifiedMarketplace: 0,
    unknown: 0,
    expiredByTime: 0,
    stillActiveAfterEnd: 0,
    sold: 0,
  };

  for (const listing of listings) {
    const info = classifyListing(listing);
    if (info.isMock) classified.mock += 1;
    else if (info.provenance === 'marketplace_ebay') classified.marketplaceEbay += 1;
    else if (info.provenance === 'internal') classified.internal += 1;
    else if (info.provenance === 'marketplace_unverified') classified.unverifiedMarketplace += 1;
    else classified.unknown += 1;
    if (info.expiredByTime) classified.expiredByTime += 1;
    if (listing.status === 'active' && info.expiredByTime) classified.stillActiveAfterEnd += 1;
    if (listing.status === 'sold') classified.sold += 1;
  }

  const policies = windows.map((days) => {
    const cutoff = daysAgo(days, now);
    let eligible = 0;
    let preserved = 0;
    let mockEligible = 0;
    for (const listing of listings) {
      const end = listing.endTime ? new Date(listing.endTime) : null;
      const expiredPastWindow = end && end.getTime() < cutoff.getTime();
      if (!expiredPastWindow) continue;
      if (listingIsPreserved(listing, preservedIds)) {
        preserved += 1;
        continue;
      }
      eligible += 1;
      if (classifyListing(listing).isMock) mockEligible += 1;
    }
    const recoveredBytes = Math.round(eligible * storage.avgLogicalBytes);
    return {
      days,
      cutoff: cutoff.toISOString(),
      eligibleForRemoval: eligible,
      preservedBecauseReferenced: preserved,
      mockAmongEligible: mockEligible,
      estimatedRecoveredBytes: recoveredBytes,
      estimatedRecoveredMb: Number((recoveredBytes / (1024 * 1024)).toFixed(2)),
      wouldMarkSold: false,
    };
  });

  return {
    generatedAt: now.toISOString(),
    applyEnabled: getRetentionPolicy().listingRetentionApply,
    preservedListingIds: preservedIds.size,
    storage,
    classified,
    policies,
    notes: [
      'Expired listings are retained as ended records until a founder-approved retention apply.',
      'Referenced Deal Card, watchlist, reward, alert, snapshot, and progression listings are preserved.',
      'Canonical deal snapshots and Savvy Scout market intelligence are excluded from listing deletion.',
      'An expired listing is never classified as a verified completed sale.',
    ],
  };
}

async function simulateAlertMatchRetention() {
  const policy = getRetentionPolicy();
  const alerts = await Alert.find({}).select('matches name').lean();
  let oversized = 0;
  let extraMatches = 0;
  let largest = 0;
  for (const alert of alerts) {
    const count = Array.isArray(alert.matches) ? alert.matches.length : 0;
    if (count > largest) largest = count;
    if (count > policy.alertMatchHistoryMax) {
      oversized += 1;
      extraMatches += count - policy.alertMatchHistoryMax;
    }
  }
  return {
    alerts: alerts.length,
    historyMax: policy.alertMatchHistoryMax,
    oversizedAlerts: oversized,
    extraMatches,
    largestMatchCount: largest,
    applyEnabled: policy.alertMatchRetentionApply,
  };
}

async function simulateRateLimitRetention({ now = new Date() } = {}) {
  const expired = await DistributedRateLimitBucket.countDocuments({ expiresAt: { $lt: now } });
  const total = await DistributedRateLimitBucket.countDocuments();
  return {
    total,
    expired,
    ttlShouldDeleteExpired: true,
  };
}

async function applyListingRetention() {
  const policy = getRetentionPolicy();
  if (!policy.listingRetentionApply) {
    return {
      applied: false,
      reason: 'LISTING_RETENTION_APPLY is not enabled',
    };
  }
  return {
    applied: false,
    reason: 'Destructive listing retention remains blocked pending founder approval',
  };
}

module.exports = {
  POLICY_WINDOWS,
  simulateListingRetention,
  simulateAlertMatchRetention,
  simulateRateLimitRetention,
  applyListingRetention,
  auctionStorageStats,
};
