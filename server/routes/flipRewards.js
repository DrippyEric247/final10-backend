const express = require('express');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const User = require('../models/User');
const FlipTrackedListing = require('../models/FlipTrackedListing');
const SavvyFlipRewardLog = require('../models/SavvyFlipRewardLog');
const { getEntitlementByUserId } = require('../services/premiumEntitlementService');
const { creditSavvy } = require('../services/savvyBalanceService');
const {
  computeListingBonusAfterFlipScore,
  applyDailyCap,
  EARLY_CANCEL_WINDOW_MS,
} = require('../services/flipRewardsService');

const router = express.Router();
router.use(auth);

function extractSellerListingId(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m = s.match(/(\d{10,13})/);
  return m ? m[1] : null;
}

async function isPremiumUser(userId) {
  const ent = await getEntitlementByUserId(userId);
  if (!ent) return false;
  const s = String(ent.premiumStatus || '').toLowerCase();
  return s === 'active' || s === 'trialing';
}

async function creditSavvyWithCap(
  userDoc,
  points,
  premium,
  idempotencyKey,
  source,
  refId,
  breakdown,
  flipScoreAtCompletion = null
) {
  const { award, capped } = applyDailyCap(userDoc, points, premium);
  if (award <= 0) {
    return { awarded: 0, capped, ledgerWritten: false };
  }

  const credit = await creditSavvy(userDoc, {
    amount: award,
    source,
    idempotencyKey,
    meta: { refId, breakdown, capped, flipScoreAtCompletion },
  });

  if (credit.duplicate) {
    return { awarded: 0, capped, ledgerWritten: true, duplicate: true };
  }

  const fresh = await User.findById(userDoc._id);
  if (fresh) {
    fresh.flipRewardsDay = userDoc.flipRewardsDay;
    fresh.flipRewardsPointsToday = userDoc.flipRewardsPointsToday;
    await fresh.save();
    if (typeof fresh.bumpWeeklyStat === 'function') {
      await fresh.bumpWeeklyStat('savvyEarned', award);
    }
  }
  await SavvyFlipRewardLog.create({
    userId: userDoc._id,
    kind: source === 'flip_listing_bonus' ? 'listing_bonus' : 'sale_stack',
    idempotencyKey,
    points: award,
    sellerListingId: refId || '',
    breakdown: breakdown || null,
    cappedPoints: capped,
    flipScoreAtCompletion:
      flipScoreAtCompletion != null && Number.isFinite(Number(flipScoreAtCompletion))
        ? Number(flipScoreAtCompletion)
        : null,
  }).catch((err) => {
    if (err?.code !== 11000) throw err;
  });
  return { awarded: award, capped, ledgerWritten: true };
}

async function recordFlipRewardStub(
  userId,
  idempotencyKey,
  kind,
  sellerListingId,
  breakdown,
  capped,
  flipScoreAtCompletion = null
) {
  await SavvyFlipRewardLog.create({
    userId,
    kind,
    idempotencyKey,
    points: 0,
    sellerListingId: sellerListingId || '',
    breakdown: breakdown || null,
    cappedPoints: capped || 0,
    flipScoreAtCompletion:
      flipScoreAtCompletion != null && Number.isFinite(Number(flipScoreAtCompletion))
        ? Number(flipScoreAtCompletion)
        : null,
  }).catch((err) => {
    if (err?.code !== 11000) throw err;
  });
}

/**
 * POST /api/flip-rewards/register-listing
 * Register seller's live listing for flip rewards (+ listing bonus once).
 */
