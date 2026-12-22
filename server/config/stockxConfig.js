/**
 * StockX founder-audit configuration.
 * Customer-facing StockX stays hard-disabled. Secret VALUES are never logged.
 */

const { isBetaMode } = require('./betaMode');

const REGISTERED_BETA_CALLBACK =
  'https://final10-backend-beta-beta.up.railway.app/api/stockx/callback';
const DEFAULT_BETA_FRONTEND = 'https://final10-beta.vercel.app';
const DEFAULT_PRODUCTION_FRONTEND = 'https://final10.app';
const STOCKX_AUTH_DOMAIN = 'https://accounts.stockx.com';
const STOCKX_API_BASE = 'https://api.stockx.com/v2';
const STOCKX_AUDIENCE = 'gateway.stockx.com';
const STOCKX_SCOPE = 'offline_access openid';

const CREDENTIAL_ENV_NAMES = Object.freeze([
  'STOCKX_CLIENT_ID',
  'STOCKX_CLIENT_SECRET',
  'STOCKX_API_KEY',
]);

function readEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value || value === 'undefined' || value === 'null') return null;
  return value;
}

function credentialPresence() {
  return {
    clientIdConfigured: Boolean(readEnv('STOCKX_CLIENT_ID')),
    clientSecretConfigured: Boolean(readEnv('STOCKX_CLIENT_SECRET')),
    apiKeyConfigured: Boolean(readEnv('STOCKX_API_KEY')),
  };
}

function areStockXCredentialsConfigured() {
  const presence = credentialPresence();
  return (
    presence.clientIdConfigured &&
    presence.clientSecretConfigured &&
    presence.apiKeyConfigured
  );
}

/** Customer-facing StockX is permanently off for this audit phase. */
function isStockXCustomerFacingEnabled() {
  return false;
}

function isStockXIntegrationEnabled() {
  return false;
}

function getStockXRedirectUri() {
  return readEnv('STOCKX_REDIRECT_URI') || REGISTERED_BETA_CALLBACK;
}

function getStockXFrontendReturnBase() {
  const explicit = readEnv('STOCKX_FRONTEND_RETURN_URL') || readEnv('EMAIL_APP_LINK_BASE_URL');
  if (explicit) return explicit.replace(/\/$/, '');
  return isBetaMode() ? DEFAULT_BETA_FRONTEND : DEFAULT_PRODUCTION_FRONTEND;
}

function getStockXConfig() {
  return {
    clientId: readEnv('STOCKX_CLIENT_ID'),
    clientSecret: readEnv('STOCKX_CLIENT_SECRET'),
    apiKey: readEnv('STOCKX_API_KEY'),
    redirectUri: getStockXRedirectUri(),
    frontendReturnBase: getStockXFrontendReturnBase(),
    authDomain: STOCKX_AUTH_DOMAIN,
    apiBase: STOCKX_API_BASE,
    audience: STOCKX_AUDIENCE,
    scope: STOCKX_SCOPE,
    credentialsConfigured: areStockXCredentialsConfigured(),
    customerFacingEnabled: isStockXCustomerFacingEnabled(),
    integrationEnabled: isStockXIntegrationEnabled(),
    founderAuditEnabled: true,
    readOnly: true,
  };
}

function getStockXPublicConfig() {
  return {
    stockxIntegrationEnabled: isStockXIntegrationEnabled(),
    stockxCustomerFacingEnabled: isStockXCustomerFacingEnabled(),
  };
}

function getStockXStartupDiagnostics() {
  const presence = credentialPresence();
  return {
    ...presence,
    credentialsConfigured: areStockXCredentialsConfigured(),
    redirectUriConfigured: Boolean(readEnv('STOCKX_REDIRECT_URI')),
    redirectUriMatchesRegisteredBeta: getStockXRedirectUri() === REGISTERED_BETA_CALLBACK,
    customerFacingEnabled: isStockXCustomerFacingEnabled(),
    integrationEnabled: isStockXIntegrationEnabled(),
    expectedCredentialNames: CREDENTIAL_ENV_NAMES.slice(),
  };
}

function logStockXStartupConfig() {
  const diag = getStockXStartupDiagnostics();
  console.log('[stockx] founder audit config', {
    clientIdConfigured: diag.clientIdConfigured,
    clientSecretConfigured: diag.clientSecretConfigured,
    apiKeyConfigured: diag.apiKeyConfigured,
    credentialsConfigured: diag.credentialsConfigured,
    redirectUriConfigured: diag.redirectUriConfigured,
    redirectUriMatchesRegisteredBeta: diag.redirectUriMatchesRegisteredBeta,
    customerFacingEnabled: diag.customerFacingEnabled,
    integrationEnabled: diag.integrationEnabled,
  });
}

module.exports = {
  REGISTERED_BETA_CALLBACK,
  CREDENTIAL_ENV_NAMES,
  STOCKX_AUTH_DOMAIN,
  STOCKX_API_BASE,
  STOCKX_AUDIENCE,
  STOCKX_SCOPE,
  credentialPresence,
  areStockXCredentialsConfigured,
  isStockXCustomerFacingEnabled,
  isStockXIntegrationEnabled,
  getStockXRedirectUri,
  getStockXFrontendReturnBase,
  getStockXConfig,
  getStockXPublicConfig,
  getStockXStartupDiagnostics,
  logStockXStartupConfig,
};
