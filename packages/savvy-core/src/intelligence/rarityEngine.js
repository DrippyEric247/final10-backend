import {
  RARITY_TIERS,
  DEFAULT_RARITY_THRESHOLDS,
  CONFIDENCE_LEVELS,
} from "./constants.js";

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function confidenceIndex(level) {
  const idx = CONFIDENCE_LEVELS.indexOf(level);
  return idx < 0 ? 0 : idx / (CONFIDENCE_LEVELS.length - 1);
}

function tierFromScore(score, thresholds = DEFAULT_RARITY_THRESHOLDS) {
  const bands = thresholds.scoreBands;
  if (score >= bands.mythic[0]) return "mythic";
  if (score >= bands.legendary[0]) return "legendary";
  if (score >= bands.epic[0]) return "epic";
  if (score >= bands.rare[0]) return "rare";
  return "common";
}

/**
 * Score deal rarity from evidence-backed factors only.
 * Risk and evidence confidence are separate from tier (riskScore on report).
 */
export function assessDealRarity({
  evidenceConfidence = "insufficient",
  hasVerifiedSold = false,
  priceAdvantagePct = null,
  sellerTrustIndex = 0.5,
  conditionScore = 0.5,
  competitionScore = 0.5,
  identityMatch = 0.5,
  claimedRetailInflation = false,
  thresholds = DEFAULT_RARITY_THRESHOLDS,
} = {}) {
  const confIdx = confidenceIndex(evidenceConfidence);
  let raw = 0;
  const explanation = [];

  raw += identityMatch * 18;
  if (identityMatch >= 0.85) explanation.push("Exact product identity match.");
  else if (identityMatch < 0.5) explanation.push("Product identity uncertain — rarity capped.");

  if (hasVerifiedSold) {
    raw += 22;
    explanation.push("Verified comparable sold prices on file.");
  } else {
    explanation.push("No authorized sold-price evidence — top tiers restricted.");
  }

  if (priceAdvantagePct != null && Number.isFinite(priceAdvantagePct)) {
    const adv = clamp(priceAdvantagePct, -0.5, 0.5);
    raw += adv > 0 ? adv * 40 : adv * 10;
    if (adv > 0.08) explanation.push(`Asking price ~${Math.round(adv * 100)}% below verified market range.`);
    if (adv < 0) explanation.push("Asking price above supported market range.");
  }

  raw += sellerTrustIndex * 15;
  raw += conditionScore * 10;
  raw += (1 - competitionScore) * 10;

  if (claimedRetailInflation) {
    raw -= 25;
    explanation.push("Seller retail/MSRP claims not used as sold evidence.");
  }

  let cappedByEvidence = false;
  let tier = tierFromScore(raw, thresholds);

  const minConf = thresholds.minConfidenceForTier;
  if (tier !== "common" && confIdx < (minConf[tier] ?? 1)) {
    cappedByEvidence = true;
    const allowed = RARITY_TIERS.filter((t) => confIdx >= (minConf[t] ?? 0)).pop() || "common";
    tier = allowed;
    explanation.push(`Evidence confidence too low for ${tier} — downgraded.`);
  }

  if (thresholds.mythicRequiresVerifiedSold && !hasVerifiedSold) {
    const cap = thresholds.maxMythicWithoutSold || "epic";
    if (RARITY_TIERS.indexOf(tier) > RARITY_TIERS.indexOf(cap)) {
      tier = cap;
      cappedByEvidence = true;
      explanation.push(`Without verified sold comps, max tier is ${cap}.`);
    }
  }

  if (claimedRetailInflation && tier === "mythic") {
    tier = "epic";
    cappedByEvidence = true;
    explanation.push("Mythic not assigned from inflated retail claims alone.");
  }

  return {
    tier,
    score: Math.round(clamp(raw, 0, 100)),
    explanation,
    cappedByEvidence,
    riskScore: Math.round(clamp(100 - sellerTrustIndex * 40 - identityMatch * 30 - confIdx * 30, 0, 100)),
  };
}

export { DEFAULT_RARITY_THRESHOLDS };