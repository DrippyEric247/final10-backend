const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const StockXOauthState = require('../models/StockXOauthState');
const StockXFounderConnection = require('../models/StockXFounderConnection');
const {
  isStockXCustomerFacingEnabled,
  isStockXIntegrationEnabled,
  getStockXPublicConfig,
  getStockXRedirectUri,
  REGISTERED_BETA_CALLBACK,
} = require('../config/stockxConfig');
const { getPublicConfig } = require('../config/public');
const { encryptSecret, decryptSecret } = require('../lib/stockxTokenCrypto');
const {
  assertReadOnlyRequest,
  isAllowedReadPath,
} = require('../services/stockxApiClient');
const { createOauthState, consumeOauthState } = require('../services/stockxOAuthService');
const {
  classifyStockXResult,
  summarizeErrorBody,
  summarizeMarket,
} = require('../services/stockxAuditService');
const stockxRoutes = require('../routes/stockxRoutes');

const RAW_MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/final10';
const localMongo = /127\.0\.0\.1|localhost/.test(RAW_MONGODB_URI);
const MONGODB_URI = localMongo
  ? RAW_MONGODB_URI.replace(/\/[^/?]+(\?|$)/, '/final10_stockx_oauth_test$1')
  : '';
const describeReal = localMongo ? describe : describe.skip;

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET);
}

describe('StockX founder OAuth and read-only audit guards', () => {
  const envSnapshot = { ...process.env };

  beforeAll(() => {
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = 'stockx-founder-oauth-test-secret-key';
    }
  });

  afterEach(() => {
    for (const key of [
      'STOCKX_CUSTOMER_FACING_ENABLED',
      'STOCKX_INTEGRATION_ENABLED',
      'STOCKX_REDIRECT_URI',
    ]) {
      if (envSnapshot[key] == null) delete process.env[key];
      else process.env[key] = envSnapshot[key];
    }
  });

  test('customer-facing StockX stays disabled even if env flags are set', () => {
    process.env.STOCKX_CUSTOMER_FACING_ENABLED = 'true';
    process.env.STOCKX_INTEGRATION_ENABLED = 'true';
    expect(isStockXCustomerFacingEnabled()).toBe(false);
    expect(isStockXIntegrationEnabled()).toBe(false);
    expect(getStockXPublicConfig().stockxCustomerFacingEnabled).toBe(false);
    expect(getPublicConfig().stockxIntegrationEnabled).toBe(false);
    expect(getPublicConfig().savvyCashbackRedemptionEnabled).toBe(false);
  });

  test('registered beta callback is the default redirect URI', () => {
    delete process.env.STOCKX_REDIRECT_URI;
    expect(getStockXRedirectUri()).toBe(REGISTERED_BETA_CALLBACK);
  });

  test('token encryption round-trips and does not store plaintext', () => {
    const cipher = encryptSecret('plain-access-token-value');
    expect(cipher).toBeTruthy();
    expect(cipher).not.toContain('plain-access-token-value');
    expect(decryptSecret(cipher)).toBe('plain-access-token-value');
  });

  test('audit client blocks writes and unknown paths', () => {
    expect(isAllowedReadPath('/catalog/search')).toBe(true);
    expect(isAllowedReadPath('/selling/listings')).toBe(false);
    expect(() => assertReadOnlyRequest('POST', '/catalog/search')).toThrow(/GET requests only/);
    expect(() => assertReadOnlyRequest('GET', '/selling/listings')).toThrow(/allowlist/);
    expect(() => assertReadOnlyRequest('DELETE', '/selling/orders/history')).toThrow(/GET requests only/);
  });

  test('market summary reports bid, ask, sell faster, and earn more field presence', () => {
    const summary = summarizeMarket([
      {
        productId: 'p1',
        variantId: 'v1',
        lowestAskAmount: '120',
        highestBidAmount: '110',
        sellFasterAmount: '119',
        earnMoreAmount: '125',
      },
    ]);
    expect(summary.fields.lowestAskAmount).toBe(true);
    expect(summary.fields.highestBidAmount).toBe(true);
    expect(summary.fields.sellFasterAmount).toBe(true);
    expect(summary.fields.earnMoreAmount).toBe(true);
  });

  test('market summary reads nested standardMarketData when top-level amounts are absent', () => {
    const summary = summarizeMarket({
      productId: 'p1',
      variantId: 'v1',
      currencyCode: 'USD',
      standardMarketData: {
        lowestAsk: '210',
        highestBidAmount: '190',
        sellFaster: '209',
        earnMore: '215',
      },
    });
    expect(summary.received).toBe(true);
    expect(summary.fields.lowestAskAmount).toBe(true);
    expect(summary.fields.highestBidAmount).toBe(true);
    expect(summary.fields.sellFasterAmount).toBe(true);
    expect(summary.fields.earnMoreAmount).toBe(true);
    expect(summary.fieldSources.lowestAskAmount).toBe('standardMarketData');
    expect(summary.liveProbe.lowestAskAmount).toBe('210');
    expect(summary.liveProbe.highestBidAmount).toBe('190');
    expect(summary.liveProbe.sellFasterAmount).toBe('209');
    expect(summary.liveProbe.earnMoreAmount).toBe('215');
  });

  test('market summary does not treat StockX error bodies as received market data', () => {
    const summary = summarizeMarket({
      errorMessage: 'Please setup valid billing and shipping information on www.stockx.com',
      statusCode: 400,
    });
    expect(summary.received).toBe(false);
    expect(summary.error).toMatch(/billing and shipping/i);
  });

  test('error reporting prefers StockX errorMessage and classifies account setup separately', () => {
    expect(
      summarizeErrorBody({
        errorMessage: 'Please setup valid billing and shipping information on www.stockx.com',
        statusCode: 400,
      })
    ).toMatch(/billing and shipping/i);
    expect(
      classifyStockXResult(400, {
        errorMessage: 'Please setup valid billing and shipping information on www.stockx.com',
        statusCode: 400,
      }).class
    ).toBe('account_setup_required');
    expect(classifyStockXResult(429, { message: 'Too Many Requests' }).class).toBe('rate_limit');
    expect(classifyStockXResult(403, { message: 'Unauthorized' }).class).toBe(
      'insufficient_permissions_or_auth'
    );
  });
});

