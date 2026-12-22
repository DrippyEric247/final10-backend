/**
 * Economy Security Center — read-only reconciliation plus monitoring-only flags.
 * Never bans users, confiscates points, or rewrites balances.
 */
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const EconomySecurityFlag = require('../models/EconomySecurityFlag');
const EconomySecurityMonitorState = require('../models/EconomySecurityMonitorState');
const { walletReconciliation } = require('./economySecurityReconciliation');
const {
  currentWindowVelocity,
  historicalWindowVelocity,
  evaluateAccountVelocity,
  velocityPolicySummary,
} = require('./savvyEarningsVelocityService');
const { SOURCE_SINGLE_TX_CEILING } = require('../config/savvyEarningsVelocityConfig');
const { buildReconciliationPlan } = require('./savvyReconciliationPlanService');
const { estimateCashbackExposure } = require('./savvyCashbackExposureService');
const { verifyJackpotEligibility } = require('./savvyJackpotEligibilityService');

function fingerprint(parts) {
  return parts.map((part) => String(part == null ? '' : part)).join(':');
}

async function upsertFlag(doc) {
  await EconomySecurityFlag.updateOne(
    { fingerprint: doc.fingerprint },
    {
      $set: {
        earned: doc.earned,
        legitimateMax: doc.legitimateMax,
        evidence: doc.evidence,
        severity: doc.severity,
        monitoringOnly: true,
      },
      $setOnInsert: {
        userId: doc.userId,
        reason: doc.reason,
        windowKey: doc.windowKey,
        fingerprint: doc.fingerprint,
        status: 'open',
      },
    },
    { upsert: true }
  );
}

async function flagFindings(userId, findings) {
  const created = [];
  for (const finding of findings) {
    const doc = {
      userId,
      reason: finding.reason || 'velocity_exceeded',
      windowKey: finding.windowKey,
      severity:
        finding.reason === 'alert_reward_farming' ||
        finding.reason === 'jackpot_duplication' ||
        finding.reason === 'jackpot_eligibility_exceeded' ||
        finding.reason === 'jackpot_eligibility_unverified' ||
        finding.reason === 'jackpot_event_id_invalid'
          ? 'review'
          : 'watch',
      earned: finding.earned,
      legitimateMax: finding.legitimateMax,
      evidence: finding.evidence || [],
      fingerprint: fingerprint([
        finding.reason || 'velocity_exceeded',
        userId,
        finding.windowKey,
      ]),
    };
    await upsertFlag(doc);
    created.push(doc.fingerprint);
  }
  return created;
}

async function evaluateAndFlagAccount(userId, { trigger = 'credit' } = {}) {
  const findings = await evaluateAccountVelocity(userId);
  const jackpotFindings = await verifyJackpotEligibility({ userId });
  const created = await flagFindings(userId, [...findings, ...jackpotFindings]);
  if (created.length) {
    await EconomySecurityMonitorState.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          lastRunAt: new Date(),
          lastTrigger: trigger,
          lastResult: { flagsUpserted: created.length, userId: String(userId), monitoringOnly: true },
          monitoringOnly: true,
        },
      },
      { upsert: true }
    );
  }
  return { monitoringOnly: true, balancesModified: false, flagsUpserted: created.length, findings };
}

async function scanMonitoringFlags({ trigger = 'admin' } = {}) {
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
    const flagged = await flagFindings(user._id, findings);
    created.push(...flagged);
  }

  const jackpotFindings = await verifyJackpotEligibility();
  for (const finding of jackpotFindings) {
    const flagged = await flagFindings(finding.userId, [finding]);
    created.push(...flagged);
  }

  const oversized = await SavvyTransaction.find({
    status: 'completed',
    amount: { $gt: 0 },
    source: { $nin: ['legacy_opening_backfill', 'legacy_opening_backfill_reverse'] },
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

  const result = {
    monitoringOnly: true,
    balancesModified: false,
    flagsUpserted: created.length,
    trigger,
  };
  await EconomySecurityMonitorState.findOneAndUpdate(
    { key: 'default' },
    {
      $set: {
        lastRunAt: new Date(),
        lastTrigger: trigger,
        lastResult: result,
        monitoringOnly: true,
      },
    },
    { upsert: true }
  );
  return result;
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

async function getMonitorState() {
  const state = await EconomySecurityMonitorState.findOne({ key: 'default' }).lean();
  return {
    automaticFlagging: true,
    requiresAdminScan: false,
    lastRunAt: state?.lastRunAt || null,
    lastTrigger: state?.lastTrigger || null,
    lastResult: state?.lastResult || null,
    monitoringOnly: true,
  };
}

async function getEconomySecuritySummary() {
  const [reconciliation, currentVelocity, historicalVelocity, flags, suspicious, plan, exposure, monitor] =
    await Promise.all([
      walletReconciliation(),
      currentWindowVelocity(),
      historicalWindowVelocity(),
      listFlags({ limit: 100 }),
      suspiciousTransactions({ limit: 40 }),
      buildReconciliationPlan(),
      estimateCashbackExposure(),
      getMonitorState(),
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
    monitor,
    reconciliation,
    reconciliationPlan: plan,
    cashbackExposure: exposure,
    currentVelocity,
    historicalVelocity,
    flags,
    suspiciousTransactions: suspicious,
  };
}

module.exports = {
  walletReconciliation,
  scanMonitoringFlags,
  evaluateAndFlagAccount,
  listFlags,
  suspiciousTransactions,
  getEconomySecuritySummary,
  getMonitorState,
};
