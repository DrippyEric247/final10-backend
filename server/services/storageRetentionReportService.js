/**
 * Founder-facing read-only storage / retention report.
 */

const mongoose = require('mongoose');
const Auction = require('../models/Auction');
const { getRetentionPolicy, isBetaRetentionRuntime } = require('../config/retentionPolicy');
const { previewEndedAuctions } = require('./auctionExpirationService');
const {
  simulateListingRetention,
  simulateAlertMatchRetention,
  simulateRateLimitRetention,
} = require('./listingRetentionService');
const { inspectRateLimitTtl } = require('../lib/rateLimitTtl');

async function inspectSampleMflix() {
  const admin = mongoose.connection.db.admin();
  const listed = await admin.listDatabases();
  const sample = (listed.databases || []).find((db) => db.name === 'sample_mflix');
  const currentDb = mongoose.connection.name;
  return {
    present: Boolean(sample),
    sizeOnDisk: sample ? sample.sizeOnDisk : 0,
    currentDatabase: currentDb,
    usedByFinal10Code: false,
    removalRequiresFounderApproval: true,
    dropped: false,
  };
}

function backupRestoreRollbackPlan() {
  return {
    beforeAnyProductionCleanup: [
      'Take a gzip mongodump of the production database and verify collection counts for users, savvytransactions, savvypoints, auctions, and alerts.',
      'Restore that dump into an isolated verification database and confirm customer balances, progression, multipliers, ledgers, and achievements match production.',
      'Record the current Railway production commit SHA and keep the dump until founder sign-off.',
    ],
    restore: [
      'Restore into an isolated database first. Do not overwrite production unless founder approval is given.',
      'Compare user balances and ledger totals before any production restore.',
    ],
    rollback: [
      'If expiration status updates must be reversed, restore the pre-change dump or set endedReason=end_time_passed rows back to active only after founder approval.',
      'If a TTL or index change misbehaves, recreate the previous non-TTL index from the backup notes. Do not drop customer collections.',
      'sample_mflix removal, listing deletion, MongoDB tier changes, and production deploys stay blocked until separate founder approval.',
    ],
  };
}

async function buildStorageRetentionReport() {
  const [expiration, listings, alerts, rateLimits, ttl, sample] = await Promise.all([
    previewEndedAuctions(),
    simulateListingRetention(),
    simulateAlertMatchRetention(),
    simulateRateLimitRetention(),
    inspectRateLimitTtl(),
    inspectSampleMflix(),
  ]);

  const active = await Auction.countDocuments({ status: 'active' });
  const ended = await Auction.countDocuments({ status: 'ended' });
  const sold = await Auction.countDocuments({ status: 'sold' });

  return {
    ok: true,
    readOnly: true,
    destructiveRetentionActive: false,
    productionCleanupAuthorized: false,
    runtime: {
      betaRetentionRuntime: isBetaRetentionRuntime(),
      database: mongoose.connection.name,
    },
    policy: getRetentionPolicy(),
    auctions: { active, ended, sold },
    expiration,
    listings,
    alerts,
    rateLimits,
    rateLimitTtl: ttl,
    sampleMflix: sample,
    backupRestoreRollback: backupRestoreRollbackPlan(),
  };
}

module.exports = {
  buildStorageRetentionReport,
  inspectSampleMflix,
  backupRestoreRollbackPlan,
};
