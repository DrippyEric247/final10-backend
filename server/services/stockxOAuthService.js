const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const StockXFounderConnection = require('../models/StockXFounderConnection');
const StockXOauthState = require('../models/StockXOauthState');
const { encryptSecret, decryptSecret } = require('../lib/stockxTokenCrypto');
const { getStockXConfig, areStockXCredentialsConfigured } = require('../config/stockxConfig');
const { isFounderAdminEmail } = require('../lib/founderAdminAccess');

const STATE_TTL_MS = 10 * 60 * 1000;
const ACCESS_TOKEN_SKEW_MS = 60 * 1000;

function assertJwtSecret() {
  const secret = String(process.env.JWT_SECRET || '').trim();
  if (!secret) throw new Error('JWT_SECRET is required for StockX OAuth state');
  return secret;
}

function sanitizeReturnTo(returnTo) {
  const value = String(returnTo || '/admin/stockx-audit');
  if (!value.startsWith('/admin/stockx-audit')) return '/admin/stockx-audit';
  return value;
}

async function createOauthState(user, returnTo) {
  const nonce = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + STATE_TTL_MS);
  await StockXOauthState.create({
    nonce,
    userId: user._id,
    returnTo: sanitizeReturnTo(returnTo),
    expiresAt,
  });
  const state = jwt.sign(
    {
      purpose: 'stockx_oauth',
      uid: String(user._id),
      nonce,
    },
    assertJwtSecret(),
    { expiresIn: '10m' }
  );
  return { state, nonce, expiresAt };
}

async function consumeOauthState(rawState) {
  if (!rawState) {
    const err = new Error('Missing OAuth state');
    err.code = 'STOCKX_STATE_MISSING';
    throw err;
  }
  let decoded;
  try {
    decoded = jwt.verify(String(rawState), assertJwtSecret());
  } catch (verifyErr) {
    const err = new Error('Invalid OAuth state');
    err.code = 'STOCKX_STATE_INVALID';
    throw err;
  }
  if (decoded?.purpose !== 'stockx_oauth' || !decoded?.uid || !decoded?.nonce) {
    const err = new Error('Invalid OAuth state');
    err.code = 'STOCKX_STATE_INVALID';
    throw err;
  }

  const record = await StockXOauthState.findOne({ nonce: decoded.nonce });
  if (!record) {
    const err = new Error('Unknown OAuth state');
    err.code = 'STOCKX_STATE_UNKNOWN';
    throw err;
  }
  if (record.consumedAt) {
    const err = new Error('OAuth state already used');
    err.code = 'STOCKX_STATE_REPLAY';
    throw err;
  }
  if (record.expiresAt.getTime() <= Date.now()) {
    const err = new Error('OAuth state expired');
    err.code = 'STOCKX_STATE_EXPIRED';
    throw err;
  }
  if (String(record.userId) !== String(decoded.uid)) {
    const err = new Error('OAuth state user mismatch');
    err.code = 'STOCKX_STATE_MISMATCH';
    throw err;
  }

  record.consumedAt = new Date();
  await record.save();
  return {
    userId: String(record.userId),
    returnTo: sanitizeReturnTo(record.returnTo),
  };
}

function buildAuthorizeUrl(state) {
  const cfg = getStockXConfig();
  if (!cfg.clientId) {
    const err = new Error('StockX client ID is not configured');
    err.code = 'STOCKX_NOT_CONFIGURED';
    throw err;
  }
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: cfg.scope,
    audience: cfg.audience,
    state,
  });
  return `${cfg.authDomain}/authorize?${params.toString()}`;
}

async function exchangeAuthorizationCode(code) {
  const cfg = getStockXConfig();
  if (!areStockXCredentialsConfigured()) {
    const err = new Error('StockX credentials are not configured');
    err.code = 'STOCKX_NOT_CONFIGURED';
    throw err;
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code: String(code),
    redirect_uri: cfg.redirectUri,
  });
  const { data } = await axios.post(`${cfg.authDomain}/oauth/token`, body.toString(), {
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    timeout: 20000,
    validateStatus: () => true,
  });
  if (!data?.access_token) {
    const err = new Error('StockX token exchange failed');
    err.code = 'STOCKX_TOKEN_EXCHANGE_FAILED';
    err.status = data?.error || 'token_exchange_failed';
    throw err;
  }
  return data;
}

