/**
 * Savvy Cashback planning policy.
 * These rules are the Phase 2/3 design. They do not move balances or pay cash.
 */

const POLICY = Object.freeze({
  redemptionEnabled: false,
  rateFinalized: false,
  proposedPointsPerDollar: 100,
  proposedExamplePoints: 10000,
  proposedExampleUsd: 100,
  verification: Object.freeze({
    requireAuthenticatedOwner: true,
    requireMarketplaceOrAffiliateReport: true,
    requireSettledTransaction: true,
    rejectScreenshotOnly: true,
    rejectLinkClickOnly: true,
    rejectCustomerReceiptOnly: true,
    clawbackOnReturnCancelOrRefund: true,
    rejectDuplicateCashbackClaims: true,
  }),
  reservation: Object.freeze({
    reserveOnApprovedRedemption: true,
    preventDoubleSpend: true,
    releaseOnCancelOrReject: true,
    atomic: true,
    idempotent: true,
  }),
  funding: Object.freeze({
    reserveMultipleOfOutstandingLiability: 2,
    maxRedemptionShareOfConfirmedAffiliateRevenue: 0.4,
    perUserDailyCashbackUsdCap: 25,
    perUserMonthlyCashbackUsdCap: 100,
    newAccountHoldDays: 30,
    settlementHoldDays: 14,
    requireFundedReserveBeforeEnable: true,
  }),
});

function proposedLiabilityUsd(points) {
  const n = Math.max(0, Math.round(Number(points) || 0));
  return Number((n / POLICY.proposedPointsPerDollar).toFixed(2));
}

function canApproveCashbackClaim(evidence = {}) {
  if (!POLICY.redemptionEnabled) {
    return { ok: false, code: 'CASHBACK_REDEMPTION_DISABLED' };
  }
  if (!evidence.authenticatedOwner) return { ok: false, code: 'OWNER_REQUIRED' };
  if (!evidence.marketplaceOrAffiliateReport) return { ok: false, code: 'MARKETPLACE_REPORT_REQUIRED' };
  if (!evidence.settled) return { ok: false, code: 'SETTLEMENT_REQUIRED' };
  if (evidence.returned || evidence.cancelled || evidence.refunded) {
    return { ok: false, code: 'PURCHASE_NOT_ELIGIBLE' };
  }
  if (evidence.duplicateClaim) return { ok: false, code: 'DUPLICATE_CLAIM' };
  if (evidence.screenshotOnly || evidence.linkClickOnly || evidence.customerReceiptOnly) {
    return { ok: false, code: 'UNTRUSTED_EVIDENCE' };
  }
  return { ok: true };
}

module.exports = {
  POLICY,
  proposedLiabilityUsd,
  canApproveCashbackClaim,
};
