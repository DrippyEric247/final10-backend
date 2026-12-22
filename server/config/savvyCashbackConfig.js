/**
 * Savvy Cashback runtime flags.
 * Preview can be shown. Payouts cannot be enabled in this phase.
 * Keep in sync with packages/savvy-core/src/config/savvyCashback.js.
 */

const PROPOSED_POINTS_PER_DOLLAR = 100;

function envFlag(name, defaultValue = false) {
  const raw = process.env[name];
  if (raw == null || raw === '') return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(String(raw).trim().toLowerCase());
}

function isSavvyCashbackPreviewEnabled() {
  return envFlag('SAVVY_CASHBACK_PREVIEW', false);
}

function isSavvyCashbackRedemptionEnabled() {
  return false;
}

function savvyCashbackPublicConfig() {
  return {
    savvyCashbackPreview: isSavvyCashbackPreviewEnabled(),
    savvyCashbackRedemptionEnabled: isSavvyCashbackRedemptionEnabled(),
    savvyCashbackRateFinalized: false,
    savvyCashbackProposedPointsPerDollar: PROPOSED_POINTS_PER_DOLLAR,
  };
}

module.exports = {
  isSavvyCashbackPreviewEnabled,
  isSavvyCashbackRedemptionEnabled,
  savvyCashbackPublicConfig,
};
