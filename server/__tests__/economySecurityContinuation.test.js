const { assertExternalEarnAmount, EXTERNAL_EARN_HARD_CAP } = require('../config/savvyCoreEarnCatalog');
const {
  LEGITIMATE_MAX_BY_WINDOW,
  EFFECTIVE_MULTIPLIER_MAX,
  CHAMPIONSHIP_JACKPOT_CEILING,
} = require('../config/savvyEarningsVelocityConfig');
const { peakWindow, summarizeAmounts } = require('../services/savvyEarningsVelocityService');
const { resolveSavvyBalance } = require('../lib/dataAuthority/savvyBalance');
const { isSavvyCashbackRedemptionEnabled } = require('../config/savvyCashbackConfig');
const { isSavvyCoreExternalWritesEnabled } = require('../config/savvyCoreConfig');
const mongoose = require('mongoose');
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const EconomySecurityFlag = require('../models/EconomySecurityFlag');
const { creditSavvy } = require('../services/savvyBalanceService');
const { persistPerkMachineState } = require('../services/perkMachineService');
const { earnSavvy } = require('../services/savvyCore/savvyCoreWalletService');
const { scanMonitoringFlags } = require('../services/economySecurityService');

const MONGODB_URI = process.env.MONGODB_URI || '';
const describeReal = MONGODB_URI ? describe : describe.skip;

describe('Economy security continuation — unit', () => {
  test('cashback redemption and default Savvy Core writes stay disabled', () => {
    expect(isSavvyCashbackRedemptionEnabled()).toBe(false);
    expect(isSavvyCoreExternalWritesEnabled()).toBe(false);
  });

  test('Savvy Core catalog rejects unknown reasons and oversized amounts', () => {
    expect(() => assertExternalEarnAmount(50, 'booking_complete')).not.toThrow();
    expect(() => assertExternalEarnAmount(51, 'booking_complete')).toThrow(/catalog cap/);
    expect(() => assertExternalEarnAmount(10, 'free_mint')).toThrow(/catalog/);
    expect(() => assertExternalEarnAmount(EXTERNAL_EARN_HARD_CAP + 1, 'earn')).toThrow();
  });

  test('legitimate maxima cover championship jackpots and multiplier stacking', () => {
    expect(EFFECTIVE_MULTIPLIER_MAX).toBe(9);
    expect(LEGITIMATE_MAX_BY_WINDOW['1m']).toBeGreaterThanOrEqual(CHAMPIONSHIP_JACKPOT_CEILING);
    expect(LEGITIMATE_MAX_BY_WINDOW['7d']).toBeGreaterThan(LEGITIMATE_MAX_BY_WINDOW['24h']);
  });

  test('rolling window peak ignores credits outside the window', () => {
    const start = new Date('2026-12-21T00:00:00.000Z');
    const rows = [
      { amount: 10, source: 'daily_task', createdAt: start, transactionId: 'a' },
      { amount: 20, source: 'daily_task', createdAt: new Date(start.getTime() + 30 * 1000), transactionId: 'b' },
      { amount: 50, source: 'perk_machine', createdAt: new Date(start.getTime() + 120 * 1000), transactionId: 'c' },
    ];
    expect(peakWindow(rows, 60 * 1000).earned).toBe(50);
    expect(summarizeAmounts([5, 10, 20]).max).toBe(20);
  });

  test('canonical reader keeps a negative balance visible', () => {
    expect(resolveSavvyBalance({ savvyPoints: -3, pointsBalance: 90 })).toBe(-3);
  });
});

