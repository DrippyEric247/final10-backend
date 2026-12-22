const express = require('express');
const auth = require('../middleware/auth');
const { requireStockXFounderAccess } = require('../middleware/requireStockXFounderAccess');
const {
  areStockXCredentialsConfigured,
  credentialPresence,
  getStockXConfig,
  getStockXStartupDiagnostics,
  isStockXCustomerFacingEnabled,
  isStockXIntegrationEnabled,
} = require('../config/stockxConfig');
const {
  createOauthState,
  consumeOauthState,
  buildAuthorizeUrl,
  exchangeAuthorizationCode,
  storeFounderTokens,
  getFounderConnectionStatus,
  disconnectFounderConnection,
} = require('../services/stockxOAuthService');
const { runStockXCapabilityAudit } = require('../services/stockxAuditService');
const User = require('../models/User');
const { isFounderAdminEmail } = require('../lib/founderAdminAccess');

const router = express.Router();

function frontendRedirect(pathQuery) {
  const base = getStockXConfig().frontendReturnBase;
  return `${base}${pathQuery}`;
}

router.get('/callback', async (req, res) => {
  try {
    if (req.query.error) {
      return res.redirect(frontendRedirect('/admin/stockx-audit?stockx=denied'));
    }
    const code = req.query.code;
    const state = req.query.state;
    if (!code) {
      return res.redirect(frontendRedirect('/admin/stockx-audit?stockx=missing_code'));
    }
    const consumed = await consumeOauthState(state);
    const user = await User.findById(consumed.userId);
    if (!user) {
      return res.redirect(frontendRedirect('/admin/stockx-audit?stockx=invalid_user'));
    }
    const isFounder = isFounderAdminEmail(user.email);
    const isSuper = user.role === 'superadmin';
    if (!isFounder && !isSuper) {
      return res.redirect(frontendRedirect('/admin/stockx-audit?stockx=forbidden'));
    }
    const tokens = await exchangeAuthorizationCode(code);
    await storeFounderTokens({ user, tokens });
    return res.redirect(frontendRedirect('/admin/stockx-audit?stockx=connected'));
  } catch (err) {
    const code = err?.code || 'callback_error';
    console.error('[stockx] callback failed', { code });
    return res.redirect(frontendRedirect(`/admin/stockx-audit?stockx=${encodeURIComponent(code)}`));
  }
});

router.use(auth, requireStockXFounderAccess());

router.get('/status', async (req, res) => {
  const connection = await getFounderConnectionStatus();
  return res.json({
    success: true,
    founderOnly: true,
    readOnly: true,
    customerFacingEnabled: isStockXCustomerFacingEnabled(),
    integrationEnabled: isStockXIntegrationEnabled(),
    credentials: credentialPresence(),
    credentialsConfigured: areStockXCredentialsConfigured(),
    redirectUri: getStockXConfig().redirectUri,
    diagnostics: getStockXStartupDiagnostics(),
    connection,
  });
});

router.get('/oauth/start', async (req, res) => {
  try {
    if (!areStockXCredentialsConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'STOCKX_NOT_CONFIGURED',
        message: 'StockX credentials are not configured on this environment.',
        credentials: credentialPresence(),
      });
    }
    const { state } = await createOauthState(req.stockxFounder, req.query.returnTo);
    const url = buildAuthorizeUrl(state);
    if (String(req.query.format || '') === 'json') {
      return res.json({ success: true, url });
    }
    return res.redirect(302, url);
  } catch (err) {
    return res.status(500).json({
      success: false,
      code: err.code || 'STOCKX_OAUTH_START_FAILED',
      message: 'Could not start StockX founder authorization.',
    });
  }
});

router.post('/oauth/disconnect', async (req, res) => {
  await disconnectFounderConnection();
  return res.json({ success: true, connected: false });
});

router.post('/audit', async (req, res) => {
  try {
    const report = await runStockXCapabilityAudit();
    return res.json({ success: true, report });
  } catch (err) {
    console.error('[stockx] audit failed', { code: err?.code || null });
    return res.status(500).json({
      success: false,
      code: err?.code || 'STOCKX_AUDIT_FAILED',
      message: 'StockX capability audit failed.',
    });
  }
});

router.all('*', (req, res) => {
  if (!['GET', 'POST'].includes(req.method)) {
    return res.status(405).json({
      success: false,
      code: 'STOCKX_WRITE_BLOCKED',
      message: 'StockX founder audit does not allow write operations.',
    });
  }
  return res.status(404).json({
    success: false,
    code: 'STOCKX_ROUTE_NOT_FOUND',
    message: 'Unknown StockX founder audit route.',
  });
});

module.exports = router;
