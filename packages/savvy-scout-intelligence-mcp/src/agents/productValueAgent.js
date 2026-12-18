import { matchProductIdentity, CLAIM_TYPES } from "@savvy/core/intelligence";

export function runProductValueAgent({ listing }) {
  const identity = matchProductIdentity(listing?.title);
  const findings = [
    {
      type: "identity_match",
      matchQuality: identity.matchQuality,
      brand: identity.brand,
      model: identity.model,
      confidence: identity.confidence,
    },
  ];

  let resaleEstimate = null;
  const msrpClaim = /\b(retail|msrp)\s*\$?\s*(\d{3,})/i.test(String(listing?.title || ""));
  if (msrpClaim) {
    findings.push({
      type: "retail_claim_detected",
      claimType: CLAIM_TYPES.USER_CLAIM,
      message: "Listing mentions retail/MSRP — not used as sold evidence.",
    });
  }

  return {
    status: "complete",
    findings,
    identity,
    claimedRetailInflation: msrpClaim,
    resaleEstimate,
  };
}