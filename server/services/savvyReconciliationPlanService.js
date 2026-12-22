/**
 * Reversible, idempotent Savvy ledger reconciliation plan.
 * Dry-run by default. Production apply requires founder approval and an explicit env flag.
 * Apply never changes User.savvyPoints. Mirror repair only writes pointsBalance.
 */
const crypto = require('crypto');
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const EconomySecurityReconcileJournal = require('../models/EconomySecurityReconcileJournal');
const { walletReconciliation } = require('./economySecurityReconciliation');

const APPLY_ENV = 'SAVVY_LEDGER_RECONCILE_APPLY';
const APPLY_CONFIRM = 'FOUNDER_APPROVED_LEDGER_RECONCILE';

function gapBackfillKey(userId) {
  return `legacy_gap_backfill:${userId}`;
}

function gapReverseKey(userId) {
  return `legacy_gap_backfill_reverse:${userId}`;
}

function legacyGapBackfillKey(userId, gap) {
  return `legacy_gap_backfill:${userId}:${gap}`;
}

function mirrorSyncKey(userId, canonical) {
  return `mirror_sync:${userId}:${canonical}`;
}

function applyAllowed(confirm) {
  return process.env[APPLY_ENV] === '1' && confirm === APPLY_CONFIRM;
}

async function buildReconciliationPlan() {
  const recon = await walletReconciliation();
  const ledgerActions = [];
  for (const gap of recon.gapAccounts) {
    const first = await SavvyTransaction.findOne({ userId: gap.userId, status: 'completed' })
      .sort({ createdAt: 1, _id: 1 })
      .select('createdAt balanceBefore')
      .lean();
    ledgerActions.push({
      type: 'legacy_gap_backfill',
      userId: gap.userId,
      amount: gap.gap,
      source: 'legacy_opening_backfill',
      idempotencyKey: gapBackfillKey(gap.userId),
      reverseIdempotencyKey: gapReverseKey(gap.userId),
      countsAsNewlyEarned: false,
      triggersRewards: false,
      createdAt: first ? new Date(new Date(first.createdAt).getTime() - 1) : gap.createdAt,
      openingBalance: gap.openingBalance,
      currentBalance: gap.savvyPoints,
      ledgerSum: gap.ledgerSum,
      preservesCanonicalBalance: true,
      note:
        gap.userId && gap.openingBalance != null && gap.gap !== gap.openingBalance
          ? 'Gap equals opening balance after later unrecorded spends. Backfill uses the remaining gap so the ledger sum matches the current canonical balance.'
          : 'Insert a ledger-only opening row for Savvy earned before the canonical ledger. Canonical savvyPoints stays unchanged.',
    });
  }

  const mirrorActions = (recon.mirrorMismatches || []).map((row) => ({
    type: 'mirror_sync',
    userId: row.userId,
    canonical: row.savvyPoints,
    previousMirror: row.pointsBalance,
    nextMirror: row.savvyPoints,
    idempotencyKey: mirrorSyncKey(row.userId, row.savvyPoints),
    preservesCanonicalBalance: true,
    note: 'Deprecated pointsBalance is stale. Canonical User.savvyPoints is authoritative and is not rewritten.',
  }));

  return {
    dryRun: true,
    applied: false,
    monitoringOnly: true,
    balancesModified: false,
    canonicalBalancesPreserved: true,
    requiresFounderApproval: true,
    applyEnvFlag: APPLY_ENV,
    gapTotal: recon.gapTotal,
    gapAccounts: recon.gapAccounts.length,
    mirrorMismatches: mirrorActions.length,
    ledgerActions,
    mirrorActions,
    reversePlan: {
      ledger: ledgerActions.map((action) => ({
        userId: action.userId,
        reverseIdempotencyKey: action.reverseIdempotencyKey,
        originalIdempotencyKey: action.idempotencyKey,
        amount: -action.amount,
        preservesCanonicalBalance: true,
      })),
      mirrors: mirrorActions.map((action) => ({
        userId: action.userId,
        restoreMirror: action.previousMirror,
        preservesCanonicalBalance: true,
      })),
    },
  };
}

async function insertLedgerOnly(doc) {
  await SavvyTransaction.findOneAndUpdate(
    { idempotencyKey: doc.idempotencyKey },
    {
      $setOnInsert: {
        transactionId: crypto.randomUUID(),
        userId: doc.userId,
        source: doc.source,
        amount: doc.amount,
        balanceBefore: doc.balanceBefore,
        balanceAfter: doc.balanceAfter,
        idempotencyKey: doc.idempotencyKey,
        status: doc.status || 'completed',
        rewardType: doc.source,
        note: doc.note,
        meta: { ledgerOnly: true, reconciliation: true },
        createdAt: doc.createdAt || new Date(),
      },
    },
    { upsert: true, setDefaultsOnInsert: true }
  );
}

