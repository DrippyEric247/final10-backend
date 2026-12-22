/**
 * Economy Security Center — read-only reconciliation plus monitoring-only flags.
 * Never bans users, confiscates points, or rewrites balances.
 */
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const EconomySecurityFlag = require('../models/EconomySecurityFlag');
const { detectSavvyBalanceConflict } = require('../lib/dataAuthority/savvyBalance');
const { proposedLiabilityUsd, POLICY } = require('../config/savvyCashbackPolicy');
const { isSavvyCashbackRedemptionEnabled } = require('../config/savvyCashbackConfig');
const { isSavvyCoreExternalWritesEnabled } = require('../config/savvyCoreConfig');
const {
  currentWindowVelocity,
  historicalWindowVelocity,
  evaluateAccountVelocity,
  velocityPolicySummary,
} = require('./savvyEarningsVelocityService');
const { SOURCE_SINGLE_TX_CEILING } = require('../config/savvyEarningsVelocityConfig');

function fingerprint(parts) {
  return parts.map((part) => String(part == null ? '' : part)).join(':');
}

async function upsertFlag(doc) {
  await EconomySecurityFlag.updateOne(
    { fingerprint: doc.fingerprint },
    {
      $setOnInsert: {
        ...doc,
        status: 'open',
        monitoringOnly: true,
      },
    },
    { upsert: true }
  );
}

