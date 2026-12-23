/**
 * Configurable Savvy Core retention policy.
 *
 * Destructive apply flags default OFF. Expiration status updates are separate
 * from deletion. Production cleanup requires explicit founder approval.
 */

function envFlag(name) {
  const raw = String(process.env[name] || '').trim().toLowerCase();
  return raw === 'true' || raw === '1';
}

function envInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function getRetentionPolicy() {
  return {
    listingRetentionDays: envInt('LISTING_RETENTION_DAYS', 30),
    listingRetentionApply: envFlag('LISTING_RETENTION_APPLY'),
    listingExpirationApply: envFlag('LISTING_EXPIRATION_APPLY'),
    alertMatchHistoryMax: envInt('ALERT_MATCH_HISTORY_MAX', 50),
    alertMatchRetentionApply: envFlag('ALERT_MATCH_RETENTION_APPLY'),
    rateLimitTtlEnabled: process.env.RATE_LIMIT_TTL_ENABLED == null
      ? true
      : envFlag('RATE_LIMIT_TTL_ENABLED'),
    cacheRetentionDays: envInt('CACHE_RETENTION_DAYS', 7),
    preserveReferencedListings: true,
    treatExpiredListingAsSale: false,
  };
}

function isBetaRetentionRuntime() {
  const { isBetaMode } = require('./betaMode');
  const { isProduction } = require('./envValidation');
  return isBetaMode() || !isProduction();
}

module.exports = {
  getRetentionPolicy,
  isBetaRetentionRuntime,
};