async function refreshAccessToken(refreshToken) {
  const cfg = getStockXConfig();
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    audience: cfg.audience,
    refresh_token: String(refreshToken),
  });
  const { data } = await axios.post(`${cfg.authDomain}/oauth/token`, body.toString(), {
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    timeout: 20000,
    validateStatus: () => true,
  });
  if (!data?.access_token) {
    const err = new Error('StockX token refresh failed');
    err.code = 'STOCKX_TOKEN_REFRESH_FAILED';
    throw err;
  }
  return data;
}

function expiryFromTokenPayload(payload) {
  const expiresIn = Number(payload?.expires_in);
  const seconds = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 12 * 60 * 60;
  return new Date(Date.now() + seconds * 1000);
}

async function storeFounderTokens({ user, tokens }) {
  const update = {
    key: 'founder',
    connectedByUserId: user._id,
    connectedByEmail: user.email || null,
    accessTokenEnc: encryptSecret(tokens.access_token),
    refreshTokenEnc: tokens.refresh_token
      ? encryptSecret(tokens.refresh_token)
      : undefined,
    idTokenEnc: tokens.id_token ? encryptSecret(tokens.id_token) : undefined,
    tokenType: tokens.token_type || 'Bearer',
    scope: tokens.scope || getStockXConfig().scope,
    expiresAt: expiryFromTokenPayload(tokens),
    connectedAt: new Date(),
  };
  if (!tokens.refresh_token) delete update.refreshTokenEnc;
  if (!tokens.id_token) delete update.idTokenEnc;

  const existing = await StockXFounderConnection.findOne({ key: 'founder' }).select(
    '+accessTokenEnc +refreshTokenEnc +idTokenEnc'
  );
  if (existing && !tokens.refresh_token && existing.refreshTokenEnc) {
    update.refreshTokenEnc = existing.refreshTokenEnc;
  }

  const saved = await StockXFounderConnection.findOneAndUpdate(
    { key: 'founder' },
    { $set: update },
    { upsert: true, new: true }
  ).select('+accessTokenEnc +refreshTokenEnc +idTokenEnc');
  return saved;
}

async function loadFounderConnection() {
  return StockXFounderConnection.findOne({ key: 'founder' }).select(
    '+accessTokenEnc +refreshTokenEnc +idTokenEnc'
  );
}

async function getFounderConnectionStatus() {
  const connection = await StockXFounderConnection.findOne({ key: 'founder' }).select(
    '+refreshTokenEnc'
  );
  if (!connection) {
    return {
      connected: false,
      connectedAt: null,
      expiresAt: null,
      lastRefreshAt: null,
      hasRefreshToken: false,
      scope: null,
      connectedByEmail: null,
    };
  }
  return connection.toSafeStatus();
}

async function getValidAccessToken() {
  const connection = await loadFounderConnection();
  if (!connection?.accessTokenEnc) {
    const err = new Error('StockX founder connection is not authorized');
    err.code = 'STOCKX_NOT_CONNECTED';
    throw err;
  }

  const expiresAt = connection.expiresAt ? connection.expiresAt.getTime() : 0;
  if (expiresAt - ACCESS_TOKEN_SKEW_MS > Date.now()) {
    return decryptSecret(connection.accessTokenEnc);
  }

  if (!connection.refreshTokenEnc) {
    const err = new Error('StockX access token expired');
    err.code = 'STOCKX_TOKEN_EXPIRED';
    throw err;
  }

  const refreshed = await refreshAccessToken(decryptSecret(connection.refreshTokenEnc));
  connection.accessTokenEnc = encryptSecret(refreshed.access_token);
  if (refreshed.refresh_token) {
    connection.refreshTokenEnc = encryptSecret(refreshed.refresh_token);
  }
  if (refreshed.id_token) {
    connection.idTokenEnc = encryptSecret(refreshed.id_token);
  }
  connection.expiresAt = expiryFromTokenPayload(refreshed);
  connection.lastRefreshAt = new Date();
  if (refreshed.scope) connection.scope = refreshed.scope;
  await connection.save();
  return decryptSecret(connection.accessTokenEnc);
}

async function disconnectFounderConnection() {
  await StockXFounderConnection.deleteMany({ key: 'founder' });
}

function founderMayConnect(user) {
  if (!user) return false;
  if (isFounderAdminEmail(user.email)) return true;
  return user.role === 'superadmin';
}

module.exports = {
  createOauthState,
  consumeOauthState,
  buildAuthorizeUrl,
  exchangeAuthorizationCode,
  refreshAccessToken,
  storeFounderTokens,
  loadFounderConnection,
  getFounderConnectionStatus,
  getValidAccessToken,
  disconnectFounderConnection,
  founderMayConnect,
  sanitizeReturnTo,
};