async function applyReconciliationPlan({ confirm } = {}) {
  if (!applyAllowed(confirm)) {
    return {
      applied: false,
      dryRun: true,
      balancesModified: false,
      canonicalBalancesPreserved: true,
      reason: 'approval_required',
    };
  }

  const existingJournal = await EconomySecurityReconcileJournal.findOne({ key: 'legacy_gap_and_mirror' }).lean();
  if (existingJournal?.status === 'applied') {
    return {
      applied: true,
      alreadyApplied: true,
      dryRun: false,
      balancesModified: false,
      canonicalBalancesPreserved: true,
      ledgerActions: existingJournal.ledgerActions?.length || 0,
      mirrorActions: existingJournal.mirrorActions?.length || 0,
    };
  }

  const plan = await buildReconciliationPlan();
  const beforeUsers = await User.find({
    _id: { $in: [...plan.ledgerActions, ...plan.mirrorActions].map((row) => row.userId) },
  })
    .select('savvyPoints lifetimePointsEarned')
    .lean();
  const beforeById = new Map(beforeUsers.map((row) => [String(row._id), row]));

  for (const action of plan.ledgerActions) {
    const existingCompleted = await SavvyTransaction.findOne({
      userId: action.userId,
      source: 'legacy_opening_backfill',
      status: 'completed',
    }).lean();
    if (existingCompleted) continue;
    await insertLedgerOnly({
      userId: action.userId,
      source: action.source,
      amount: action.amount,
      balanceBefore: 0,
      balanceAfter: action.amount,
      idempotencyKey: action.idempotencyKey,
      createdAt: action.createdAt,
      note: action.note,
    });
  }

  for (const action of plan.mirrorActions) {
    await User.updateOne({ _id: action.userId }, { $set: { pointsBalance: action.nextMirror } });
  }

  const after = await User.find({ _id: { $in: [...beforeById.keys()] } })
    .select('savvyPoints lifetimePointsEarned')
    .lean();
  for (const row of after) {
    const before = beforeById.get(String(row._id)) || {};
    if (Math.round(Number(row.savvyPoints) || 0) !== Math.round(Number(before.savvyPoints) || 0)) {
      throw new Error('Reconciliation refused to continue because a canonical balance changed.');
    }
    if (Math.round(Number(row.lifetimePointsEarned) || 0) !== Math.round(Number(before.lifetimePointsEarned) || 0)) {
      throw new Error('Reconciliation refused to continue because lifetime earned changed.');
    }
  }

  const journalLedger = plan.ledgerActions;
  const journalMirrors = plan.mirrorActions;
  await EconomySecurityReconcileJournal.findOneAndUpdate(
    { key: 'legacy_gap_and_mirror' },
    {
      $set: {
        status: 'applied',
        ledgerActions: journalLedger,
        mirrorActions: journalMirrors,
        canonicalBalancesPreserved: true,
      },
    },
    { upsert: true }
  );

  return {
    applied: true,
    dryRun: false,
    balancesModified: false,
    canonicalBalancesPreserved: true,
    ledgerActions: plan.ledgerActions.length,
    mirrorActions: plan.mirrorActions.length,
  };
}

async function reverseReconciliationPlan({ confirm } = {}) {
  if (!applyAllowed(confirm)) {
    return {
      reversed: false,
      balancesModified: false,
      canonicalBalancesPreserved: true,
      reason: 'approval_required',
    };
  }

  const journal = await EconomySecurityReconcileJournal.findOne({ key: 'legacy_gap_and_mirror' }).lean();
  const ledgerActions = journal?.ledgerActions || [];
  const mirrorActions = journal?.mirrorActions || [];
  const reverseIds = [...ledgerActions, ...mirrorActions].map((row) => row.userId);
  const beforeReverse = await User.find({ _id: { $in: reverseIds } })
    .select('savvyPoints lifetimePointsEarned')
    .lean();
  const beforeReverseById = new Map(beforeReverse.map((row) => [String(row._id), row]));
  for (const action of ledgerActions) {
    const original = await SavvyTransaction.findOne({ idempotencyKey: action.idempotencyKey }).lean();
    if (!original) continue;
    await SavvyTransaction.updateOne({ _id: original._id }, { $set: { status: 'reversed' } });
    await insertLedgerOnly({
      userId: action.userId,
      source: 'legacy_opening_backfill_reverse',
      amount: -action.amount,
      balanceBefore: action.amount,
      balanceAfter: 0,
      idempotencyKey: action.reverseIdempotencyKey,
      status: 'reversed',
      note: 'Reversal of ledger-only legacy gap backfill. Canonical balance unchanged.',
    });
  }
  for (const action of mirrorActions) {
    await User.updateOne({ _id: action.userId }, { $set: { pointsBalance: action.previousMirror } });
  }
  const afterReverse = await User.find({ _id: { $in: [...beforeReverseById.keys()] } })
    .select('savvyPoints lifetimePointsEarned')
    .lean();
  for (const row of afterReverse) {
    const before = beforeReverseById.get(String(row._id)) || {};
    if (Math.round(Number(row.savvyPoints) || 0) !== Math.round(Number(before.savvyPoints) || 0)) {
      throw new Error('Reconciliation reverse refused to continue because a canonical balance changed.');
    }
    if (Math.round(Number(row.lifetimePointsEarned) || 0) !== Math.round(Number(before.lifetimePointsEarned) || 0)) {
      throw new Error('Reconciliation reverse refused to continue because lifetime earned changed.');
    }
  }
  if (journal) {
    await EconomySecurityReconcileJournal.updateOne(
      { key: 'legacy_gap_and_mirror' },
      { $set: { status: 'reversed' } }
    );
  }
  return {
    reversed: true,
    balancesModified: false,
    canonicalBalancesPreserved: true,
  };
}

module.exports = {
  APPLY_ENV,
  APPLY_CONFIRM,
  buildReconciliationPlan,
  applyReconciliationPlan,
  reverseReconciliationPlan,
  gapBackfillKey,
};
