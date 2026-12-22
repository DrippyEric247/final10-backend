/**
 * Phase 3 economy security — dynamic thresholds, farming, jackpots, auto-flag, reconciliation plan.
 * Run: cd server && MONGODB_URI=mongodb://127.0.0.1:27017/final10_econ_phase3_test npm test -- economySecurityPhase3.test.js
 */
const mongoose = require('mongoose');
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const EconomySecurityFlag = require('../models/EconomySecurityFlag');
const EconomySecurityReconcileJournal = require('../models/EconomySecurityReconcileJournal');
const { creditSavvy } = require('../services/savvyBalanceService');
const { classifyEarning } = require('../config/savvyEarningClass');
const { summarizeAmounts, evaluateAccountVelocity } = require('../services/savvyEarningsVelocityService');
const {
  scanMonitoringFlags,
  evaluateAndFlagAccount,
} = require('../services/economySecurityService');
const { runAutomaticEconomySecurityScan } = require('../services/economySecurityAutoScanService');
const {
  buildReconciliationPlan,
  applyReconciliationPlan,
  reverseReconciliationPlan,
  APPLY_CONFIRM,
} = require('../services/savvyReconciliationPlanService');
const { estimateCashbackExposure } = require('../services/savvyCashbackExposureService');
const { isSavvyCashbackRedemptionEnabled } = require('../config/savvyCashbackConfig');

const MONGODB_URI = process.env.MONGODB_URI || '';
const describeReal = MONGODB_URI ? describe : describe.skip;

describe('Economy security Phase 3 — unit', () => {
  test('classifies ordinary, jackpot, admin, and exceptional rewards', () => {
    expect(classifyEarning('alert_trigger', 5)).toBe('ordinary');
    expect(classifyEarning('perk_machine', 50)).toBe('ordinary');
    expect(classifyEarning('perk_machine', 500)).toBe('jackpot');
    expect(classifyEarning('scout_flight_championship', 13500)).toBe('jackpot');
    expect(classifyEarning('fixed_admin_grant', 100)).toBe('admin');
    expect(classifyEarning('level_up', 500)).toBe('exceptional');
  });

  test('summarizeAmounts reports average, median, p95, and p99', () => {
    const stats = summarizeAmounts([5, 5, 10, 20, 100]);
    expect(stats.avg).toBe(28);
    expect(stats.median).toBe(10);
    expect(stats.p95).toBe(100);
    expect(stats.p99).toBe(100);
    expect(stats.p50).toBe(10);
  });

  test('cashback redemption stays disabled', () => {
    expect(isSavvyCashbackRedemptionEnabled()).toBe(false);
  });
});

