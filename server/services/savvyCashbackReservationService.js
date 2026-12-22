/**
 * Cashback reservation design.
 * Points can be reserved only after redemption is explicitly enabled.
 * This phase keeps redemption disabled, so reserve/release refuse to move balances.
 */

const { isSavvyCashbackRedemptionEnabled } = require('../config/savvyCashbackConfig');
const { POLICY, canApproveCashbackClaim } = require('../config/savvyCashbackPolicy');

function redemptionDisabledError() {
  const err = new Error('Savvy Cashback redemption is not available.');
  err.status = 403;
  err.code = 'CASHBACK_REDEMPTION_DISABLED';
  return err;
}

/**
 * Future reservation contract:
 * - authenticated owner only
 * - verified settled purchase, never a screenshot, click, or customer receipt
 * - atomic debit into a reserved state
 * - idempotent claim key
 * - release reserved points if the claim is cancelled or rejected
 */
async function reserveSavvyForCashback() {
  if (!isSavvyCashbackRedemptionEnabled()) throw redemptionDisabledError();
  throw redemptionDisabledError();
}

async function releaseSavvyCashbackReservation() {
  if (!isSavvyCashbackRedemptionEnabled()) throw redemptionDisabledError();
  throw redemptionDisabledError();
}

module.exports = {
  POLICY,
  canApproveCashbackClaim,
  reserveSavvyForCashback,
  releaseSavvyCashbackReservation,
};
