/**
 * Savvy Earnings Velocity Monitor.
 * Computes rolling-window earning distributions and legitimate maxima.
 * Monitoring only — never mutates wallets.
 */
const SavvyTransaction = require('../models/SavvyTransaction');
const {
  WINDOWS,
  LEGITIMATE_MAX_BY_WINDOW,
  EFFECTIVE_MULTIPLIER_MAX,
  CHAMPIONSHIP_JACKPOT_CEILING,
  PRESTIGE_OR_SUBSCRIPTION_NOTE,
  legitimateMaxForWindow,
} = require('../config/savvyEarningsVelocityConfig');

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * (sorted.length - 1)));
  return sorted[idx];
}

function summarizeAmounts(amounts) {
  const sorted = amounts.slice().sort((a, b) => a - b);
  return {
    accounts: sorted.length,
    totalIssued: sorted.reduce((sum, n) => sum + n, 0),
    max: sorted.length ? sorted[sorted.length - 1] : 0,
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p99: percentile(sorted, 99),
  };
}

async function creditsSince(since) {
  return SavvyTransaction.find({
    status: 'completed',
    amount: { $gt: 0 },
    createdAt: { $gte: since },
  })
    .select('userId amount source createdAt transactionId idempotencyKey')
    .sort({ createdAt: 1 })
    .lean();
}

function groupByUser(rows) {
  const byUser = new Map();
  for (const row of rows) {
    const key = String(row.userId);
    if (!byUser.has(key)) byUser.set(key, []);
    byUser.get(key).push(row);
  }
  return byUser;
}

function peakWindow(rows, windowMs) {
  let left = 0;
  let sum = 0;
  let best = { earned: 0, count: 0, at: null, sources: {}, evidence: [] };
  const windowRows = [];
  for (let right = 0; right < rows.length; right += 1) {
    sum += rows[right].amount;
    windowRows.push(rows[right]);
    while (rows[right].createdAt - rows[left].createdAt > windowMs) {
      sum -= rows[left].amount;
      windowRows.shift();
      left += 1;
    }
    if (sum > best.earned) {
      const sources = {};
      for (const item of windowRows) {
        sources[item.source] = (sources[item.source] || 0) + item.amount;
      }
      best = {
        earned: sum,
        count: windowRows.length,
        at: rows[right].createdAt,
        sources,
        evidence: windowRows.slice(-12).map((item) => ({
          transactionId: item.transactionId,
          source: item.source,
          amount: item.amount,
          createdAt: item.createdAt,
        })),
      };
    }
  }
  return best;
}

async function currentWindowVelocity(now = new Date()) {
  const result = {};
  for (const [windowKey, ms] of Object.entries(WINDOWS)) {
    const rows = await creditsSince(new Date(now.getTime() - ms));
    const byUser = groupByUser(rows);
    const amounts = [];
    const top = [];
    for (const [userId, userRows] of byUser.entries()) {
      const earned = userRows.reduce((sum, row) => sum + row.amount, 0);
      amounts.push(earned);
      top.push({
        userId,
        earned,
        count: userRows.length,
        legitimateMax: legitimateMaxForWindow(windowKey),
        overLegitimateMax: earned > legitimateMaxForWindow(windowKey),
      });
    }
    top.sort((a, b) => b.earned - a.earned);
    result[windowKey] = {
      ...summarizeAmounts(amounts),
      legitimateMax: legitimateMaxForWindow(windowKey),
      top: top.slice(0, 8),
    };
  }
  return result;
}

async function historicalWindowVelocity() {
  const rows = await SavvyTransaction.find({ status: 'completed', amount: { $gt: 0 } })
    .select('userId amount source createdAt transactionId')
    .sort({ createdAt: 1 })
    .lean();
  const byUser = groupByUser(rows);
  const result = {};
  for (const [windowKey, ms] of Object.entries(WINDOWS)) {
    const perAccountMax = [];
    let peak = { earned: 0, userId: null, at: null, count: 0, sources: {} };
    for (const [userId, userRows] of byUser.entries()) {
      const best = peakWindow(userRows, ms);
      perAccountMax.push(best.earned);
      if (best.earned > peak.earned) {
        peak = { ...best, userId };
      }
    }
    result[windowKey] = {
      ...summarizeAmounts(perAccountMax),
      legitimateMax: legitimateMaxForWindow(windowKey),
      peak,
    };
  }
  return result;
}

async function evaluateAccountVelocity(userId, now = new Date()) {
  const findings = [];
  for (const [windowKey, ms] of Object.entries(WINDOWS)) {
    const rows = await SavvyTransaction.find({
      userId,
      status: 'completed',
      amount: { $gt: 0 },
      createdAt: { $gte: new Date(now.getTime() - ms) },
    })
      .select('amount source createdAt transactionId')
      .sort({ createdAt: 1 })
      .lean();
    const earned = rows.reduce((sum, row) => sum + row.amount, 0);
    const legitimateMax = legitimateMaxForWindow(windowKey);
    if (earned > legitimateMax) {
      findings.push({
        windowKey,
        earned,
        legitimateMax,
        evidence: rows.slice(-20).map((row) => ({
          transactionId: row.transactionId,
          source: row.source,
          amount: row.amount,
          createdAt: row.createdAt,
        })),
      });
    }
  }
  return findings;
}

function velocityPolicySummary() {
  return {
    windows: Object.keys(WINDOWS),
    legitimateMaxByWindow: LEGITIMATE_MAX_BY_WINDOW,
    effectiveMultiplierMax: EFFECTIVE_MULTIPLIER_MAX,
    championshipJackpotCeiling: CHAMPIONSHIP_JACKPOT_CEILING,
    prestigeAndSubscription: PRESTIGE_OR_SUBSCRIPTION_NOTE,
    monitoringOnly: true,
  };
}

module.exports = {
  currentWindowVelocity,
  historicalWindowVelocity,
  evaluateAccountVelocity,
  velocityPolicySummary,
  peakWindow,
  summarizeAmounts,
};