describeReal('Economy security Phase 3 — ledger guards', () => {
  const suffix = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
  let jackpotUser;
  let farmUser;
  let gapUser;

  beforeAll(async () => {
    await mongoose.connect(MONGODB_URI);
    jackpotUser = await User.create({
      username: `p3_jackpot_${suffix}`,
      email: `p3_jackpot_${suffix}@example.com`,
      password: 'testpass123456',
      referralCode: `p3_jackpot_${suffix}`,
      savvyPoints: 0,
      pointsBalance: 0,
    });
    farmUser = await User.create({
      username: `p3_farm_${suffix}`,
      email: `p3_farm_${suffix}@example.com`,
      password: 'testpass123456',
      referralCode: `p3_farm_${suffix}`,
      savvyPoints: 0,
      pointsBalance: 0,
    });
    gapUser = await User.create({
      username: `p3_gap_${suffix}`,
      email: `p3_gap_${suffix}@example.com`,
      password: 'testpass123456',
      referralCode: `p3_gap_${suffix}`,
      savvyPoints: 250,
      pointsBalance: 40,
    });
  }, 30000);

  afterAll(async () => {
    const ids = [jackpotUser?._id, farmUser?._id, gapUser?._id].filter(Boolean);
    if (ids.length) {
      await SavvyTransaction.deleteMany({ userId: { $in: ids } });
      await EconomySecurityFlag.deleteMany({ userId: { $in: ids } });
      await EconomySecurityReconcileJournal.deleteMany({ key: 'legacy_gap_and_mirror' });
      await User.deleteMany({ _id: { $in: ids } });
    }
    delete process.env.SAVVY_LEDGER_RECONCILE_APPLY;
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

  test('a legitimate jackpot winner is not treated as farming', async () => {
    await creditSavvy(jackpotUser, {
      amount: 13500,
      source: 'scout_flight_championship',
      idempotencyKey: `p3_jackpot_${suffix}`,
    });
    const findings = await evaluateAccountVelocity(jackpotUser._id);
    expect(findings.some((row) => row.reason === 'alert_reward_farming')).toBe(false);
    expect(findings.some((row) => row.reason === 'jackpot_duplication')).toBe(false);
    const reloaded = await User.findById(jackpotUser._id);
    expect(reloaded.savvyPoints).toBe(13500);
  });

  test('duplicated jackpot payouts are flagged with transaction evidence', async () => {
    await creditSavvy(jackpotUser, {
      amount: 13500,
      source: 'scout_flight_championship',
      idempotencyKey: `p3_jackpot_dup_${suffix}`,
    });
    const findings = await evaluateAccountVelocity(jackpotUser._id);
    const dup = findings.find((row) => row.reason === 'jackpot_duplication');
    expect(dup).toBeTruthy();
    expect((dup.evidence || []).some((item) => item.transactionId)).toBe(true);
    const reloaded = await User.findById(jackpotUser._id);
    expect(reloaded.savvyPoints).toBe(27000);
  });

  test('high-volume alert farming below the window maximum is flagged', async () => {
    for (let i = 0; i < 40; i += 1) {
      await creditSavvy(farmUser, {
        amount: 5,
        source: 'alert_trigger',
        idempotencyKey: `p3_alert_${suffix}_${i}`,
      });
    }
    const findings = await evaluateAccountVelocity(farmUser._id);
    const farm = findings.find((row) => row.reason === 'alert_reward_farming');
    expect(farm).toBeTruthy();
    expect(farm.earned).toBe(200);
    expect(farm.earned).toBeLessThan(16610);
    const reloaded = await User.findById(farmUser._id);
    expect(reloaded.savvyPoints).toBe(200);
  });

  test('automatic account flagging works without an admin scan', async () => {
    const before = await User.findById(farmUser._id).lean();
    const result = await evaluateAndFlagAccount(farmUser._id, { trigger: 'credit' });
    expect(result.monitoringOnly).toBe(true);
    expect(result.balancesModified).toBe(false);
    const flags = await EconomySecurityFlag.find({ userId: farmUser._id, reason: 'alert_reward_farming' }).lean();
    expect(flags.length).toBeGreaterThan(0);
    expect((flags[0].evidence || []).some((item) => item.transactionId || item.source === 'alert_trigger')).toBe(true);
    const after = await User.findById(farmUser._id).lean();
    expect(after.savvyPoints).toBe(before.savvyPoints);
  });

  test('background auto scan flags without changing balances', async () => {
    const beforeFarm = await User.findById(farmUser._id).lean();
    const beforeJackpot = await User.findById(jackpotUser._id).lean();
    const result = await runAutomaticEconomySecurityScan({ trigger: 'test' });
    expect(result.monitoringOnly).toBe(true);
    expect(result.balancesModified).toBe(false);
    const afterFarm = await User.findById(farmUser._id).lean();
    const afterJackpot = await User.findById(jackpotUser._id).lean();
    expect(afterFarm.savvyPoints).toBe(beforeFarm.savvyPoints);
    expect(afterJackpot.savvyPoints).toBe(beforeJackpot.savvyPoints);
  });

  test('reconciliation plan is dry-run, idempotent, and reversible on local data only', async () => {
    const plan = await buildReconciliationPlan();
    expect(plan.dryRun).toBe(true);
    expect(plan.applied).toBe(false);
    expect(plan.canonicalBalancesPreserved).toBe(true);
    const gapAction = (plan.ledgerActions || []).find((row) => String(row.userId) === String(gapUser._id));
    expect(gapAction).toBeTruthy();
    expect(gapAction.amount).toBe(250);

    const refused = await applyReconciliationPlan({ confirm: 'nope' });
    expect(refused.applied).toBe(false);
    expect(refused.reason).toBe('approval_required');
    const untouched = await User.findById(gapUser._id).lean();
    expect(untouched.savvyPoints).toBe(250);
    expect(untouched.pointsBalance).toBe(40);

    process.env.SAVVY_LEDGER_RECONCILE_APPLY = '1';
    const applied = await applyReconciliationPlan({ confirm: APPLY_CONFIRM });
    expect(applied.applied).toBe(true);
    const afterApply = await User.findById(gapUser._id).lean();
    expect(afterApply.savvyPoints).toBe(250);
    expect(afterApply.pointsBalance).toBe(250);
    const ledgerAfter = await SavvyTransaction.find({ userId: gapUser._id, status: 'completed' }).lean();
    expect(ledgerAfter.reduce((sum, row) => sum + row.amount, 0)).toBe(250);

    const appliedAgain = await applyReconciliationPlan({ confirm: APPLY_CONFIRM });
    expect(appliedAgain.applied).toBe(true);
    const ledgerAgain = await SavvyTransaction.find({ userId: gapUser._id, status: 'completed' }).lean();
    expect(ledgerAgain.reduce((sum, row) => sum + row.amount, 0)).toBe(250);

    const reversed = await reverseReconciliationPlan({ confirm: APPLY_CONFIRM });
    expect(reversed.reversed).toBe(true);
    const afterReverse = await User.findById(gapUser._id).lean();
    expect(afterReverse.savvyPoints).toBe(250);
    expect(afterReverse.pointsBalance).toBe(40);
  });

  test('exposure scenarios cover the requested active-user scales', async () => {
    const exposure = await estimateCashbackExposure();
    expect(exposure.redemptionEnabled).toBe(false);
    expect(exposure.scenarios.map((row) => row.activeUsers)).toEqual([100, 1000, 10000, 100000]);
    expect(exposure.scenarios[0].policyCap.dailyUsdCapped).toBe(2500);
    expect(exposure.scenarios[0].policyCap.monthlyUsdCapped).toBe(10000);
  });

  test('admin scan remains monitoring only', async () => {
    const before = await User.findById(gapUser._id).lean();
    const result = await scanMonitoringFlags({ trigger: 'admin' });
    expect(result.balancesModified).toBe(false);
    const after = await User.findById(gapUser._id).lean();
    expect(after.savvyPoints).toBe(before.savvyPoints);
  });
});
