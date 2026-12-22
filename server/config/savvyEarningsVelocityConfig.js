/**
 * Legitimate Savvy earning ceilings for monitoring-only anti-cheat.
 * These numbers flag accounts for admin review. They never ban, confiscate, or rewrite balances.
 *
 * Stacking used for earning-class rewards:
 *   coreMultiplier cap 3.0
 *   special multiplier max(Triple Points 3, Mythic 3) = 3 under max_multiplier
 *   effective max 9
 *
 * Fixed jackpots and Perk Machine payouts are not multiplied.
 */

const { CORE_MULTIPLIER_CAP, MYTHIC_SAVVY_MULTIPLIER } = require('./savvyMultiplierConfig');

const WINDOWS = Object.freeze({
  '1m': 60 * 1000,
  '10m': 10 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
});

const EVENT_MULTIPLIER_MAX = 3;
const EFFECTIVE_MULTIPLIER_MAX = CORE_MULTIPLIER_CAP * Math.max(EVENT_MULTIPLIER_MAX, MYTHIC_SAVVY_MULTIPLIER);

/** Historical championship payout observed in production; current table max is 10,000. */
const CHAMPIONSHIP_JACKPOT_CEILING = 13500;
const PERK_SLOT_MAX = 500;
const PERK_PAID3_SLOTS = 3;
const PERK_BURST = PERK_SLOT_MAX * PERK_PAID3_SLOTS;
const LEVEL_MILESTONE = 750;
const LEVEL_UP = 500;
const STREAK_COMEBACK = 500;
const CONTRACT_BURST = 250;
const PRESTIGE_OR_SUBSCRIPTION_NOTE =
  'Prestige and subscription tiers raise earning-class payouts only up to the core and event caps.';

/**
 * Legitimate maximum Savvy an account can earn in each rolling window.
 * Jackpots, Perk bursts, milestones, contracts, and multiplied earning actions are included.
 */
const LEGITIMATE_MAX_BY_WINDOW = Object.freeze({
  '1m': CHAMPIONSHIP_JACKPOT_CEILING + PERK_BURST + LEVEL_MILESTONE + LEVEL_UP + Math.round(40 * EFFECTIVE_MULTIPLIER_MAX),
  '10m': CHAMPIONSHIP_JACKPOT_CEILING + PERK_BURST * 4 + LEVEL_MILESTONE + LEVEL_UP + STREAK_COMEBACK + CONTRACT_BURST + Math.round(120 * EFFECTIVE_MULTIPLIER_MAX),
  '1h': CHAMPIONSHIP_JACKPOT_CEILING + PERK_BURST * 12 + LEVEL_MILESTONE + LEVEL_UP + STREAK_COMEBACK + CONTRACT_BURST * 2 + Math.round(400 * EFFECTIVE_MULTIPLIER_MAX),
  '24h': CHAMPIONSHIP_JACKPOT_CEILING + 5000 + PERK_BURST * 40 + LEVEL_MILESTONE + LEVEL_UP * 2 + STREAK_COMEBACK + CONTRACT_BURST * 6 + Math.round(1200 * EFFECTIVE_MULTIPLIER_MAX),
  '7d': CHAMPIONSHIP_JACKPOT_CEILING + 10000 + PERK_BURST * 120 + LEVEL_MILESTONE * 2 + LEVEL_UP * 4 + STREAK_COMEBACK * 2 + CONTRACT_BURST * 20 + Math.round(4000 * EFFECTIVE_MULTIPLIER_MAX),
});

const SOURCE_SINGLE_TX_CEILING = Object.freeze({
  scout_flight_championship: CHAMPIONSHIP_JACKPOT_CEILING,
  perk_machine: PERK_SLOT_MAX,
  perk_machine_hatch: PERK_SLOT_MAX,
  level_milestone: LEVEL_MILESTONE,
  level_up: LEVEL_UP,
  streak_comeback: STREAK_COMEBACK,
  savvy_core_earn: 250,
  flip_listing_bonus: 45,
  admin_perk_machine_grant: 100000,
  fixed_admin_grant: 100000,
});

/**
 * Ordinary eligibility floors exclude championship jackpots and admin grants.
 * Perk Machine ordinary play can still reach several thousand Savvy in an hour.
 */
const ORDINARY_ELIGIBILITY_FLOOR = Object.freeze({
  '1m': PERK_BURST + Math.round(40 * EFFECTIVE_MULTIPLIER_MAX),
  '10m': PERK_BURST * 4 + CONTRACT_BURST + Math.round(120 * EFFECTIVE_MULTIPLIER_MAX),
  '1h': PERK_BURST * 12 + CONTRACT_BURST * 2 + Math.round(400 * EFFECTIVE_MULTIPLIER_MAX),
  '24h': PERK_BURST * 40 + CONTRACT_BURST * 6 + Math.round(1200 * EFFECTIVE_MULTIPLIER_MAX),
  '7d': PERK_BURST * 120 + CONTRACT_BURST * 20 + Math.round(4000 * EFFECTIVE_MULTIPLIER_MAX),
});

const EXCEPTIONAL_ELIGIBILITY_FLOOR = Object.freeze({
  '1m': LEVEL_MILESTONE + LEVEL_UP + STREAK_COMEBACK,
  '10m': LEVEL_MILESTONE + LEVEL_UP + STREAK_COMEBACK,
  '1h': LEVEL_MILESTONE + LEVEL_UP + STREAK_COMEBACK,
  '24h': LEVEL_MILESTONE + LEVEL_UP * 2 + STREAK_COMEBACK,
  '7d': LEVEL_MILESTONE * 2 + LEVEL_UP * 4 + STREAK_COMEBACK * 2,
});

/**
 * Alert reward farming ceilings.
 * Free accounts may hold 5 alerts, Premium 15, Pro is uncapped.
 * Each alert+auction pays once. Observed legitimate peaks sit well below these counts.
 */
const ALERT_FARMING_COUNT = Object.freeze({
  '1m': 16,
  '10m': 20,
  '1h': 36,
  '24h': 80,
  '7d': 200,
});

const ALERT_FARMING_FEW_ALERTS_7D = 120;

function legitimateMaxForWindow(windowKey) {
  return LEGITIMATE_MAX_BY_WINDOW[windowKey] || 0;
}

function ordinaryEligibilityFloor(windowKey) {
  return ORDINARY_ELIGIBILITY_FLOOR[windowKey] || 0;
}

function exceptionalEligibilityFloor(windowKey) {
  return EXCEPTIONAL_ELIGIBILITY_FLOOR[windowKey] || 0;
}

function alertFarmingCount(windowKey) {
  return ALERT_FARMING_COUNT[windowKey] || 0;
}

module.exports = {
  WINDOWS,
  CORE_MULTIPLIER_CAP,
  EVENT_MULTIPLIER_MAX,
  EFFECTIVE_MULTIPLIER_MAX,
  CHAMPIONSHIP_JACKPOT_CEILING,
  PERK_BURST,
  LEGITIMATE_MAX_BY_WINDOW,
  SOURCE_SINGLE_TX_CEILING,
  PRESTIGE_OR_SUBSCRIPTION_NOTE,
  ORDINARY_ELIGIBILITY_FLOOR,
  EXCEPTIONAL_ELIGIBILITY_FLOOR,
  ALERT_FARMING_COUNT,
  ALERT_FARMING_FEW_ALERTS_7D,
  legitimateMaxForWindow,
  ordinaryEligibilityFloor,
  exceptionalEligibilityFloor,
  alertFarmingCount,
};
