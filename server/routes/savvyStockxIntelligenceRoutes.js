const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const { requireStockXFounderAccess } = require('../middleware/requireStockXFounderAccess');
const {
  areStockXCredentialsConfigured,
  credentialPresence,
  isStockXCustomerFacingEnabled,
  isStockXIntegrationEnabled,
} = require('../config/stockxConfig');
const { getFounderConnectionStatus } = require('../services/stockxOAuthService');
const {
  matchListingToStockX,
  compareBestMove,
  getUsageSnapshot,
} = require('../services/savvyCore/stockxIntelligenceRuntime');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 'STOCKX_INTELLIGENCE_RATE_LIMITED', message: 'Too many StockX intelligence requests. Try again shortly.' },
});

router.use(auth, requireStockXFounderAccess(), limiter);

router.get('/status', async (req, res, next) => {
  try {
    const connection = await getFounderConnectionStatus();
    res.json({
      success: true,
      founderOnly: true,
      customerFacingEnabled: isStockXCustomerFacingEnabled(),
      integrationEnabled: isStockXIntegrationEnabled(),
      credentialsConfigured: areStockXCredentialsConfigured(),
      credentials: credentialPresence(),
      connection: {
        connected: Boolean(connection?.connected),
        connectedAt: connection?.connectedAt || null,
      },
      usage: getUsageSnapshot(),
      permissions: {
        publicDisplayAuthorized: false,
        founderInternalTesting: true,
        cache: 'short_operational_ttl_only',
        historicalArchive: false,
        note: 'Public StockX display remains disabled until commercial display, attribution, retention, and derived-data permissions are confirmed in writing.',
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/match', async (req, res, next) => {
  try {
    const listing = req.body?.listing || req.body || {};
    if (!listing.title && !listing.name) {
      return res.status(400).json({ success: false, code: 'LISTING_REQUIRED', message: 'A listing title is required.' });
    }
    const intelligence = await matchListingToStockX(listing, { allowAi: true });
    return res.json({ success: true, intelligence });
  } catch (err) {
    console.error('[stockx-intelligence] match failed', { code: err?.code || null });
    return res.status(502).json({
      success: false,
      code: err?.code || 'STOCKX_INTELLIGENCE_FAILED',
      message: 'StockX market intelligence is temporarily unavailable.',
    });
  }
});

router.post('/best-move', async (req, res, next) => {
  try {
    const comparison = await compareBestMove(req.body || {}, { allowAi: true });
    return res.json({ success: true, comparison });
  } catch (err) {
    console.error('[stockx-intelligence] best-move failed', { code: err?.code || null });
    return res.status(502).json({
      success: false,
      code: err?.code || 'STOCKX_BEST_MOVE_FAILED',
      message: 'StockX Best Move comparison is temporarily unavailable.',
    });
  }
});

module.exports = router;
