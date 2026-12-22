/**
 * Final Savvy Economy Security validation.
 * Isolated local database only. Never points at production.
 * Run: cd server && MONGODB_URI=mongodb://127.0.0.1:27017/final10_econ_final_test npm test -- economySecurityFinalValidation.test.js --testTimeout=120000
 */
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Alert = require('../models/Alert');
const Auction = require('../models/Auction');
const SavvyTransaction = require('../models/SavvyTransaction');
const EconomySecurityFlag = require('../models/EconomySecurityFlag');
const EconomySecurityReconcileJournal = require('../models/EconomySecurityReconcileJournal');
const ScoutFlightChampionshipReward = require('../models/ScoutFlightChampionshipReward');
const { creditSavvy } = require('../services/savvyBalanceService');
const { classifyEarning, isReconciliationSource } = require('../config/savvyEarningClass');
const {
  evaluateAccountVelocity,
  earlyWarningFindings,
} = require('../services/savvyEarningsVelocityService');
const {
  scanMonitoringFlags,
  evaluateAndFlagAccount,
} = require('../services/economySecurityService');
const { runAutomaticEconomySecurityScan } = require('../services/economySecurityAutoScanService');
const {
  buildReconciliationPlan,
  applyReconciliationPlan,
  reverseReconciliationPlan,
  gapBackfillKey,
  APPLY_CONFIRM,
} = require('../services/savvyReconciliationPlanService');
const { walletReconciliation } = require('../services/economySecurityReconciliation');
const {
  verifyJackpotEligibility,
  championshipEventId,
} = require('../services/savvyJackpotEligibilityService');
const {
  deliverAlertMatch,
  listingSavvyIdempotencyKey,
  savvyIdempotencyKey,
} = require('../services/alertDeliveryService');
const { isSavvyCashbackRedemptionEnabled } = require('../config/savvyCashbackConfig');
const economySecurityRoutes = require('../routes/economySecurityRoutes');

const MONGODB_URI = process.env.MONGODB_URI || '';
const describeReal = MONGODB_URI ? describe : describe.skip;

const PRODUCTION_LIKE_STATS = {
  '1m': { p95: 90, median: 5, p99: 825 },
  '10m': { p95: 140, median: 5, p99: 3050 },
  '1h': { p95: 155, median: 5, p99: 7225 },
  '24h': { p95: 415, median: 5, p99: 7225 },
  '7d': { p95: 1475, median: 5, p99: 7225 },
};

const CHEATER_REASONS = new Set([
  'velocity_exceeded',
  'ordinary_velocity_exceeded',
  'jackpot_duplication',
  'jackpot_eligibility_exceeded',
  'jackpot_eligibility_unverified',
  'jackpot_event_id_invalid',
  'alert_reward_farming',
  'repeated_below_max_earnings',
  'exceptional_eligibility_exceeded',
  'source_ceiling_exceeded',
]);

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET);
}

async function createUser(fields) {
  const suffix = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
  return User.create({
    username: fields.username || `final_${suffix}`,
    email: fields.email || `final_${suffix}@example.com`,
    password: 'testpass123456',
    referralCode: fields.referralCode || `final_${suffix}`,
    savvyPoints: fields.savvyPoints || 0,
    pointsBalance: fields.pointsBalance != null ? fields.pointsBalance : fields.savvyPoints || 0,
    lifetimePointsEarned: fields.lifetimePointsEarned || 0,
    role: fields.role || 'user',
    foundingAccess: fields.foundingAccess || false,
    betaTester: fields.betaTester || false,
    alertEmailOnMatch: false,
  });
}

async function createAuction(fields) {
  const now = Date.now();
  return Auction.create({
    title: fields.title,
    description: fields.description || fields.title,
    category: 'collectibles',
    condition: 'good',
    startingPrice: fields.currentBid || 10,
    currentBid: fields.currentBid || 10,
    status: 'active',
    startTime: new Date(now - 60 * 60 * 1000),
    endTime: new Date(now + 60 * 60 * 1000),
    source: fields.source,
    aiScore: { dealPotential: 90 },
  });
}

