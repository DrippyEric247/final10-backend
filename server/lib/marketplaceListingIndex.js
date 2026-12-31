/**
 * Unique marketplace identity for auction cache rows.
 * Production apply stays off until founder approval.
 */

const INDEX_NAME = 'auction_marketplace_identity';
const INDEX_SPEC = { 'source.platform': 1, 'source.externalId': 1 };

function connectedDatabaseName() {
  try {
    const mongoose = require('mongoose');
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      return String(mongoose.connection.name || '');
    }
  } catch (_err) {
    // Index checks can run before Mongo is connected.
  }
  return '';
}

function envFlag(name) {
  const raw = String(process.env[name] || '').trim().toLowerCase();
  return raw === 'true' || raw === '1';
}

function canApplyMarketplaceUniqueIndex() {
  // Never create the unique index during ordinary boot or ingest.
  // An approved migration sets MARKETPLACE_UNIQUE_INDEX_APPLY=true after a dry run.
  if (!envFlag('MARKETPLACE_UNIQUE_INDEX_APPLY')) return false;
  return Boolean(connectedDatabaseName());
}

async function inspectMarketplaceListingIndex() {
  const mongoose = require('mongoose');
  const collection = mongoose.connection.db.collection('auctions');
  const indexes = await collection.indexes();
  const unique = indexes.find((idx) => idx.name === INDEX_NAME) || null;
  const duplicateGroups = await collection
    .aggregate([
      { $match: { 'source.externalId': { $exists: true, $nin: [null, ''] } } },
      {
        $group: {
          _id: { platform: '$source.platform', externalId: '$source.externalId' },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
      { $count: 'duplicateGroups' },
    ])
    .toArray();
  return {
    database: connectedDatabaseName(),
    uniquePresent: Boolean(unique && unique.unique),
    uniqueIndex: unique,
    duplicateGroups: duplicateGroups[0]?.duplicateGroups || 0,
  };
}

async function ensureMarketplaceListingIndex({ apply = canApplyMarketplaceUniqueIndex() } = {}) {
  const inspection = await inspectMarketplaceListingIndex();
  if (!apply) {
    return { ...inspection, applied: false, pending: !inspection.uniquePresent };
  }
  if (inspection.duplicateGroups > 0) {
    return {
      ...inspection,
      applied: false,
      pending: true,
      reason: 'duplicate_marketplace_ids',
    };
  }
  if (inspection.uniquePresent) {
    return { ...inspection, applied: false, pending: false };
  }
  const mongoose = require('mongoose');
  await mongoose.connection.db.collection('auctions').createIndex(INDEX_SPEC, {
    unique: true,
    sparse: true,
    name: INDEX_NAME,
  });
  return {
    ...(await inspectMarketplaceListingIndex()),
    applied: true,
    pending: false,
  };
}

module.exports = {
  INDEX_NAME,
  canApplyMarketplaceUniqueIndex,
  inspectMarketplaceListingIndex,
  ensureMarketplaceListingIndex,
};
