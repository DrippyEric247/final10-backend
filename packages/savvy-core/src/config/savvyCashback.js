/**
 * Savvy Cashback foundation.
 * Monetary redemption stays off. The conversion rate is a planning figure only.
 */

export const SAVVY_CASHBACK = Object.freeze({
  previewTitle: "Savvy Cashback — Coming Soon",
  previewTagline: "Get to stackin'!",
  redemptionEnabled: false,
  rateFinalized: false,
  proposedPointsPerDollar: 100,
  proposedExamplePoints: 10000,
  proposedExampleUsd: 100,
});

export function savvyCashbackPreviewCopy() {
  return {
    title: SAVVY_CASHBACK.previewTitle,
    tagline: SAVVY_CASHBACK.previewTagline,
    notice:
      "Monetary redemption is not available. The conversion rate is not finalized. 100 Savvy Points = $1 is a planning figure only.",
  };
}

export function proposedCashbackUsd(points) {
  const n = Math.max(0, Math.round(Number(points) || 0));
  return Number((n / SAVVY_CASHBACK.proposedPointsPerDollar).toFixed(2));
}