async function seedOrdinaryDays(user, { days, perDayCount, amount, prefix }) {
  for (let day = 0; day < days; day += 1) {
    for (let i = 0; i < perDayCount; i += 1) {
      await creditSavvy(user, {
        amount,
        source: 'perk_machine',
        idempotencyKey: `${prefix}_${day}_${i}`,
      });
    }
    const when = new Date(Date.now() - day * 24 * 60 * 60 * 1000 - 60 * 60 * 1000);
    await SavvyTransaction.collection.updateMany(
      { userId: user._id, idempotencyKey: new RegExp(`^${prefix}_${day}_`) },
      { $set: { createdAt: when } }
    );
  }
}

describe('Economy security final validation — unit', () => {
  test('cashback redemption stays disabled', () => {
    expect(isSavvyCashbackRedemptionEnabled()).toBe(false);
  });

  test('reconciliation sources are excluded from newly earned classification helpers', () => {
    expect(isReconciliationSource('legacy_opening_backfill')).toBe(true);
    expect(isReconciliationSource('legacy_opening_backfill_reverse')).toBe(true);
    expect(isReconciliationSource('alert_trigger')).toBe(false);
    expect(classifyEarning('perk_machine', 50)).toBe('ordinary');
  });

  test('listing Savvy keys collapse duplicate listing documents for one customer', () => {
    const userId = 'user1';
    const a = { _id: 'auc1', source: { platform: 'ebay', externalId: 'listing-9' } };
    const b = { _id: 'auc2', source: { platform: 'ebay', externalId: 'listing-9' } };
    expect(listingSavvyIdempotencyKey(userId, a)).toBe(listingSavvyIdempotencyKey(userId, b));
    expect(savvyIdempotencyKey('a1', 'x1')).toBe('alert_trigger:a1:x1');
  });

  test('reconciliation backfill keys are per user, not per gap amount', () => {
    expect(gapBackfillKey('abc')).toBe('legacy_gap_backfill:abc');
    expect(gapBackfillKey('abc')).not.toContain(':250');
  });

  test('early warning fires for repeated unusual ordinary days still below the soft max', () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const rows = [];
    for (let day = 0; day < 3; day += 1) {
      for (let i = 0; i < 10; i += 1) {
        rows.push({
          amount: 300,
          source: 'perk_machine',
          createdAt: new Date(now.getTime() - day * 24 * 60 * 60 * 1000 - 60 * 60 * 1000),
          transactionId: `farm_${day}_${i}`,
        });
      }
    }
    const findings = earlyWarningFindings(rows, PRODUCTION_LIKE_STATS, now);
    expect(findings).toHaveLength(1);
    expect(findings[0].reason).toBe('ordinary_early_warning');
    expect(findings[0].earned).toBe(9000);
    expect(findings[0].earned).toBeLessThan(180000);
  });

  test('a single legitimate Perk peak day does not early-warn', () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const rows = Array.from({ length: 12 }, (_, i) => ({
      amount: 600,
      source: 'perk_machine',
      createdAt: new Date(now.getTime() - 60 * 60 * 1000),
      transactionId: `perk_${i}`,
    }));
    expect(earlyWarningFindings(rows, PRODUCTION_LIKE_STATS, now)).toEqual([]);
  });
});

