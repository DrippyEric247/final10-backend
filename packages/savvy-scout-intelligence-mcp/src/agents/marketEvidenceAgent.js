import { CLAIM_TYPES, summarizeSoldComparables } from "@savvy/core/intelligence";

export function runMarketEvidenceAgent({ listing, signals = [] }) {
  const sold = summarizeSoldComparables(signals);
  const findings = [];

  if (sold.hasVerifiedSold) {
    findings.push({
      type: "verified_sold_range",
      claimType: CLAIM_TYPES.VERIFIED_FACT,
      low: sold.low,
      high: sold.high,
      median: sold.median,
      count: sold.count,
    });
  } else {
    findings.push({
      type: "no_verified_sold",
      claimType: CLAIM_TYPES.UNKNOWN,
      message: "No authorized sold comparables supplied.",
    });
  }

  const asking = Number(listing?.price);
  let priceAdvantagePct = null;
  if (sold.hasVerifiedSold && Number.isFinite(asking) && sold.median > 0) {
    priceAdvantagePct = (sold.median - asking) / sold.median;
  }

  return {
    status: "complete",
    findings,
    sold,
    priceAdvantagePct,
  };
}