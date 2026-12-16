import { RARITY_COLORS, DATA_ORIGINS } from "./constants.js";

export function formatIntelligenceMarkdown(report) {
  const r = report;
  const rarity = RARITY_COLORS[r.rarity?.tier] || RARITY_COLORS.common;
  const lines = [];
  lines.push(`# Savvy Scout Intelligence Report`);
  lines.push("");
  if (r.dataOrigin === DATA_ORIGINS.SYNTHETIC_FIXTURE) {
    lines.push(`> **Synthetic fixture** — not a live marketplace discovery. ${r.syntheticLabel || ""}`.trim());
    lines.push("");
  } else if (r.dataOrigin === DATA_ORIGINS.LIVE_AUTHORIZED) {
    lines.push(`> **Live authorized research** — verify freshness before acting.`);
    lines.push("");
  }
  lines.push(`**Product:** ${r.listing?.title || "Unknown"}`);
  lines.push(`**Rarity:** ${rarity.label} (score ${r.rarity?.score ?? 0})`);
  lines.push(`**Evidence confidence:** ${r.evidenceConfidence}`);
  lines.push(`**Risk score:** ${r.riskScore} (separate from rarity)`);
  lines.push("");
  lines.push(`## Identity`);
  lines.push(`- Match quality: ${r.productIdentity?.matchQuality}`);
  if (r.productIdentity?.brand) lines.push(`- Brand: ${r.productIdentity.brand}`);
  if (r.productIdentity?.model) lines.push(`- Model: ${r.productIdentity.model}`);
  lines.push("");
  lines.push(`## Pricing & total cost`);
  lines.push(`- Listing price: ${fmtMoney(r.totalCost?.itemPrice, r.listing?.currency)}`);
  lines.push(`- Shipping: ${fmtMoney(r.totalCost?.shipping, r.listing?.currency) ?? "unknown"}`);
  lines.push(`- Fees: ${fmtMoney(r.totalCost?.fees, r.listing?.currency) ?? "unknown"}`);
  lines.push(`- Disclosed total: ${fmtMoney(r.totalCost?.disclosedTotal, r.listing?.currency) ?? "incomplete"}`);
  lines.push("");
  lines.push(`## Market values`);
  if (r.marketValues?.verifiedSoldRange) {
    lines.push(
      `- Verified sold range: ${fmtMoney(r.marketValues.verifiedSoldRange.low, r.listing?.currency)} – ${fmtMoney(r.marketValues.verifiedSoldRange.high, r.listing?.currency)}`
    );
  } else {
    lines.push(`- Verified sold range: **not available** (no authorized source)`);
  }
  if (r.marketValues?.askingRange) {
    lines.push(
      `- Asking/observed range: ${fmtMoney(r.marketValues.askingRange.low, r.listing?.currency)} – ${fmtMoney(r.marketValues.askingRange.high, r.listing?.currency)}`
    );
  }
  if (r.marketValues?.limitations?.length) {
    lines.push(`- Limitations: ${r.marketValues.limitations.join("; ")}`);
  }
  lines.push("");
  lines.push(`## Seller`);
  lines.push(`- Trust level: ${r.sellerEvidence?.trustLevel}`);
  (r.sellerEvidence?.warnings || []).forEach((w) => lines.push(`- Warning: ${w}`));
  lines.push("");
  if (r.risks?.length) {
    lines.push(`## Risks`);
    r.risks.forEach((x) => lines.push(`- ${x}`));
    lines.push("");
  }
  if (r.contradictions?.length) {
    lines.push(`## Contradictions`);
    r.contradictions.forEach((x) => lines.push(`- ${x}`));
    lines.push("");
  }
  lines.push(`## Rarity rationale`);
  (r.rarity?.explanation || []).forEach((x) => lines.push(`- ${x}`));
  lines.push("");
  lines.push(`## Recommended verification`);
  (r.recommendedVerification || []).forEach((x) => lines.push(`- ${x}`));
  lines.push("");
  lines.push(`## Sources`);
  if (!(r.sources || []).length) lines.push(`- None recorded`);
  else r.sources.forEach((s) => lines.push(`- [${s.label || s.providerId}](${s.url}) (${s.claimType})`));
  return lines.join("\n");
}

function fmtMoney(n, currency = "USD") {
  if (n == null || !Number.isFinite(Number(n))) return null;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(n));
  } catch {
    return `$${Number(n).toFixed(2)}`;
  }
}

export function finalizeReport(report) {
  const md = formatIntelligenceMarkdown(report);
  return {
    ...report,
    reportMarkdown: md,
  };
}