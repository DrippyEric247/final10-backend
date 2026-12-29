/**
 * Dry-run first unique marketplace index migration.
 *
 * Default mode inspects duplicate source.platform + source.externalId groups
 * and reports whether the unique sparse index can be created safely.
 * Apply requires MARKETPLACE_UNIQUE_INDEX_APPLY=true and zero duplicates.
 * This script never deletes auction or customer records.
 */

const mongoose = require('mongoose');
const {
  inspectMarketplaceListingIndex,
  ensureMarketplaceListingIndex,
  canApplyMarketplaceUniqueIndex,
} = require('../lib/marketplaceListingIndex');

(async () => {
  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) {
    console.error('MONGODB_URI is required');
    process.exit(1);
  }
  await mongoose.connect(uri);
  const inspection = await inspectMarketplaceListingIndex();
  const applyRequested = canApplyMarketplaceUniqueIndex();
  let applyResult = null;
  if (applyRequested) {
    applyResult = await ensureMarketplaceListingIndex({ apply: true });
  }
  const report = {
    dryRun: !applyRequested,
    applyRequested,
    database: inspection.database,
    uniquePresent: inspection.uniquePresent,
    duplicateGroups: inspection.duplicateGroups,
    safeToApply: inspection.duplicateGroups === 0,
    applyResult,
    notes: [
      'Do not apply the unique index while duplicate marketplace IDs exist.',
      'Set MARKETPLACE_UNIQUE_INDEX_APPLY=true only after founder approval of this dry run.',
      'This migration does not delete listings or customer records.',
    ],
  };
  console.log(JSON.stringify(report, null, 2));
  await mongoose.disconnect();
  if (inspection.duplicateGroups > 0) process.exit(2);
})().catch(async (err) => {
  console.error(String(err && err.message ? err.message : err));
  try { await mongoose.disconnect(); } catch (_e) {}
  process.exit(1);
});