async function walletReconciliation() {
  const users = await User.find({})
    .select('savvyPoints pointsBalance lifetimePointsEarned role createdAt foundingAccess betaTester')
    .lean();
  const ledger = await SavvyTransaction.aggregate([
    { $match: { status: 'completed' } },
    { $sort: { createdAt: 1, _id: 1 } },
    {
      $group: {
        _id: '$userId',
        sum: { $sum: '$amount' },
        count: { $sum: 1 },
        lastAfter: { $last: '$balanceAfter' },
        firstBefore: { $first: '$balanceBefore' },
      },
    },
  ]);
  const ledgerByUser = new Map(ledger.map((row) => [String(row._id), row]));

  let totalSavvy = 0;
  let totalIssued = 0;
  const gaps = [];
  const mirrors = [];
  const lastLedgerMismatches = [];

  const issued = await SavvyTransaction.aggregate([
    { $match: { status: 'completed', amount: { $gt: 0 } } },
    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  totalIssued = issued[0] ? issued[0].total : 0;

  for (const user of users) {
    const balance = Math.round(Number(user.savvyPoints) || 0);
    totalSavvy += balance;
    const row = ledgerByUser.get(String(user._id));
    const ledgerSum = row ? Math.round(Number(row.sum) || 0) : 0;
    const opening = row && row.firstBefore != null ? Math.round(Number(row.firstBefore) || 0) : 0;
    const expectedFromOpening = opening + ledgerSum;
    if (balance > ledgerSum) {
      gaps.push({
        userId: String(user._id),
        role: user.role || 'user',
        savvyPoints: balance,
        ledgerSum,
        gap: balance - ledgerSum,
        openingBalance: row ? opening : null,
        explainedByOpening: row ? balance === expectedFromOpening || Math.abs(balance - expectedFromOpening) <= 505 : false,
        createdAt: user.createdAt,
      });
    }
    const conflict = detectSavvyBalanceConflict(user);
    if (conflict.conflict) {
      mirrors.push({
        userId: String(user._id),
        savvyPoints: conflict.canonical,
        pointsBalance: conflict.mirror,
        delta: conflict.delta,
      });
    }
    if (row && row.lastAfter != null && Math.round(Number(row.lastAfter) || 0) !== balance) {
      lastLedgerMismatches.push({
        userId: String(user._id),
        savvyPoints: balance,
        lastLedgerBalanceAfter: Math.round(Number(row.lastAfter) || 0),
      });
    }
  }

  return {
    userCount: users.length,
    totalSavvy,
    totalIssued,
    hypotheticalCashbackUsd: proposedLiabilityUsd(totalSavvy),
    cashbackRedemptionEnabled: isSavvyCashbackRedemptionEnabled(),
    cashbackRateFinalized: POLICY.rateFinalized,
    savvyCoreExternalWritesEnabled: isSavvyCoreExternalWritesEnabled(),
    gapAccounts: gaps,
    gapTotal: gaps.reduce((sum, row) => sum + row.gap, 0),
    mirrorMismatches: mirrors,
    lastLedgerMismatches,
  };
}

async function scanMonitoringFlags() {
  const recon = await walletReconciliation();
  const created = [];

  for (const gap of recon.gapAccounts) {
    const doc = {
      userId: gap.userId,
      reason: 'ledger_gap_review',
      windowKey: null,
      severity: 'review',
      earned: gap.savvyPoints,
      legitimateMax: gap.ledgerSum,
      evidence: [gap],
      fingerprint: fingerprint(['ledger_gap_review', gap.userId, gap.gap]),
    };
    await upsertFlag(doc);
    created.push(doc.fingerprint);
  }

  for (const mirror of recon.mirrorMismatches) {
    const doc = {
      userId: mirror.userId,
      reason: 'mirror_mismatch',
      windowKey: null,
      severity: 'watch',
      earned: mirror.savvyPoints,
      legitimateMax: mirror.pointsBalance,
      evidence: [mirror],
      fingerprint: fingerprint(['mirror_mismatch', mirror.userId, mirror.delta]),
    };
    await upsertFlag(doc);
    created.push(doc.fingerprint);
  }

  const users = await User.find({}).select('_id').lean();
  for (const user of users) {
    const findings = await evaluateAccountVelocity(user._id);
    for (const finding of findings) {
      const doc = {
        userId: user._id,
        reason: 'velocity_exceeded',
        windowKey: finding.windowKey,
        severity: 'review',
        earned: finding.earned,
        legitimateMax: finding.legitimateMax,
        evidence: finding.evidence,
        fingerprint: fingerprint(['velocity_exceeded', user._id, finding.windowKey, finding.earned]),
      };
      await upsertFlag(doc);
      created.push(doc.fingerprint);
    }
  }

  const oversized = await SavvyTransaction.find({
    status: 'completed',
    amount: { $gt: 0 },
  })
    .select('userId amount source transactionId createdAt')
    .lean();
  for (const tx of oversized) {
    const ceiling = SOURCE_SINGLE_TX_CEILING[tx.source];
    if (ceiling != null && tx.amount > ceiling) {
      const doc = {
        userId: tx.userId,
        reason: 'source_ceiling_exceeded',
        windowKey: null,
        severity: 'review',
        earned: tx.amount,
        legitimateMax: ceiling,
        evidence: [
          {
            transactionId: tx.transactionId,
            source: tx.source,
            amount: tx.amount,
            createdAt: tx.createdAt,
          },
        ],
        fingerprint: fingerprint(['source_ceiling_exceeded', tx.transactionId]),
      };
      await upsertFlag(doc);
      created.push(doc.fingerprint);
    }
  }

  return {
    monitoringOnly: true,
    balancesModified: false,
    flagsUpserted: created.length,
  };
}

async function listFlags({ limit = 100 } = {}) {
  return EconomySecurityFlag.find({})
    .sort({ createdAt: -1 })
    .limit(Math.min(200, Math.max(1, Number(limit) || 100)))
    .lean();
}

async function suspiciousTransactions({ limit = 50 } = {}) {
  const flags = await EconomySecurityFlag.find({ status: 'open' })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  const evidence = [];
  for (const flag of flags) {
    for (const item of flag.evidence || []) {
      if (item && (item.transactionId || item.source)) {
        evidence.push({
          userId: String(flag.userId),
          reason: flag.reason,
          windowKey: flag.windowKey,
          ...item,
        });
      }
    }
  }
  if (evidence.length) return evidence.slice(0, limit);

  return SavvyTransaction.find({ status: 'completed', amount: { $gte: 500 } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .select('userId amount source transactionId createdAt balanceBefore balanceAfter')
    .lean();
}

async function getEconomySecuritySummary() {
  const [reconciliation, currentVelocity, historicalVelocity, flags, suspicious] = await Promise.all([
    walletReconciliation(),
    currentWindowVelocity(),
    historicalWindowVelocity(),
    listFlags({ limit: 100 }),
    suspiciousTransactions({ limit: 40 }),
  ]);
  return {
    monitoringOnly: true,
    enforcement: {
      autoBan: false,
      confiscatePoints: false,
      modifyBalances: false,
    },
    cashback: {
      redemptionEnabled: false,
      rateFinalized: false,
      proposedPointsPerDollar: 100,
      hypotheticalExposureUsd: reconciliation.hypotheticalCashbackUsd,
    },
    stockxIntegrationEnabled: false,
    policy: velocityPolicySummary(),
    reconciliation,
    currentVelocity,
    historicalVelocity,
    flags,
    suspiciousTransactions: suspicious,
  };
}

module.exports = {
  walletReconciliation,
  scanMonitoringFlags,
  listFlags,
  suspiciousTransactions,
  getEconomySecuritySummary,
};
