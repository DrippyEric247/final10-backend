/**
 * Collect listing identifiers that must survive retention because a customer
 * or permanent record still points at them.
 */

const Alert = require('../models/Alert');
const User = require('../models/User');
const CanonicalDealSnapshot = require('../models/CanonicalDealSnapshot');
const DealRewardState = require('../models/DealRewardState');
const ProgressionScanDeck = require('../models/ProgressionScanDeck');
const ProgressionActionToken = require('../models/ProgressionActionToken');
const PromotedListing = require('../models/PromotedListing');
const DealShareEvent = require('../models/DealShareEvent');

function addId(set, value) {
  if (value == null) return;
  const id = String(value).trim();
  if (id) set.add(id);
}

async function collectPreservedListingIds() {
  const ids = new Set();

  const alerts = await Alert.find({ 'matches.0': { $exists: true } })
    .select('matches.auction')
    .lean();
  for (const alert of alerts) {
    for (const match of alert.matches || []) addId(ids, match.auction);
  }

  const users = await User.find({
    $or: [
      { 'watchlist.0': { $exists: true } },
      { 'dealCardCollection.0': { $exists: true } },
      { 'notifications.listingId': { $exists: true, $ne: '' } },
    ],
  })
    .select('watchlist.listingId dealCardCollection.listingId notifications.listingId')
    .lean();
  for (const user of users) {
    for (const row of user.watchlist || []) addId(ids, row.listingId);
    for (const row of user.dealCardCollection || []) addId(ids, row.listingId);
    for (const row of user.notifications || []) addId(ids, row.listingId);
  }

  const snapshots = await CanonicalDealSnapshot.find({}).select('listingId dealId').lean();
  for (const row of snapshots) {
    addId(ids, row.listingId);
    addId(ids, row.dealId);
  }

  const rewards = await DealRewardState.find({}).select('listingId').lean();
  for (const row of rewards) addId(ids, row.listingId);

  const decks = await ProgressionScanDeck.find({}).select('listingIds').lean();
  for (const deck of decks) {
    for (const listingId of deck.listingIds || []) addId(ids, listingId);
  }

  const tokens = await ProgressionActionToken.find({}).select('listingId').lean();
  for (const row of tokens) addId(ids, row.listingId);

  try {
    const promoted = await PromotedListing.find({}).select('listingId').lean();
    for (const row of promoted) addId(ids, row.listingId);
  } catch (_err) {
    // Optional collection in some environments.
  }

  try {
    const shares = await DealShareEvent.find({ listingId: { $ne: null } }).select('listingId').lean();
    for (const row of shares) addId(ids, row.listingId);
  } catch (_err) {
    // Optional collection in some environments.
  }

  return ids;
}

function listingIsPreserved(listing, preservedIds) {
  if (!listing || !preservedIds) return false;
  const candidates = [
    listing._id,
    listing.id,
    listing.source?.externalId,
    listing.listingId,
  ];
  return candidates.some((value) => value != null && preservedIds.has(String(value)));
}

module.exports = {
  collectPreservedListingIds,
  listingIsPreserved,
};
