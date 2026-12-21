const express = require('express');
const User = require('../models/User');
const SavvyTransaction = require('../models/SavvyTransaction');
const auth = require('../middleware/auth');
const { addCollectedCard, recordResale, verifyCollectedCard } = require('../lib/dealCardLibrary');
const { loadLiveDealCard } = require('../services/liveDealCardService');

const router = express.Router();
router.use(auth);

function guard(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.status(500).json({ message: 'Server error' });
    }
  };
}

function present(entry) {
  const row = typeof entry.toObject === 'function' ? entry.toObject() : entry;
  return {
    ...row,
    pointsAwarded: 0,
    verificationLabel: row.verificationStatus === 'verified' ? 'Verified purchase' : 'Pending verification',
  };
}

router.get('/live/:marketplace/:listingId', guard(async (req, res) => {
  try {
    const listing = await loadLiveDealCard(req.params.marketplace, req.params.listingId);
    return res.json({ listing });
  } catch (error) {
    const status = error.status === 400 ? 400 : error.status === 404 ? 404 : error.status === 429 ? 429 : 503;
    return res.status(status).json({
      code: error.code || 'deal_card_recheck_failed',
      message: error.message || 'This listing could not be rechecked.',
      listing: null,
    });
  }
}));

router.get('/collection', guard(async (req, res) => {
  const user = await User.findById(req.user.id).lean();
  if (!user) return res.status(404).json({ message: 'User not found' });
  return res.json({ items: (user.dealCardCollection || []).map(present) });
}));

router.post('/collection', guard(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (!Array.isArray(user.dealCardCollection)) user.dealCardCollection = [];
  const result = addCollectedCard(user.dealCardCollection, req.body || {});
  if (result.error) return res.status(409).json({ message: result.error });
  user.dealCardCollection.push(result.entry);
  await user.save();
  const saved = user.dealCardCollection[user.dealCardCollection.length - 1];
  return res.status(201).json({
    item: present(saved),
    message: 'Purchase saved as pending verification. Opening the eBay listing does not confirm it.',
  });
}));

router.post('/collection/:listingId/verify', guard(async (req, res) => {
  const listingId = String(req.params.listingId || '').trim();
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  const entry = (user.dealCardCollection || []).find((row) => String(row.listingId) === listingId);
  if (!entry) return res.status(404).json({ message: 'Collected card not found' });
  const transactions = await SavvyTransaction.find({
    userId: user._id,
    status: 'completed',
    'meta.listingId': listingId,
  }).lean();
  const verdict = verifyCollectedCard(entry.toObject(), transactions);
  entry.verificationStatus = verdict.verificationStatus;
  entry.verificationMethod = verdict.verificationMethod || entry.verificationMethod;
  entry.verificationTransactionId = verdict.verificationTransactionId || '';
  entry.pointsAwarded = 0;
  await user.save();
  return res.json({
    item: present(entry),
    verified: Boolean(verdict.verified),
    pointsAwarded: 0,
    message: verdict.verified
      ? 'Purchase verification matched a supported transaction. No extra Savvy Points were granted.'
      : 'Verification requirements were not met. This card stays pending.',
  });
}));

router.post('/collection/:listingId/resale', guard(async (req, res) => {
  const listingId = String(req.params.listingId || '').trim();
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  const entry = (user.dealCardCollection || []).find((row) => String(row.listingId) === listingId);
  if (!entry) return res.status(404).json({ message: 'Collected card not found' });
  const next = recordResale(entry.toObject(), req.body || {});
  entry.heldStatus = next.heldStatus;
  entry.resaleHistory = next.resaleHistory;
  entry.purchasePrice = next.purchasePrice;
  entry.purchaseDate = next.purchaseDate;
  await user.save();
  return res.json({ item: present(entry) });
}));

router.delete('/collection/:listingId', guard(async (req, res) => {
  const listingId = String(req.params.listingId || '').trim();
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  const before = (user.dealCardCollection || []).length;
  user.dealCardCollection = (user.dealCardCollection || []).filter((row) => String(row.listingId) !== listingId);
  if (user.dealCardCollection.length === before) return res.status(404).json({ message: 'Collected card not found' });
  await user.save();
  return res.json({ success: true, listingId });
}));

module.exports = router;