router.post('/register-listing', async (req, res) => {
  try {
    const premium = await isPremiumUser(req.user.id);
    const sellerListingId =
      extractSellerListingId(req.body.sellerListingId) ||
      extractSellerListingId(req.body.listingId);
    if (!sellerListingId) {
      return res.status(400).json({ message: 'A numeric listing id (e.g. eBay item id) is required.' });
    }

    const listingType = req.body.listingType === 'custom' ? 'custom' : 'ebay';
    const buyPrice = Math.max(0, Number(req.body.buyPrice) || 0);
    const suggestedMin = Math.max(0, Number(req.body.suggestedSellMin ?? req.body.suggestedMin) || 0);
    const suggestedMax = Math.max(0, Number(req.body.suggestedSellMax ?? req.body.suggestedMax) || 0);
    const predictedDaysToSell = Math.max(1, Math.min(120, Number(req.body.predictedDaysToSell) || 14));
    const flipScore =
      req.body.flipScore != null && Number.isFinite(Number(req.body.flipScore))
        ? clampFlipScore(Number(req.body.flipScore))
        : null;
    const fromAiSuggestion = Boolean(req.body.fromAiSuggestion);
    const dealItemId = String(req.body.dealItemId || '').trim().slice(0, 32);
    let promotedListingId = null;
    if (req.body.promotedListingId && mongoose.Types.ObjectId.isValid(req.body.promotedListingId)) {
      promotedListingId = new mongoose.Types.ObjectId(req.body.promotedListingId);
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const idempotencyKey = `flip_listing_bonus_${user._id}_${sellerListingId}`;
    const existingLog = await SavvyFlipRewardLog.findOne({ idempotencyKey }).lean();

    const prior = await FlipTrackedListing.findOne({
      user: user._id,
      sellerListingId,
    }).lean();
    const preserveClock =
      prior && prior.status === 'open' && String(prior.user) === String(user._id);
    const listedAtValue = preserveClock ? new Date(prior.listedAt) : new Date();

    const track = await FlipTrackedListing.findOneAndUpdate(
      { user: user._id, sellerListingId },
      {
        $set: {
          listingType,
          dealItemId,
          promotedListingId,
          buyPrice,
          suggestedMin,
          suggestedMax,
          predictedDaysToSell,
          flipScore,
          fromAiSuggestion,
          listedAt: listedAtValue,
          status: 'open',
          cancelledEarly: false,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    if (existingLog) {
      return res.json({
        success: true,
        alreadyRegistered: true,
        listingBonusAwarded: existingLog.points,
        tracked: track,
      });
    }

    const listingBonus = computeListingBonusAfterFlipScore(fromAiSuggestion, flipScore);
    const { awarded, capped, ledgerWritten } = await creditSavvyWithCap(
      user,
      listingBonus,
      premium,
      idempotencyKey,
      'flip_listing_bonus',
      sellerListingId,
      {
        listingBase: true,
        aiMatch: fromAiSuggestion,
        requested: listingBonus,
        capped,
        flipScore,
      },
      flipScore
    );

    if (!ledgerWritten) {
      await recordFlipRewardStub(
        user._id,
        idempotencyKey,
        'listing_bonus',
        sellerListingId,
        {
          reason: listingBonus <= 0 ? 'flip_score_listing_none' : 'daily_cap',
          requested: listingBonus,
        },
        capped,
        flipScore
      );
    }

    await FlipTrackedListing.updateOne(
      { user: user._id, sellerListingId },
      { $set: { listingBonusApplied: true } }
    );

    return res.status(201).json({
      success: true,
      listingBonusAwarded: awarded,
      dailyCapCapped: capped,
      premium,
      message:
        awarded > 0
          ? '💰 You made a smart move — listing bonus banked as Savvy Points.'
          : 'Daily flip Savvy cap reached — try again tomorrow or upgrade for unlimited.',
    });
  } catch (err) {
    console.error('flip-rewards register-listing', err);
    if (err.code === 11000) {
      return res.status(200).json({ success: true, alreadyRegistered: true });
    }
    return res.status(500).json({ message: 'Server error' });
  }
});

function clampFlipScore(n) {
  return Math.max(0, Math.min(10, n));
}

/**
 * POST /api/flip-rewards/cancel-listing
 * Marks quick-cancel abuse when user cancels shortly after listing.
 */
router.post('/cancel-listing', async (req, res) => {
  try {
    const sellerListingId = extractSellerListingId(req.body.sellerListingId || req.body.listingId);
    if (!sellerListingId) {
      return res.status(400).json({ message: 'listing id required' });
    }
    const track = await FlipTrackedListing.findOne({
      user: req.user.id,
      sellerListingId,
    });
    if (!track) return res.status(404).json({ message: 'Tracked listing not found' });
    const listedAt = track.listedAt instanceof Date ? track.listedAt : new Date(track.listedAt);
    if (Date.now() - listedAt.getTime() < EARLY_CANCEL_WINDOW_MS) {
      track.cancelledEarly = true;
      track.status = 'void';
      await track.save();
    } else {
      track.status = 'void';
      await track.save();
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('flip-rewards cancel-listing', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

/**
 * POST /api/flip-rewards/confirm-sale
 * Customer confirmation, typed sold prices, and receipts cannot mint Savvy.
 */
router.post('/confirm-sale', async (req, res) => {
  try {
    const sellerListingId = extractSellerListingId(req.body.sellerListingId || req.body.listingId);
    if (!sellerListingId) {
      return res.status(400).json({ message: 'seller listing id required' });
    }
    return res.status(403).json({
      code: 'SALE_VERIFICATION_REQUIRED',
      message: 'Flip sale rewards require marketplace verification. Customer confirmation cannot mint Savvy.',
    });
  } catch (err) {
    console.error('flip-rewards confirm-sale', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