describeReal('StockX founder OAuth state and route permissions', () => {
  let founder;
  let ordinary;
  const createdIds = [];

  beforeAll(async () => {
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = 'stockx-founder-oauth-test-secret-key';
    }
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(MONGODB_URI);
    }
  });

  afterAll(async () => {
    await StockXOauthState.deleteMany({ userId: { $in: createdIds } });
    await StockXFounderConnection.deleteMany({ connectedByUserId: { $in: createdIds } });
    await User.deleteMany({ _id: { $in: createdIds } });
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    const suffix = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    founder = await User.create({
      username: `sx_founder_${suffix}`,
      email: 'ericvasquez012@gmail.com',
      password: 'testpass123456',
      referralCode: `sxf_${suffix}`,
      role: 'admin',
    });
    ordinary = await User.create({
      username: `sx_user_${suffix}`,
      email: `sx_user_${suffix}@example.com`,
      password: 'testpass123456',
      referralCode: `sxu_${suffix}`,
      role: 'user',
    });
    createdIds.push(founder._id, ordinary._id);
  });

  afterEach(async () => {
    await StockXOauthState.deleteMany({ userId: { $in: [founder._id, ordinary._id] } });
    await User.deleteMany({ _id: { $in: [founder._id, ordinary._id] } });
  });

  test('OAuth state is single-use and rejects replay', async () => {
    const { state } = await createOauthState(founder, '/admin/stockx-audit');
    const first = await consumeOauthState(state);
    expect(first.userId).toBe(String(founder._id));
    await expect(consumeOauthState(state)).rejects.toMatchObject({ code: 'STOCKX_STATE_REPLAY' });
  });

  test('ordinary users cannot read StockX founder status', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/stockx', stockxRoutes);
    app.use((err, _req, res, _next) => {
      res.status(err.status || 500).json({ code: err.code, message: err.message });
    });
    const server = await new Promise((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => resolve(started));
    });
    try {
      const { port } = server.address();
      const denied = await fetch(`http://127.0.0.1:${port}/api/stockx/status`, {
        headers: { Authorization: `Bearer ${signToken(ordinary._id)}` },
      });
      expect(denied.status).toBe(403);

      const allowed = await fetch(`http://127.0.0.1:${port}/api/stockx/status`, {
        headers: { Authorization: `Bearer ${signToken(founder._id)}` },
      });
      expect(allowed.status).toBe(200);
      const body = await allowed.json();
      expect(body.customerFacingEnabled).toBe(false);
      expect(body.integrationEnabled).toBe(false);
      expect(body.readOnly).toBe(true);
      expect(JSON.stringify(body)).not.toMatch(/"access_token"|client_secret=|STOCKX_API_KEY=/i);
      expect(body.redirectUri).toBe(REGISTERED_BETA_CALLBACK);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
