const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const { requireAdminAccess } = require('../middleware/requireRole');
const {
  runTask,
  getStatus,
  getRecentUsage,
} = require('../services/savvyCore/aiGatewayRuntime');

const router = express.Router();

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 'AI_RATE_LIMITED', message: 'Too many AI intelligence requests. Try again shortly.' },
});

function sanitizeTaskResult(payload) {
  return {
    ok: payload.ok,
    task: payload.task,
    source: payload.source,
    fallbackReason: payload.fallbackReason,
    cacheHit: payload.cacheHit,
    duplicatePrevented: payload.duplicatePrevented,
    model: payload.model,
    usage: payload.usage,
    latencyMs: payload.latencyMs,
    result: payload.result,
  };
}

router.get('/health', async (_req, res, next) => {
  try {
    const { loadCore } = require('../services/savvyCore/aiGatewayRuntime');
    const core = await loadCore();
    res.json({
      ok: true,
      configured: core.isGatewayConfigured(),
      freeTierOnly: true,
      operatingCeilingUsd: core.OPERATING_CEILING_USD,
      testingReserveUsd: core.TESTING_RESERVE_USD,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/product-identify', auth, aiLimiter, async (req, res, next) => {
  try {
    const result = await runTask('product_identify', {
      title: req.body?.title || '',
      query: req.body?.query || '',
    });
    res.json(sanitizeTaskResult(result));
  } catch (err) {
    next(err);
  }
});

router.post('/search-intent', auth, aiLimiter, async (req, res, next) => {
  try {
    const result = await runTask('search_intent', { query: req.body?.query || '' });
    res.json(sanitizeTaskResult(result));
  } catch (err) {
    next(err);
  }
});

router.post('/classify-listing', auth, aiLimiter, async (req, res, next) => {
  try {
    const result = await runTask('listing_classify', {
      title: req.body?.title || '',
      description: req.body?.description || '',
    });
    res.json(sanitizeTaskResult(result));
  } catch (err) {
    next(err);
  }
});

router.post('/best-move-explain', auth, aiLimiter, async (req, res, next) => {
  try {
    const evidence = req.body?.evidence && typeof req.body.evidence === 'object' ? req.body.evidence : {};
    const result = await runTask('best_move_explain', { evidence });
    res.json(sanitizeTaskResult(result));
  } catch (err) {
    next(err);
  }
});

router.get('/admin/status', auth, requireAdminAccess(), async (_req, res, next) => {
  try {
    res.json(await getStatus());
  } catch (err) {
    next(err);
  }
});

router.get('/admin/usage', auth, requireAdminAccess(), async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    res.json({ items: await getRecentUsage(limit) });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/connectivity', auth, requireAdminAccess(), async (_req, res, next) => {
  try {
    const result = await runTask(
      'search_intent',
      { query: 'ps5' },
      { purpose: 'testing' }
    );
    res.json(sanitizeTaskResult(result));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