describeReal('Economy security final validation — isolated database', () => {
  const createdIds = [];
  let ordinaryUser;
  let jackpotUser;
  let founderUser;
  let farmUser;
  let alertUser;
  let gapUser;
  let adminUser;
  let stressUser;

  beforeAll(async () => {
    process.env.ALERT_EMAIL_DEFAULT = 'false';
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'econ-final-validation-test-secret-key';
    await mongoose.connect(MONGODB_URI);
    await mongoose.connection.dropDatabase();

    ordinaryUser = await createUser({ username: 'final_ordinary' });
    jackpotUser = await createUser({ username: 'final_jackpot' });
    founderUser = await createUser({
      username: 'final_founder',
      foundingAccess: true,
      betaTester: true,
      role: 'admin',
    });
    farmUser = await createUser({ username: 'final_farm' });
    alertUser = await createUser({ username: 'final_alert' });
    gapUser = await createUser({
      username: 'final_gap',
      savvyPoints: 400,
      pointsBalance: 12,
      lifetimePointsEarned: 0,
    });
    adminUser = await createUser({ username: 'final_admin', role: 'admin' });
    stressUser = await createUser({ username: 'final_stress' });
    createdIds.push(
      ordinaryUser._id,
      jackpotUser._id,
      founderUser._id,
      farmUser._id,
      alertUser._id,
      gapUser._id,
      adminUser._id,
      stressUser._id
    );
  }, 30000);

  afterAll(async () => {
    delete process.env.SAVVY_LEDGER_RECONCILE_APPLY;
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  test('repeated unusual ordinary earnings below the soft max raise an early warning', async () => {
    await seedOrdinaryDays(farmUser, {
      days: 3,
      perDayCount: 10,
      amount: 300,
      prefix: 'final_farm',
    });
    const findings = await evaluateAccountVelocity(farmUser._id, new Date(), PRODUCTION_LIKE_STATS);
    const warning = findings.find((row) => row.reason === 'ordinary_early_warning');
    expect(warning).toBeTruthy();
    expect(warning.earned).toBeGreaterThan(7225);
    expect(findings.some((row) => row.reason === 'ordinary_velocity_exceeded')).toBe(false);
    const flagged = await evaluateAndFlagAccount(farmUser._id, { trigger: 'credit' });
    expect(flagged.monitoringOnly).toBe(true);
    expect(flagged.balancesModified).toBe(false);
  });

  test('normal users, legitimate jackpot winners, and founder accounts are not classified as cheaters', async () => {
    await creditSavvy(ordinaryUser, {
      amount: 5,
      source: 'daily_task',
      idempotencyKey: 'final_ordinary_daily',
    });

    const jackpotKey = championshipEventId('2026-08', jackpotUser._id);
    await ScoutFlightChampionshipReward.create({
      seasonId: '2026-08',
      userId: jackpotUser._id,
      rank: 1,
      savvyGranted: 10000,
      savvyIdempotencyKey: jackpotKey,
      isBetaSeason: true,
    });
    await creditSavvy(jackpotUser, {
      amount: 13500,
      source: 'scout_flight_championship',
      idempotencyKey: jackpotKey,
    });

    const founderKey = championshipEventId('2026-09', founderUser._id);
    await ScoutFlightChampionshipReward.create({
      seasonId: '2026-09',
      userId: founderUser._id,
      rank: 1,
      savvyGranted: 10000,
      savvyIdempotencyKey: founderKey,
      isBetaSeason: true,
    });
    await creditSavvy(founderUser, {
      amount: 13500,
      source: 'scout_flight_championship',
      idempotencyKey: founderKey,
    });
    await creditSavvy(founderUser, {
      amount: 500,
      source: 'perk_machine',
      idempotencyKey: `perk_machine:${founderUser._id}:spin-founder:jackpot:500:1`,
    });
    await creditSavvy(founderUser, {
      amount: 50,
      source: 'perk_machine',
      idempotencyKey: `perk_machine:${founderUser._id}:spin-founder:ordinary:50:1`,
    });

    for (const user of [ordinaryUser, jackpotUser, founderUser]) {
      const findings = await evaluateAccountVelocity(user._id, new Date(), PRODUCTION_LIKE_STATS);
      const jackpotFindings = await verifyJackpotEligibility({ userId: user._id });
      const reasons = [...findings, ...jackpotFindings].map((row) => row.reason);
      expect(reasons.filter((reason) => CHEATER_REASONS.has(reason))).toEqual([]);
      expect(reasons).not.toContain('ordinary_early_warning');
    }
  });

  test('jackpot credits without eligibility or unique event IDs are flagged', async () => {
    const forged = await createUser({ username: 'final_forged_jackpot' });
    createdIds.push(forged._id);
    await creditSavvy(forged, {
      amount: 13500,
      source: 'scout_flight_championship',
      idempotencyKey: `forged_jackpot_${forged._id}`,
    });
    const findings = await verifyJackpotEligibility({ userId: forged._id });
    expect(findings.some((row) => row.reason === 'jackpot_event_id_invalid')).toBe(true);

    const unmatched = await createUser({ username: 'final_unmatched_jackpot' });
    createdIds.push(unmatched._id);
    await creditSavvy(unmatched, {
      amount: 13500,
      source: 'scout_flight_championship',
      idempotencyKey: championshipEventId('2026-10', unmatched._id),
    });
    const unmatchedFindings = await verifyJackpotEligibility({ userId: unmatched._id });
    expect(unmatchedFindings.some((row) => row.reason === 'jackpot_eligibility_unverified')).toBe(true);
  });

  test('repeated matches, overlapping alerts, and duplicate listings pay Savvy once', async () => {
    const auction = await createAuction({
      title: 'final listing token',
      currentBid: 12,
      source: { platform: 'ebay', externalId: 'final-listing-1', url: 'https://ebay.test/final-1' },
    });
    const duplicateListing = await createAuction({
      title: 'final listing token copy',
      currentBid: 12,
      source: { platform: 'ebay', externalId: 'final-listing-1', url: 'https://ebay.test/final-1b' },
    });
    const alertA = await Alert.create({
      user: alertUser._id,
      name: 'Final alert A',
      keywords: ['final'],
      isActive: true,
      matches: [{ auction: auction._id }],
    });
    const alertB = await Alert.create({
      user: alertUser._id,
      name: 'Final alert B',
      keywords: ['final'],
      isActive: true,
      matches: [{ auction: auction._id }],
    });
    const alertDup = await Alert.create({
      user: alertUser._id,
      name: 'Final alert duplicate listing',
      keywords: ['final'],
      isActive: true,
      matches: [{ auction: duplicateListing._id }],
    });

    await deliverAlertMatch(alertUser._id, auction, alertA);
    await deliverAlertMatch(alertUser._id, auction, alertA);
    await deliverAlertMatch(alertUser._id, auction, alertB);
    await deliverAlertMatch(alertUser._id, duplicateListing, alertDup);

    const afterSequential = await SavvyTransaction.find({
      userId: alertUser._id,
      source: 'alert_trigger',
      status: 'completed',
    }).lean();
    expect(afterSequential).toHaveLength(1);

    const raceAuction = await createAuction({
      title: 'final race listing',
      currentBid: 9,
      source: { platform: 'ebay', externalId: 'final-listing-race', url: 'https://ebay.test/race' },
    });
    const raceAlertA = await Alert.create({
      user: alertUser._id,
      name: 'Race alert A',
      keywords: ['race'],
      isActive: true,
      matches: [{ auction: raceAuction._id }],
    });
    const raceAlertB = await Alert.create({
      user: alertUser._id,
      name: 'Race alert B',
      keywords: ['race'],
      isActive: true,
      matches: [{ auction: raceAuction._id }],
    });
    await Promise.all([
      deliverAlertMatch(alertUser._id, raceAuction, raceAlertA),
      deliverAlertMatch(alertUser._id, raceAuction, raceAlertB),
    ]);
    const afterRace = await SavvyTransaction.find({
      userId: alertUser._id,
      source: 'alert_trigger',
      status: 'completed',
    }).lean();
    expect(afterRace).toHaveLength(2);
  });

  test('automatic monitoring, concurrent wallet writes, and reconnect keep balances exact', async () => {
    const before = await User.findById(stressUser._id).lean();
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        creditSavvy(stressUser, {
          amount: 3,
          source: 'daily_task',
          idempotencyKey: `final_stress_unique_${i}`,
        })
      )
    );
    await Promise.all(
      Array.from({ length: 8 }, () =>
        creditSavvy(stressUser, {
          amount: 11,
          source: 'daily_task',
          idempotencyKey: 'final_stress_same_key',
        })
      )
    );
    const scanDuring = runAutomaticEconomySecurityScan({ trigger: 'stress' });
    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        creditSavvy(stressUser, {
          amount: 2,
          source: 'daily_task',
          idempotencyKey: `final_stress_during_scan_${i}`,
        })
      )
    );
    const scanResult = await scanDuring;
    expect(scanResult.monitoringOnly).toBe(true);
    expect(scanResult.balancesModified).toBe(false);

    await mongoose.disconnect();
    await mongoose.connect(MONGODB_URI);

    const after = await User.findById(stressUser._id).lean();
    expect(after.savvyPoints).toBe((before.savvyPoints || 0) + 20 * 3 + 11 + 5 * 2);
    const completed = await SavvyTransaction.find({
      userId: stressUser._id,
      status: 'completed',
    }).lean();
    expect(completed.reduce((sum, row) => sum + row.amount, 0)).toBe(after.savvyPoints);

    const postRestart = await creditSavvy(stressUser, {
      amount: 4,
      source: 'daily_task',
      idempotencyKey: 'final_stress_after_restart',
    });
    expect(postRestart.granted).toBe(true);
    const replay = await creditSavvy(stressUser, {
      amount: 4,
      source: 'daily_task',
      idempotencyKey: 'final_stress_after_restart',
    });
    expect(replay.duplicate).toBe(true);
    const finalStress = await User.findById(stressUser._id).lean();
    expect(finalStress.savvyPoints).toBe(after.savvyPoints + 4);
  });

  test('reconciliation never increases balances, lifetime earned, or newly issued totals', async () => {
    await expect(
      creditSavvy(gapUser, {
        amount: 400,
        source: 'legacy_opening_backfill',
        idempotencyKey: 'should_never_credit_backfill',
      })
    ).rejects.toMatchObject({ code: 'RECONCILIATION_LEDGER_ONLY' });

    const beforeIssued = await walletReconciliation();
    const beforeUser = await User.findById(gapUser._id).lean();
    const plan = await buildReconciliationPlan();
    const gapAction = (plan.ledgerActions || []).find((row) => String(row.userId) === String(gapUser._id));
    expect(gapAction).toBeTruthy();
    expect(gapAction.countsAsNewlyEarned).toBe(false);
    expect(gapAction.triggersRewards).toBe(false);
    expect(gapAction.idempotencyKey).toBe(gapBackfillKey(gapUser._id));

    const refused = await applyReconciliationPlan({ confirm: 'nope' });
    expect(refused.applied).toBe(false);

    process.env.SAVVY_LEDGER_RECONCILE_APPLY = '1';
    const applied = await applyReconciliationPlan({ confirm: APPLY_CONFIRM });
    expect(applied.applied).toBe(true);
    expect(applied.balancesModified).toBe(false);

    const afterApply = await User.findById(gapUser._id).lean();
    expect(afterApply.savvyPoints).toBe(beforeUser.savvyPoints);
    expect(afterApply.lifetimePointsEarned).toBe(beforeUser.lifetimePointsEarned || 0);
    expect(afterApply.pointsBalance).toBe(400);

    const backfill = await SavvyTransaction.find({
      userId: gapUser._id,
      source: 'legacy_opening_backfill',
      status: 'completed',
    }).lean();
    expect(backfill).toHaveLength(1);
    expect(backfill[0].amount).toBe(400);
    expect(backfill[0].meta?.ledgerOnly).toBe(true);

    const afterIssued = await walletReconciliation();
    expect(afterIssued.totalIssued).toBe(beforeIssued.totalIssued);
    expect(afterIssued.totalSavvy).toBe(beforeIssued.totalSavvy);

    const velocity = await evaluateAccountVelocity(gapUser._id, new Date(), PRODUCTION_LIKE_STATS);
    expect(velocity.some((row) => row.reason === 'ordinary_early_warning')).toBe(false);
    const credits = await SavvyTransaction.find({
      userId: gapUser._id,
      status: 'completed',
      amount: { $gt: 0 },
      source: { $nin: ['legacy_opening_backfill', 'legacy_opening_backfill_reverse'] },
    }).lean();
    expect(credits).toHaveLength(0);
  });

  test('reconciliation cannot execute twice even if the calculated gap changes', async () => {
    const before = await User.findById(gapUser._id).lean();
    await User.updateOne({ _id: gapUser._id }, { $set: { savvyPoints: 450 } });
    const changedPlan = await buildReconciliationPlan();
    const changedGap = (changedPlan.ledgerActions || []).find(
      (row) => String(row.userId) === String(gapUser._id)
    );
    expect(changedGap).toBeTruthy();

    const second = await applyReconciliationPlan({ confirm: APPLY_CONFIRM });
    expect(second.alreadyApplied).toBe(true);
    const backfill = await SavvyTransaction.find({
      userId: gapUser._id,
      source: 'legacy_opening_backfill',
      status: 'completed',
    }).lean();
    expect(backfill).toHaveLength(1);
    expect(backfill[0].amount).toBe(400);

    await EconomySecurityReconcileJournal.deleteMany({ key: 'legacy_gap_and_mirror' });
    const third = await applyReconciliationPlan({ confirm: APPLY_CONFIRM });
    expect(third.applied).toBe(true);
    const backfillAgain = await SavvyTransaction.find({
      userId: gapUser._id,
      source: 'legacy_opening_backfill',
      status: 'completed',
    }).lean();
    expect(backfillAgain).toHaveLength(1);

    await User.updateOne({ _id: gapUser._id }, { $set: { savvyPoints: before.savvyPoints } });
    await EconomySecurityReconcileJournal.findOneAndUpdate(
      { key: 'legacy_gap_and_mirror' },
      {
        $set: {
          status: 'applied',
          ledgerActions: [
            {
              userId: gapUser._id,
              amount: 400,
              idempotencyKey: gapBackfillKey(gapUser._id),
              reverseIdempotencyKey: `legacy_gap_backfill_reverse:${gapUser._id}`,
            },
          ],
          mirrorActions: [
            {
              userId: gapUser._id,
              previousMirror: 12,
              nextMirror: 400,
            },
          ],
          canonicalBalancesPreserved: true,
        },
      },
      { upsert: true }
    );
  });

  test('rollback restores mirrors and leaves canonical balances unchanged', async () => {
    const before = await User.findById(gapUser._id).lean();
    const reversed = await reverseReconciliationPlan({ confirm: APPLY_CONFIRM });
    expect(reversed.reversed).toBe(true);
    const after = await User.findById(gapUser._id).lean();
    expect(after.savvyPoints).toBe(before.savvyPoints);
    expect(after.lifetimePointsEarned).toBe(before.lifetimePointsEarned || 0);
    expect(after.pointsBalance).toBe(12);
    const completedBackfill = await SavvyTransaction.countDocuments({
      userId: gapUser._id,
      source: 'legacy_opening_backfill',
      status: 'completed',
    });
    expect(completedBackfill).toBe(0);
  });

  test('ordinary users cannot read Economy Security Center fraud-monitoring data', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/admin/economy-security', economySecurityRoutes);
    app.use((err, _req, res, _next) => {
      res.status(err.status || 500).json({ code: err.code, message: err.message });
    });
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}/api/admin/economy-security`;
    try {
      const unauth = await fetch(`${base}/summary`);
      expect(unauth.status).toBe(401);
      const unauthBody = await unauth.json();
      expect(unauthBody.flags).toBeUndefined();
      expect(unauthBody.suspiciousTransactions).toBeUndefined();

      const ordinary = await fetch(`${base}/summary`, {
        headers: { Authorization: `Bearer ${signToken(ordinaryUser._id)}` },
      });
      expect(ordinary.status).toBe(403);
      const ordinaryBody = await ordinary.json();
      expect(ordinaryBody.flags).toBeUndefined();
      expect(ordinaryBody.reconciliation).toBeUndefined();
      expect(ordinaryBody.suspiciousTransactions).toBeUndefined();

      const ordinaryScan = await fetch(`${base}/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${signToken(ordinaryUser._id)}` },
      });
      expect(ordinaryScan.status).toBe(403);

      const ordinaryPlan = await fetch(`${base}/reconciliation-plan`, {
        headers: { Authorization: `Bearer ${signToken(ordinaryUser._id)}` },
      });
      expect(ordinaryPlan.status).toBe(403);

      const admin = await fetch(`${base}/summary`, {
        headers: { Authorization: `Bearer ${signToken(adminUser._id)}` },
      });
      expect(admin.status).toBe(200);
      const adminBody = await admin.json();
      expect(adminBody.monitoringOnly).toBe(true);
      expect(adminBody.cashback.redemptionEnabled).toBe(false);
      expect(adminBody.stockxIntegrationEnabled).toBe(false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('admin scan remains monitoring only after final detectors', async () => {
    const before = await User.find({ _id: { $in: createdIds } }).select('savvyPoints').lean();
    const beforeById = new Map(before.map((row) => [String(row._id), row.savvyPoints]));
    const result = await scanMonitoringFlags({ trigger: 'final_validation' });
    expect(result.balancesModified).toBe(false);
    const after = await User.find({ _id: { $in: createdIds } }).select('savvyPoints').lean();
    for (const row of after) {
      expect(row.savvyPoints).toBe(beforeById.get(String(row._id)));
    }
  });
});
