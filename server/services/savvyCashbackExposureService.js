/**
 * Planning-only cashback exposure.
 * 100 Savvy Points = $1. Redemption stays disabled.
 */
const SavvyTransaction = require('../models/SavvyTransaction');
const { classifyEarning } = require('../config/savvyEarningClass');
const { POLICY, proposedLiabilityUsd } = require('../config/savvyCashbackPolicy');

const USER_SCENARIOS = [100, 1000, 10000, 100000];

function usdFromSavvy(points) {
  return proposedLiabilityUsd(points);
}

async function observedIssuanceRates(now = new Date()) {
  const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const since180 = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);
  const rows = await SavvyTransaction.find({
    status: 'completed',
    amount: { $gt: 0 },
    createdAt: { $gte: since180 },
  })
    .select('userId amount source createdAt')
    .lean();

  const last30 = rows.filter((row) => new Date(row.createdAt) >= since30);
  const earners30 = new Set(last30.map((row) => String(row.userId)));
  const issued30 = last30.reduce((sum, row) => sum + row.amount, 0);
  const ordinary30 = last30
    .filter((row) => classifyEarning(row.source, row.amount) === 'ordinary')
    .reduce((sum, row) => sum + row.amount, 0);

  const byMonth = new Map();
  for (const row of rows) {
    const month = new Date(row.createdAt).toISOString().slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, { total: 0, ordinary: 0, accounts: new Set() });
    const bucket = byMonth.get(month);
    bucket.total += row.amount;
    if (classifyEarning(row.source, row.amount) === 'ordinary') bucket.ordinary += row.amount;
    bucket.accounts.add(String(row.userId));
  }

  let engagedMonth = null;
  for (const [month, bucket] of byMonth.entries()) {
    if (!engagedMonth || bucket.accounts.size > engagedMonth.accounts) {
      engagedMonth = {
        month,
        total: bucket.total,
        ordinary: bucket.ordinary,
        accounts: bucket.accounts.size,
      };
    }
  }

  const activeEarners30 = earners30.size;
  const currentDailySavvyPerActive = activeEarners30
    ? issued30 / 30 / activeEarners30
    : 0;
  const engagedDailySavvyPerActive = engagedMonth && engagedMonth.accounts
    ? engagedMonth.ordinary / 30 / engagedMonth.accounts
    : 0;

  return {
    last30Issued: issued30,
    last30Ordinary: ordinary30,
    last30ActiveEarners: activeEarners30,
    currentDailySavvyPerActive: Math.round(currentDailySavvyPerActive * 100) / 100,
    engagedMonth,
    engagedDailySavvyPerActive: Math.round(engagedDailySavvyPerActive * 100) / 100,
  };
}

function scenarioRow(activeUsers, dailySavvyPerUser, monthlySavvyPerUser) {
  const dailyUsdUncapped = usdFromSavvy(dailySavvyPerUser * activeUsers);
  const monthlyUsdUncapped = usdFromSavvy(monthlySavvyPerUser * activeUsers);
  const dailyUsdCapped = Math.min(dailyUsdUncapped, activeUsers * POLICY.funding.perUserDailyCashbackUsdCap);
  const monthlyUsdCapped = Math.min(monthlyUsdUncapped, activeUsers * POLICY.funding.perUserMonthlyCashbackUsdCap);
  return {
    activeUsers,
    dailySavvyPerUser: Math.round(dailySavvyPerUser * 100) / 100,
    monthlySavvyPerUser: Math.round(monthlySavvyPerUser * 100) / 100,
    dailyUsdUncapped,
    monthlyUsdUncapped,
    dailyUsdCapped: Number(dailyUsdCapped.toFixed(2)),
    monthlyUsdCapped: Number(monthlyUsdCapped.toFixed(2)),
    dailyCapUsd: POLICY.funding.perUserDailyCashbackUsdCap,
    monthlyCapUsd: POLICY.funding.perUserMonthlyCashbackUsdCap,
  };
}

async function estimateCashbackExposure(now = new Date()) {
  const observed = await observedIssuanceRates(now);
  const currentDaily = observed.currentDailySavvyPerActive;
  const engagedDaily = observed.engagedDailySavvyPerActive;
  const capDailySavvy = POLICY.funding.perUserDailyCashbackUsdCap * POLICY.proposedPointsPerDollar;
  const capMonthlySavvy = POLICY.funding.perUserMonthlyCashbackUsdCap * POLICY.proposedPointsPerDollar;

  return {
    planningRate: '100 Savvy Points = $1',
    redemptionEnabled: false,
    rateFinalized: false,
    observed,
    scenarios: USER_SCENARIOS.map((activeUsers) => ({
      activeUsers,
      currentObserved: scenarioRow(activeUsers, currentDaily, currentDaily * 30),
      engagedOrdinary: scenarioRow(activeUsers, engagedDaily, engagedDaily * 30),
      policyCap: scenarioRow(activeUsers, capDailySavvy, capMonthlySavvy),
    })),
  };
}

module.exports = {
  USER_SCENARIOS,
  estimateCashbackExposure,
  observedIssuanceRates,
};
