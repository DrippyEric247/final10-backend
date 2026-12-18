/**
 * Savvy Scout Market Discovery V0.1
 * Default off. A process-local admin override never writes env files and
 * cannot enable the feature on a production host unless BETA_MODE is on.
 */

const { envFlag, isProduction, looksLikePlaceholder } = require('./envValidation');
const { isBetaMode } = require('./betaMode');

let runtimeOverride = null;

function isSavvyMarketDiscoveryEnabled() {
  if (runtimeOverride === true || runtimeOverride === false) return runtimeOverride;
  return envFlag('SAVVY_MARKET_DISCOVERY_ENABLED');
}

function isSavvyMarketWorkerEnabled() {
  return isSavvyMarketDiscoveryEnabled() && envFlag('SAVVY_MARKET_DISCOVERY_WORKER');
}

/** Observe aggregated marketplace searches for background research (default on in beta / non-production). */
function isSavvyMarketNetworkObserveEnabled() {
  const forcedOff = String(process.env.SAVVY_MARKET_NETWORK_OBSERVE || '').trim().toLowerCase() === 'false';
  if (forcedOff) return false;
  if (envFlag('SAVVY_MARKET_NETWORK_OBSERVE')) return true;
  return isBetaMode() || !isProduction();
}

function isSavvyMarketSchedulerEnabled() {
  return (
    isSavvyMarketDiscoveryEnabled() &&
    isSavvyMarketWorkerEnabled() &&
    envFlag('SAVVY_MARKET_DISCOVERY_SCHEDULER')
  );
}

function isMarketDiscoveryAdminSurface() {
  if (isProduction() && !isBetaMode()) return false;
  return true;
}

function canSetRuntimeMarketFlag() {
  return isMarketDiscoveryAdminSurface();
}

function setSavvyMarketDiscoveryRuntimeEnabled(value) {
  if (!canSetRuntimeMarketFlag()) {
    const err = new Error('Market Discovery flag changes are limited to beta and local test hosts.');
    err.status = 403;
    err.code = 'MARKET_FLAG_LOCKED';
    throw err;
  }
  runtimeOverride = value === true;
  return getSavvyMarketFlagState();
}

function clearSavvyMarketDiscoveryRuntimeOverride() {
  runtimeOverride = null;
}

function getSavvyMarketFlagState() {
  return {
    enabled: isSavvyMarketDiscoveryEnabled(),
    envEnabled: envFlag('SAVVY_MARKET_DISCOVERY_ENABLED'),
    runtimeOverride,
    workerEnabled: isSavvyMarketWorkerEnabled(),
    schedulerEnabled: isSavvyMarketSchedulerEnabled(),
    adminSurface: isMarketDiscoveryAdminSurface(),
    pageFetchEnabled: envFlag('SAVVY_MARKET_PAGE_FETCH'),
  };
}

function toPositiveInt(raw, fallback) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function getSavvyMarketLimits() {
  return {
    freshnessMs: toPositiveInt(process.env.SAVVY_MARKET_FRESHNESS_MS, 7 * 24 * 60 * 60 * 1000),
    jobTimeoutMs: toPositiveInt(process.env.SAVVY_MARKET_JOB_TIMEOUT_MS, 20000),
    maxAttempts: Math.min(3, toPositiveInt(process.env.SAVVY_MARKET_JOB_MAX_ATTEMPTS, 2)),
    sourceBudget: Math.min(4, toPositiveInt(process.env.SAVVY_MARKET_SOURCE_BUDGET, 2)),
    maxResultsPerSearch: Math.min(20, toPositiveInt(process.env.SAVVY_MARKET_MAX_RESULTS, 10)),
    maxCompetitors: 5,
    maxAccessories: 3,
    minComparableSample: 2,
    schedulerBatch: 5,
  };
}

function secretConfigured(name) {
  const raw = String(process.env[name] || '').trim();
  if (!raw) return false;
  if (looksLikePlaceholder(raw)) return false;
  return true;
}

module.exports = {
  isSavvyMarketDiscoveryEnabled,
  isSavvyMarketNetworkObserveEnabled,
  isSavvyMarketWorkerEnabled,
  isSavvyMarketSchedulerEnabled,
  isMarketDiscoveryAdminSurface,
  canSetRuntimeMarketFlag,
  setSavvyMarketDiscoveryRuntimeEnabled,
  clearSavvyMarketDiscoveryRuntimeOverride,
  getSavvyMarketFlagState,
  getSavvyMarketLimits,
  secretConfigured,
};
