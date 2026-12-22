/**
 * Read-only wallet reconciliation helpers shared by the Economy Security Center
 * and the dry-run ledger plan. Never mutates balances.
 */
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const { detectSavvyBalanceConflict } = require('../lib/dataAuthority/savvyBalance');
const { proposedLiabilityUsd, POLICY } = require('../config/savvyCashbackPolicy');
const { isSavvyCashbackRedemptionEnabled } = require('../config/savvyCashbackConfig');
const { isSavvyCoreExternalWritesEnabled } = require('../config/savvyCoreConfig');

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
  const gaps = [];
  const mirrors = [];
  const lastLedgerMismatches = [];

  const issued = await SavvyTransaction.aggregate([
    {
      $match: {
        status: 'completed',
        amount: { $gt: 0 },
        source: { $nin: ['legacy_opening_backfill', 'legacy_opening_backfill_reverse'] },
      },
    },
    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  const totalIssued = issued[0] ? issued[0].total : 0;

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

module.exports = {
  walletReconciliation,
};