describeReal('Economy security continuation — ledger guards', () => {
  const suffix = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
  let userA;
  let userB;

  beforeAll(async () => {
    await mongoose.connect(MONGODB_URI);
    userA = await User.create({
      username: `econ_a_${suffix}`,
      email: `econ_a_${suffix}@example.com`,
      password: 'testpass123456',
      referralCode: `econ_a_${suffix}`,
      savvyPoints: 1000,
      pointsBalance: 1000,
    });
    userB = await User.create({
      username: `econ_b_${suffix}`,
      email: `econ_b_${suffix}@example.com`,
      password: 'testpass123456',
      referralCode: `econ_b_${suffix}`,
      savvyPoints: 1000,
      pointsBalance: 1000,
    });
  }, 30000);

  afterAll(async () => {
    const ids = [userA?._id, userB?._id].filter(Boolean);
    if (ids.length) {
      await SavvyTransaction.deleteMany({ userId: { $in: ids } });
      await EconomySecurityFlag.deleteMany({ userId: { $in: ids } });
      await User.deleteMany({ _id: { $in: ids } });
    }
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

  test('concurrent credits with distinct keys both land', async () => {
    await Promise.all([
      creditSavvy(userA, { amount: 7, source: 'econ_concurrent', idempotencyKey: `c1_${suffix}` }),
      creditSavvy(userA, { amount: 11, source: 'econ_concurrent', idempotencyKey: `c2_${suffix}` }),
    ]);
    const reloaded = await User.findById(userA._id);
    expect(reloaded.savvyPoints).toBe(1018);
  });

  test('replay of the same reward key does not double-grant', async () => {
    const key = `replay_${suffix}`;
    const first = await creditSavvy(userA, { amount: 15, source: 'econ_replay', idempotencyKey: key });
    const second = await creditSavvy(userA, { amount: 15, source: 'econ_replay', idempotencyKey: key });
    expect(first.duplicate).toBeFalsy();
    expect(second.duplicate).toBe(true);
    const reloaded = await User.findById(userA._id);
    expect(reloaded.savvyPoints).toBe(1033);
  });

  test('duplicate concurrent requests with one key grant once', async () => {
    const key = `dup_${suffix}`;
    const results = await Promise.all([
      creditSavvy(userB, { amount: 25, source: 'econ_dup', idempotencyKey: key }),
      creditSavvy(userB, { amount: 25, source: 'econ_dup', idempotencyKey: key }),
      creditSavvy(userB, { amount: 25, source: 'econ_dup', idempotencyKey: key }),
    ]);
    const granted = results.filter((row) => row.duplicate !== true && row.granted !== false);
    expect(granted.length).toBe(1);
    const reloaded = await User.findById(userB._id);
    expect(reloaded.savvyPoints).toBe(1025);
  });

  test('perk persist does not clobber a concurrent wallet credit', async () => {
    const stale = await User.findById(userA._id);
    stale.perkMachine = { ...(stale.perkMachine || {}), lastSpinAt: new Date() };
    await creditSavvy(userA, { amount: 9, source: 'econ_race', idempotencyKey: `race_${suffix}` });
    await persistPerkMachineState(stale);
    const reloaded = await User.findById(userA._id);
    expect(reloaded.savvyPoints).toBe(1042);
  });

  test('Savvy Core earn requires a catalog reason, cap, and idempotency key', async () => {
    await expect(
      earnSavvy({
        userId: userB._id,
        amount: 40,
        sourceApp: 'gamesavvy_test',
        reason: 'match_complete',
      })
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });

    await expect(
      earnSavvy({
        userId: userB._id,
        amount: 5000,
        sourceApp: 'gamesavvy_test',
        reason: 'match_complete',
        idempotencyKey: `core_cap_${suffix}`,
      })
    ).rejects.toMatchObject({ code: 'AMOUNT_CAP' });

    const first = await earnSavvy({
      userId: userB._id,
      amount: 40,
      sourceApp: 'gamesavvy_test',
      reason: 'match_complete',
      idempotencyKey: `core_ok_${suffix}`,
    });
    const replay = await earnSavvy({
      userId: userB._id,
      amount: 40,
      sourceApp: 'gamesavvy_test',
      reason: 'match_complete',
      idempotencyKey: `core_ok_${suffix}`,
    });
    expect(first.granted).toBe(true);
    expect(replay.duplicate).toBe(true);
    const reloaded = await User.findById(userB._id);
    expect(reloaded.savvyPoints).toBe(1065);
  });

  test('cross-app earn cannot reuse another account key or mint from an unknown app reason', async () => {
    await expect(
      earnSavvy({
        userId: userA._id,
        amount: 40,
        sourceApp: 'gamesavvy_test',
        reason: 'match_complete',
        idempotencyKey: `core_ok_${suffix}`,
      })
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_USER_MISMATCH' });

    await expect(
      earnSavvy({
        userId: userA._id,
        amount: 20,
        sourceApp: 'savvytrip',
        reason: 'unlimited_bonus',
        idempotencyKey: `core_unknown_${suffix}`,
      })
    ).rejects.toMatchObject({ code: 'UNKNOWN_EARN_REASON' });
  });

  test('monitoring scan flags without changing balances', async () => {
    const beforeA = await User.findById(userA._id).lean();
    const beforeB = await User.findById(userB._id).lean();
    const result = await scanMonitoringFlags();
    expect(result.monitoringOnly).toBe(true);
    expect(result.balancesModified).toBe(false);
    const afterA = await User.findById(userA._id).lean();
    const afterB = await User.findById(userB._id).lean();
    expect(afterA.savvyPoints).toBe(beforeA.savvyPoints);
    expect(afterB.savvyPoints).toBe(beforeB.savvyPoints);
  });
});
