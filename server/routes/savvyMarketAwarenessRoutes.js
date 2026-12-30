const express = require('express');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const {
  buildMarketAwareness,
  compareOffer,
  explainBestMoveFromEvidence,
} = require('../services/savvyCore/marketAwarenessRuntime');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 'MARKET_AWARENESS_RATE_LIMITED', message: 'Too many market awareness requests. Try again shortly.' },
});

function hasSignedInUser(req) {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    if (!token || !process.env.JWT_SECRET) return false;
    jwt.verify(token, process.env.JWT_SECRET);
    return true;
  } catch {
    return false;
  }
}

router.post('/suggest', limiter, async (req, res, next) => {
  try {
    const payload = await buildMarketAwareness(req.body || {}, { allowAi: hasSignedInUser(req) });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.post('/compare-offer', limiter, async (req, res, next) => {
  try {
    res.json(await compareOffer(req.body || {}));
  } catch (err) {
    next(err);
  }
});

router.post('/best-move-explain', limiter, async (req, res, next) => {
  try {
    const evidence = req.body?.evidence && typeof req.body.evidence === 'object' ? req.body.evidence : {};
    res.json(await explainBestMoveFromEvidence(evidence, { allowAi: hasSignedInUser(req) }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
