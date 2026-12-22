/**
 * Background economy-security flagging.
 * Monitoring only. Does not require an admin to start a scan.
 */
const { withJobLease } = require('../lib/distributedJobLock');
const { scanMonitoringFlags } = require('./economySecurityService');

function isEconomySecurityAutoScanEnabled() {
  return String(process.env.DISABLE_ECONOMY_SECURITY_AUTOSCAN || '').toLowerCase() !== 'true';
}

async function runAutomaticEconomySecurityScan({ trigger = 'cron' } = {}) {
  if (!isEconomySecurityAutoScanEnabled()) {
    return { skipped: true, reason: 'disabled', monitoringOnly: true, balancesModified: false };
  }
  const leased = await withJobLease(
    'job:economy_security_scan',
    async () => scanMonitoringFlags({ trigger }),
    { leaseMs: 9 * 60 * 1000 }
  );
  if (leased && leased.skipped) {
    return { skipped: true, reason: leased.reason, monitoringOnly: true, balancesModified: false };
  }
  return leased.result || leased;
}

module.exports = {
  isEconomySecurityAutoScanEnabled,
  runAutomaticEconomySecurityScan,
};
