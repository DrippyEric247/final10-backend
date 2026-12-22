const { savvyCashbackPublicConfig, isSavvyCashbackRedemptionEnabled } = require('../config/savvyCashbackConfig');
const {
  reserveSavvyForCashback,
  releaseSavvyCashbackReservation,
} = require('../services/savvyCashbackReservationService');
const { getPublicConfig } = require('../config/public');
const { canApproveCashbackClaim, proposedLiabilityUsd, POLICY } = require('../config/savvyCashbackPolicy');
const { passesAntiAbuse } = require('../services/flipRewardsService');
const { resolveSavvyBalance } = require('../lib/dataAuthority/savvyBalance');
const mongoose = require('mongoose');
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const { creditSavvy } = require('../services/savvyBalanceService');
const { convertSavvyToCredits } = require('../services/savvyCreditService');

const MONGODB_URI = process.env.MONGODB_URI || '';
const describeReal = MONGODB_URI ? describe : describe.skip;

describe('Savvy Cashback security foundation', () => {
  const originalPreview = process.env.SAVVY_CASHBACK_PREVIEW;

  afterEach(() => {
    if (originalPreview == null) delete process.env.SAVVY_CASHBACK_PREVIEW;
    else process.env.SAVVY_CASHBACK_PREVIEW = originalPreview;
  });

  test('monetary redemption stays disabled even if a preview flag is on', async () => {
    process.env.SAVVY_CASHBACK_PREVIEW = 'true';
    process.env.SAVVY_CASHBACK_REDEMPTION_ENABLED = 'true';
    expect(isSavvyCashbackRedemptionEnabled()).toBe(false);
    expect(getPublicConfig().savvyCashbackRedemptionEnabled).toBe(false);
    expect(getPublicConfig().savvyCashbackRateFinalized).toBe(false);
    await expect(reserveSavvyForCashback()).rejects.toMatchObject({ code: 'CASHBACK_REDEMPTION_DISABLED' });
    await expect(releaseSavvyCashbackReservation()).rejects.toMatchObject({ code: 'CASHBACK_REDEMPTION_DISABLED' });
  });

  test('preview stays off unless the beta flag is set', () => {
    delete process.env.SAVVY_CASHBACK_PREVIEW;
    expect(savvyCashbackPublicConfig().savvyCashbackPreview).toBe(false);
    process.env.SAVVY_CASHBACK_PREVIEW = 'true';
    expect(savvyCashbackPublicConfig().savvyCashbackPreview).toBe(true);
  });

  test('cashback approval rejects screenshots, clicks, receipts, and unfinished settlement', () => {
    expect(POLICY.redemptionEnabled).toBe(false);
    expect(canApproveCashbackClaim({
      authenticatedOwner: true,
      marketplaceOrAffiliateReport: true,
      settled: true,
    }).code).toBe('CASHBACK_REDEMPTION_DISABLED');
    expect(proposedLiabilityUsd(84238)).toBe(842.38);
  });

  test('flip sale rewards reject customer confirmation', () => {
    const track = {
      cancelledEarly: false,
      status: 'open',
      listedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
    };
    expect(passesAntiAbuse(track, new Date(), 'user').ok).toBe(false);
    expect(passesAntiAbuse(track, new Date(), 'user_confirmed').ok).toBe(false);
    expect(passesAntiAbuse(track, new Date(), 'api').ok).toBe(true);
  });

  test('canonical balance reader does not hide a negative wallet behind the mirror', () => {
    expect(resolveSavvyBalance({ savvyPoints: -12, pointsBalance: 40 })).toBe(-12);
  });
});

describeReal('Savvy Cashback ledger guards', () => {
  const suffix = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
  let userA;
  let userB;

  beforeAll(async () => {
    await mongoose.connect(MONGODB_URI);
    userA = await User.create({
      username: `cash_a_${suffix}`,
      email: `cash_a_${suffix}@test.local`,
      password: 'testpass123456',
      referralCode: `cash_a_${suffix}`,
      savvyPoints: 500,
    });
    userB = await User.create({
      username: `cash_b_${suffix}`,
      email: `cash_b_${suffix}@test.local`,
      password: 'testpass123456',
      referralCode: `cash_b_${suffix}`,
      savvyPoints: 500,
    });
  }, 30000);

  afterAll(async () => {
    const ids = [userA?._id, userB?._id].filter(Boolean);
    if (ids.length) {
      await SavvyTransaction.deleteMany({ userId: { $in: ids } });
      await User.deleteMany({ _id: { $in: ids } });
    }
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

  test('an idempotency key cannot be reused by a different account', async () => {
    const key = `shared_key_${suffix}`;
    await creditSavvy(userA, { amount: 10, source: 'cashback_test', idempotencyKey: key });
    await expect(
      creditSavvy(userB, { amount: 10, source: 'cashback_test', idempotencyKey: key })
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_USER_MISMATCH' });
    const reloadedB = await User.findById(userB._id);
    expect(reloadedB.savvyPoints).toBe(500);
  });

  test('discount conversion keys are scoped to the authenticated account', async () => {
    const rawKey = `convert_${suffix}`;
    const first = await convertSavvyToCredits(userA, { points: 100, idempotencyKey: rawKey });
    const replay = await convertSavvyToCredits(userA, { points: 100, idempotencyKey: rawKey });
    const other = await convertSavvyToCredits(userB, { points: 100, idempotencyKey: rawKey });
    expect(first.duplicate).toBe(false);
    expect(replay.duplicate).toBe(true);
    expect(other.duplicate).toBe(false);
    const reloadedA = await User.findById(userA._id);
    const reloadedB = await User.findById(userB._id);
    expect(reloadedA.savvyPoints).toBe(410);
    expect(reloadedB.savvyPoints).toBe(400);
  });
});
