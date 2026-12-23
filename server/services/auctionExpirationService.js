/**
 * Mark listings ended when endTime has passed.
 *
 * Expiry is not a sale. Status becomes `ended`, never `sold`.
 * This updates listing state only; it does not delete documents.
 */

const Auction = require('../models/Auction');
const { classifyListing } = require('../lib/listingProvenance');

async function previewEndedAuctions({ now = new Date(), limit = 20 } = {}) {
  const filter = { status: 'active', endTime: { $lt: now } };
  const eligible = await Auction.countDocuments(filter);
  const sample = await Auction.find(filter)
    .select('title status endTime source listingProvenance')
    .sort({ endTime: 1 })
    .limit(limit)
    .lean();

  return {
    eligible,
    sample: sample.map((row) => ({
      id: String(row._id),
      title: row.title,
      status: row.status,
      endTime: row.endTime,
      platform: row.source?.platform || null,
      classification: classifyListing(row),
      nextStatus: 'ended',
      markedSold: false,
    })),
  };
}

async function expireEndedAuctions({ dryRun = true, now = new Date() } = {}) {
  const preview = await previewEndedAuctions({ now });
  if (dryRun) {
    return {
      dryRun: true,
      eligible: preview.eligible,
      updated: 0,
      nextStatus: 'ended',
      markedSold: false,
      sample: preview.sample,
    };
  }

  const result = await Auction.updateMany(
    { status: 'active', endTime: { $lt: now } },
    {
      $set: {
        status: 'ended',
        endedAt: now,
        endedReason: 'end_time_passed',
        lastUpdated: now,
        timeRemaining: 0,
      },
    }
  );

  return {
    dryRun: false,
    eligible: preview.eligible,
    updated: result.modifiedCount || 0,
    nextStatus: 'ended',
    markedSold: false,
  };
}

module.exports = {
  previewEndedAuctions,
  expireEndedAuctions,
};
