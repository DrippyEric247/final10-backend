/**
 * Classify Savvy credits for monitoring.
 * Ordinary activity is separated from verified jackpots, admin grants, and exceptional rewards.
 */

const JACKPOT_SOURCES = new Set(['scout_flight_championship', 'scout_flight_nuke']);
const ADMIN_SOURCES = new Set([
  'admin',
  'admin_simulate',
  'admin_perk_machine_grant',
  'fixed_admin_grant',
  'daily_streak_admin',
  'referral_manual_grant',
]);
const EXCEPTIONAL_SOURCES = new Set([
  'level_milestone',
  'level_up',
  'streak_comeback',
  'battle_pass',
  'referral_referrer',
  'referral_referee',
  'founding_tester_mission',
  'founding_tester_grand',
  'scout_flight_tournament',
]);

const PERK_JACKPOT_AMOUNT = 500;
const RECONCILIATION_SOURCES = new Set([
  'legacy_opening_backfill',
  'legacy_opening_backfill_reverse',
]);

function isReconciliationSource(source) {
  return RECONCILIATION_SOURCES.has(String(source || '').trim().toLowerCase());
}

function classifyEarning(source, amount) {
  const key = String(source || '').trim().toLowerCase();
  const value = Math.round(Number(amount) || 0);
  if (JACKPOT_SOURCES.has(key) || ((key === 'perk_machine' || key === 'perk_machine_hatch') && value >= PERK_JACKPOT_AMOUNT)) {
    return 'jackpot';
  }
  if (ADMIN_SOURCES.has(key) || key.includes('admin')) return 'admin';
  if (EXCEPTIONAL_SOURCES.has(key)) return 'exceptional';
  return 'ordinary';
}

function isVerifiedJackpot(row) {
  return classifyEarning(row?.source, row?.amount) === 'jackpot';
}

module.exports = {
  JACKPOT_SOURCES,
  ADMIN_SOURCES,
  EXCEPTIONAL_SOURCES,
  PERK_JACKPOT_AMOUNT,
  RECONCILIATION_SOURCES,
  classifyEarning,
  isVerifiedJackpot,
  isReconciliationSource,
};
