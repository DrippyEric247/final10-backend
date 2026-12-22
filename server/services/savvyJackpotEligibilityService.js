/**
 * Verify jackpot credits against original award eligibility and unique event IDs.
 * Monitoring only. Never mutates wallets.
 */
const SavvyTransaction = require('../models/SavvyTransaction');
const ScoutFlightChampionshipReward = require('../models/ScoutFlightChampionshipReward');
const { EFFECTIVE_MULTIPLIER_MAX, CHAMPIONSHIP_JACKPOT_CEILING } = require('../config/savvyEarningsVelocityConfig');
const { PERK_JACKPOT_AMOUNT } = require('../config/savvyEarningClass');

const BETA_BASE_BY_RANK = Object.freeze({ 1: 10000, 2: 5000, 3: 2500 });
const MONTHLY_BASE_BY_RANK = Object.freeze({ 1: 5000, 2: 2500, 3: 1000 });
/** Historical beta-table seasons paid the 10,000 first-place base. */
const HISTORICAL_BETA_SEASONS = new Set(['2026-07', '2026-08', '2026-09']);

function championshipEventId(seasonId, userId) {
  return `scout_flight_championship:${seasonId}:${userId}`;
}

function eligibleChampionshipBase(seasonId, rank, isBetaSeason) {
  const table = isBetaSeason || HISTORICAL_BETA_SEASONS.has(String(seasonId))
    ? BETA_BASE_BY_RANK
    : MONTHLY_BASE_BY_RANK;
  return table[Number(rank)] || 0;
}

function parseChampionshipKey(key) {
  const match = String(key || '').match(/^scout_flight_championship:([^:]+):([a-f0-9]{24})$/i);
  if (!match) return null;
  return { seasonId: match[1], userId: match[2] };
}

async function verifyJackpotEligibility({ userId = null } = {}) {
  const txQuery = {
    status: 'completed',
    amount: { $gt: 0 },
    source: { $in: ['scout_flight_championship', 'perk_machine', 'perk_machine_hatch', 'scout_flight_nuke'] },
  };
  if (userId) txQuery.userId = userId;

  const credits = await SavvyTransaction.find(txQuery)
    .select('userId amount source idempotencyKey transactionId createdAt meta')
    .lean();
  const findings = [];
  const seenChampionshipKeys = new Map();

  for (const tx of credits) {
    if (tx.source === 'scout_flight_championship') {
      const parsed = parseChampionshipKey(tx.idempotencyKey);
      const reward = await ScoutFlightChampionshipReward.findOne({
        savvyIdempotencyKey: tx.idempotencyKey,
      }).lean();
      const evidence = [{
        transactionId: tx.transactionId,
        source: tx.source,
        amount: tx.amount,
        createdAt: tx.createdAt,
        idempotencyKey: tx.idempotencyKey,
      }];

      if (!parsed || parsed.userId !== String(tx.userId) || tx.idempotencyKey !== championshipEventId(parsed.seasonId, parsed.userId)) {
        findings.push({
          userId: tx.userId,
          reason: 'jackpot_event_id_invalid',
          windowKey: 'event',
          earned: tx.amount,
          legitimateMax: CHAMPIONSHIP_JACKPOT_CEILING,
          evidence,
        });
        continue;
      }

      const prior = seenChampionshipKeys.get(tx.idempotencyKey);
      if (prior) {
        findings.push({
          userId: tx.userId,
          reason: 'jackpot_duplication',
          windowKey: 'event',
          earned: tx.amount,
          legitimateMax: prior.amount,
          evidence: [...evidence, prior],
        });
      } else {
        seenChampionshipKeys.set(tx.idempotencyKey, evidence[0]);
      }

      if (!reward) {
        findings.push({
          userId: tx.userId,
          reason: 'jackpot_eligibility_unverified',
          windowKey: 'event',
          earned: tx.amount,
          legitimateMax: 0,
          evidence,
        });
        continue;
      }

      const base = eligibleChampionshipBase(reward.seasonId, reward.rank, reward.isBetaSeason);
      const maxEligible = Math.min(CHAMPIONSHIP_JACKPOT_CEILING, Math.round(base * EFFECTIVE_MULTIPLIER_MAX));
      if (base <= 0 || tx.amount > maxEligible || String(reward.userId) !== String(tx.userId)) {
        findings.push({
          userId: tx.userId,
          reason: 'jackpot_eligibility_exceeded',
          windowKey: 'event',
          earned: tx.amount,
          legitimateMax: maxEligible,
          evidence: [{
            ...evidence[0],
            seasonId: reward.seasonId,
            rank: reward.rank,
            baseAmount: base,
          }],
        });
      }
      continue;
    }

    if (tx.source === 'scout_flight_nuke') {
      const key = String(tx.idempotencyKey || '');
      if (!key.startsWith('scout_flight_nuke:')) {
        findings.push({
          userId: tx.userId,
          reason: 'jackpot_event_id_invalid',
          windowKey: 'event',
          earned: tx.amount,
          legitimateMax: tx.amount,
          evidence: [{
            transactionId: tx.transactionId,
            source: tx.source,
            amount: tx.amount,
            createdAt: tx.createdAt,
            idempotencyKey: tx.idempotencyKey,
          }],
        });
      }
      continue;
    }

    if ((tx.source === 'perk_machine' || tx.source === 'perk_machine_hatch') && tx.amount >= PERK_JACKPOT_AMOUNT) {
      const key = String(tx.idempotencyKey || '');
      if (!key.startsWith('perk_machine:') || tx.amount > PERK_JACKPOT_AMOUNT) {
        findings.push({
          userId: tx.userId,
          reason: tx.amount > PERK_JACKPOT_AMOUNT ? 'jackpot_eligibility_exceeded' : 'jackpot_event_id_invalid',
          windowKey: 'event',
          earned: tx.amount,
          legitimateMax: PERK_JACKPOT_AMOUNT,
          evidence: [{
            transactionId: tx.transactionId,
            source: tx.source,
            amount: tx.amount,
            createdAt: tx.createdAt,
            idempotencyKey: tx.idempotencyKey,
          }],
        });
      }
    }
  }

  return findings;
}

module.exports = {
  verifyJackpotEligibility,
  championshipEventId,
  eligibleChampionshipBase,
  parseChampionshipKey,
};
