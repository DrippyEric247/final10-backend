const axios = require('axios');
const { getStockXConfig, areStockXCredentialsConfigured } = require('../config/stockxConfig');
const { getValidAccessToken } = require('./stockxOAuthService');

const ALLOWED_GET_PATHS = [
  /^\/catalog\/search$/,
  /^\/catalog\/products\/[^/]+$/,
  /^\/catalog\/products\/[^/]+\/variants$/,
  /^\/catalog\/products\/[^/]+\/variants\/[^/]+$/,
  /^\/catalog\/products\/[^/]+\/market-data$/,
  /^\/catalog\/products\/[^/]+\/variants\/[^/]+\/market-data$/,
  /^\/catalog\/products\/variants\/gtins\/[^/]+$/,
  /^\/selling\/orders\/history$/,
  /^\/catalog\/products\/[^/]+\/sales$/,
  /^\/catalog\/products\/[^/]+\/sales-history$/,
  /^\/catalog\/products\/[^/]+\/variants\/[^/]+\/sales$/,
  /^\/catalog\/products\/[^/]+\/variants\/[^/]+\/sales-history$/,
];

function normalizePath(path) {
  const raw = String(path || '').split('?')[0];
  if (!raw.startsWith('/')) return `/${raw}`;
  return raw;
}

function isAllowedReadPath(path) {
  const normalized = normalizePath(path);
  return ALLOWED_GET_PATHS.some((pattern) => pattern.test(normalized));
}

function assertReadOnlyRequest(method, path) {
  const verb = String(method || 'GET').toUpperCase();
  if (verb !== 'GET') {
    const err = new Error('StockX audit client allows GET requests only');
    err.code = 'STOCKX_WRITE_BLOCKED';
    throw err;
  }
  if (!isAllowedReadPath(path)) {
    const err = new Error('StockX path is not on the read-only audit allowlist');
    err.code = 'STOCKX_PATH_BLOCKED';
    throw err;
  }
}

function redactError(err) {
  return {
    message: err?.message || 'StockX request failed',
    code: err?.code || null,
    status: err?.response?.status || err?.status || null,
  };
}

async function stockxGet(path, { params } = {}) {
  assertReadOnlyRequest('GET', path);
  if (!areStockXCredentialsConfigured()) {
    const err = new Error('StockX credentials are not configured');
    err.code = 'STOCKX_NOT_CONFIGURED';
    throw err;
  }
  const cfg = getStockXConfig();
  const accessToken = await getValidAccessToken();
  const url = `${cfg.apiBase}${normalizePath(path)}`;
  const response = await axios.get(url, {
    params,
    timeout: 20000,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'x-api-key': cfg.apiKey,
      Accept: 'application/json',
    },
    validateStatus: () => true,
  });
  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    path: normalizePath(path),
    data: response.data,
  };
}

module.exports = {
  ALLOWED_GET_PATHS,
  isAllowedReadPath,
  assertReadOnlyRequest,
  stockxGet,
  redactError,
};
