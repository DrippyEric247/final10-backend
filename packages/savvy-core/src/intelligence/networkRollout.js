/**
 * Savvy Scout Market Intelligence Network — progressive public rollout.
 * Capabilities stay off until validation requirements pass; unfinished work remains callable in beta labs.
 */

import { CLAIM_TYPES } from "./constants.js";

export const INTELLIGENCE_CAPABILITIES = Object.freeze({
  basic_listing: Object.freeze({
    id: "basic_listing",
    label: "Listing facts",
    defaultPublic: true,
    validation: {},
  }),
  buyer_protection: Object.freeze({
    id: "buyer_protection",
    label: "Buyer protection & counterfeit signals",
    defaultPublic: true,
    validation: {},
  }),
  verified_market_value: Object.freeze({
    id: "verified_market_value",
    label: "Verified market value",
    defaultPublic: false,
    validation: { minVerifiedSoldSamples: 2, envFlag: "SCOUT_INTEL_PUBLIC_MARKET_VALUE" },
  }),
  evidence_savings: Object.freeze({
    id: "evidence_savings",
    label: "Evidence-backed savings",
    defaultPublic: false,
    validation: {
      minVerifiedSoldSamples: 2,
      requireVerifiedMarketValue: true,
      envFlag: "SCOUT_INTEL_PUBLIC_SAVINGS",
    },
  }),
  coupon_intelligence: Object.freeze({
    id: "coupon_intelligence",
    label: "Coupon intelligence",
    defaultPublic: false,
    validation: { envFlag: "SCOUT_INTEL_PUBLIC_COUPON" },
  }),
  restoration_opportunity: Object.freeze({
    id: "restoration_opportunity",
    label: "Restoration opportunity",
    defaultPublic: false,
    validation: { envFlag: "SCOUT_INTEL_PUBLIC_RESTORATION" },
  }),
  resale_profit_estimate: Object.freeze({
    id: "resale_profit_estimate",
    label: "Resale profit estimate",
    defaultPublic: false,
    validation: { envFlag: "SCOUT_INTEL_PUBLIC_RESELL", minVerifiedSoldSamples: 2 },
  }),
  price_trends: Object.freeze({
    id: "price_trends",
    label: "Price trends",
    defaultPublic: false,
    validation: { envFlag: "SCOUT_INTEL_PUBLIC_TRENDS", minVerifiedSoldSamples: 3 },
  }),
  purchase_recommendation: Object.freeze({
    id: "purchase_recommendation",
    label: "Purchase recommendation",
    defaultPublic: false,
    validation: { envFlag: "SCOUT_INTEL_PUBLIC_RECOMMENDATION" },
  }),
});

function readPublicFlag(envKey) {
  if (typeof process === "undefined" || !process.env) return false;
  const keys = [envKey, `REACT_APP_${envKey}`];
  for (const k of keys) {
    const raw = String(process.env[k] || "").trim().toLowerCase();
    if (raw === "1" || raw === "true" || raw === "yes") return true;
  }
  return false;
}

function envAllows(cap) {
  if (cap.defaultPublic) return true;
  const key = cap.validation?.envFlag;
  if (!key) return false;
  return readPublicFlag(key);
}

/**
 * @param {keyof typeof INTELLIGENCE_CAPABILITIES} capabilityId
 * @param {{ verifiedSoldSamples?: number, hasVerifiedMarketValue?: boolean }} evidence
 */
export function isIntelligenceCapabilityPublic(capabilityId, evidence = {}) {
  const cap = INTELLIGENCE_CAPABILITIES[capabilityId];
  if (!cap) return false;
  if (!envAllows(cap)) return false;
  const minSold = cap.validation?.minVerifiedSoldSamples;
  if (minSold != null) {
    const n = Number(evidence.verifiedSoldSamples) || 0;
    if (n < minSold) return false;
  }
  if (cap.validation?.requireVerifiedMarketValue && !evidence.hasVerifiedMarketValue) return false;
  return true;
}

/** Layers shown on Deal Cards as research validates — never fabricates missing layers. */
export function progressiveIntelligenceLayers(intelligence) {
  const soldSamples = Number(intelligence?.marketValues?.verifiedSoldRange ? 2 : 0);
  const hasVerifiedMarketValue = Boolean(intelligence?.marketValues?.verifiedSoldRange);
  const evidence = { verifiedSoldSamples: soldSamples, hasVerifiedMarketValue };

  const layers = [];
  if (isIntelligenceCapabilityPublic("basic_listing", evidence)) {
    layers.push({ id: "basic_listing", status: "ready" });
  }
  if (isIntelligenceCapabilityPublic("buyer_protection", evidence)) {
    layers.push({ id: "buyer_protection", status: "ready" });
  }

  const progressive = [
    "verified_market_value",
    "evidence_savings",
    "coupon_intelligence",
    "restoration_opportunity",
    "resale_profit_estimate",
    "price_trends",
    "purchase_recommendation",
  ];

  for (const id of progressive) {
    if (isIntelligenceCapabilityPublic(id, evidence)) {
      layers.push({ id, status: "ready", claimType: CLAIM_TYPES.VERIFIED_FACT });
    } else {
      layers.push({ id, status: "pending", claimType: CLAIM_TYPES.UNKNOWN });
    }
  }
  return layers;
}

export const BEST_MOVE_BETA_COPY = Object.freeze({
  title: "Best Move (Beta)",
  badge: "Beta",
  disclaimer:
    "Savvy Scout Market Intelligence is still learning. Recommendations only appear when listing and market evidence are strong enough — nothing is forced, and savings are never invented.",
});