import { CLAIM_TYPES } from "./constants.js";

/**
 * Evidence Validator — findings must pass before accepted into intelligence.
 */
export function validateFinding(finding) {
  const errors = [];
  if (!finding || typeof finding !== "object") return { ok: false, errors: ["empty"] };

  if (finding.kind === "sold_comparable") {
    if (finding.authorizedSale !== true && finding.evidenceType !== "sold_price") {
      errors.push("sold_not_authorized");
    }
    if (!finding.testFixture && finding.providerId === "fixture") errors.push("provider");
  }

  if (finding.price != null) {
    const p = Number(finding.price);
    if (!Number.isFinite(p) || p <= 0) errors.push("price");
  }

  const url = String(finding.sourceUrl || finding.url || "");
  if (url && !/^https:\/\//i.test(url)) errors.push("source_url");

  return { ok: errors.length === 0, errors };
}

export function partitionFindings(findings = [], { allowFixtures = true } = {}) {
  const accepted = [];
  const rejected = [];
  for (const f of findings) {
    if (f.testFixture && !allowFixtures) {
      rejected.push({ finding: f, reason: "fixture_not_permitted" });
      continue;
    }
    const v = validateFinding(f);
    if (v.ok) accepted.push(f);
    else rejected.push({ finding: f, reason: v.errors.join(",") });
  }
  return { accepted, rejected };
}

export function summarizeSoldComparables(findings = []) {
  const sold = findings.filter(
    (f) =>
      f.kind === "sold_comparable" ||
      f.evidenceType === "sold_price" ||
      f.claimType === CLAIM_TYPES.VERIFIED_FACT
  );
  const prices = sold.map((f) => Number(f.price)).filter((p) => Number.isFinite(p) && p > 0);
  if (prices.length < 1) {
    return { hasVerifiedSold: false, count: 0, low: null, high: null, median: null };
  }
  prices.sort((a, b) => a - b);
  const mid = Math.floor(prices.length / 2);
  const median = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
  return {
    hasVerifiedSold: true,
    count: prices.length,
    low: prices[0],
    high: prices[prices.length - 1],
    median,
  };
}