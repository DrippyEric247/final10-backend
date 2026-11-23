/**
 * Collector Intelligence V1 constants.
 * These categories extend Market Discovery; they do not replace the
 * microphone / vehicle / hotel research categories.
 */

const COLLECTOR_CATEGORIES = Object.freeze([
  'trading_cards',
  'sneakers',
  'watches',
  'retro_gaming',
  'electronics',
  'fashion',
  'automotive_collectibles',
  'coins',
  'comics',
  'memorabilia',
]);

const DISCOVERY_MODES = Object.freeze([
  'trending_collector_hunts',
  'undervalued_collectibles',
  'low_competition_auctions',
  'emerging_collector_markets',
  'personalized_collector_finds',
]);

const SIGNAL_KINDS = Object.freeze([
  'aggregated_search',
  'sold_comparable',
  'asking_price',
  'watch_activity',
  'bid_activity',
  'public_discussion',
  'scarcity',
  'price_history',
]);

const AUTHENTICITY_SENSITIVE = Object.freeze([
  'trading_cards',
  'sneakers',
  'watches',
  'memorabilia',
  'coins',
  'comics',
]);

const FRESH_HIGH_MS = 14 * 24 * 60 * 60 * 1000;
const FRESH_MEDIUM_MS = 45 * 24 * 60 * 60 * 1000;
const MIN_SEARCH_DEMAND = 3;
const MIN_SOLD_SAMPLE = 2;
const UNDERVALUE_GAP = 0.08;
const MAX_EXPLORATION = 2;
const LOW_COMPETITION_BIDS = 3;

module.exports = {
  COLLECTOR_CATEGORIES,
  DISCOVERY_MODES,
  SIGNAL_KINDS,
  AUTHENTICITY_SENSITIVE,
  FRESH_HIGH_MS,
  FRESH_MEDIUM_MS,
  MIN_SEARCH_DEMAND,
  MIN_SOLD_SAMPLE,
  UNDERVALUE_GAP,
  MAX_EXPLORATION,
  LOW_COMPETITION_BIDS,
};
