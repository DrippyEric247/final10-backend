import {
  createEmptyDealIntelligence,
  attachSource,
  finalizeReport,
} from "@savvy/core/intelligence";
import {
  DATA_ORIGINS,
  CLAIM_TYPES,
  evaluateTotalCost,
  assessDealRarity,
} from "@savvy/core/intelligence";
import { runMarketEvidenceAgent } from "./agents/marketEvidenceAgent.js";
import { runProductValueAgent } from "./agents/productValueAgent.js";
import { runEvidenceValidatorAgent } from "./agents/evidenceValidatorAgent.js";
import { JOB_TIMEOUT_MS } from "./config.js";
import { writeStagedReport } from "./staging/writeReport.js";
import { PS5_FIXTURE } from "./fixtures/ps5.js";
import { WATCH_FIXTURE } from "./fixtures/watch.js";

const FIXTURES = Object.freeze({
  ps5: PS5_FIXTURE,
  watch: WATCH_FIXTURE,
});

let activeJobs = 0;

function sellerTrustIndex(listing = {}) {
  const pct = Number(listing.sellerFeedbackPercent);
  const count = Number(listing.sellerFeedbackCount);
  let score = 0.45;
  if (Number.isFinite(pct)) score += (pct - 90) / 100;
  if (Number.isFinite(count) && count > 500) score += 0.15;
  if (listing.sellerTopRated) score += 0.1;
  if (Number(listing.sellerAccountAgeDays) > 365) score += 0.05;
  if (Number(pct) < 92 || Number(count) < 20) score -= 0.25;
  return Math.max(0, Math.min(1, score));
}

function mapConfidence(hasSold, identityConf, costComplete) {
  if (identityConf === "insufficient" || !costComplete) return "insufficient";
  if (hasSold && identityConf === "high") return "high";
  if (hasSold || identityConf === "high") return "medium";
  return "low";
}

async function withJobSlot(fn) {
  if (activeJobs >= 2) {
    throw new Error("concurrency_limit: max 2 intelligence jobs");
  }
  activeJobs += 1;
  try {
    return await Promise.race([
      fn(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("job_timeout")), JOB_TIMEOUT_MS)
      ),
    ]);
  } finally {
    activeJobs -= 1;
  }
}

export function resolveFixtureInput(fixtureKey) {
  const key = String(fixtureKey || "").toLowerCase();
  return FIXTURES[key] || null;
}

export async function generateIntelligenceReport(input = {}) {
  return withJobSlot(async () => {
    let payload = input;
    if (input.fixtureKey) {
      const fx = resolveFixtureInput(input.fixtureKey);
      if (!fx) throw new Error(`unknown_fixture: ${input.fixtureKey}`);
      payload = { ...fx, ...input, listing: input.listing || fx.listing, signals: input.signals || fx.signals };
    }

    const listing = payload.listing || {};
    const signals = payload.signals || [];
    const dataOrigin =
      payload.dataOrigin === DATA_ORIGINS.LIVE_AUTHORIZED
        ? DATA_ORIGINS.LIVE_AUTHORIZED
        : payload.dataOrigin === DATA_ORIGINS.SYNTHETIC_FIXTURE || payload.fixtureKey || signals.some((s) => s.testFixture)
          ? DATA_ORIGINS.SYNTHETIC_FIXTURE
          : DATA_ORIGINS.UNKNOWN;

    let report = createEmptyDealIntelligence({
      dataOrigin,
      syntheticLabel: payload.syntheticLabel || (dataOrigin === DATA_ORIGINS.SYNTHETIC_FIXTURE ? "Synthetic fixture data" : null),
      listing: {
        sourceUrl: listing.sourceUrl,
        title: listing.title,
        price: listing.price,
        currency: listing.currency || "USD",
        condition: listing.condition,
        availability: listing.availability || "available",
        imageUrl: listing.imageUrl,
      },
    });

    const validator = runEvidenceValidatorAgent({
      signals,
      allowFixtures: dataOrigin === DATA_ORIGINS.SYNTHETIC_FIXTURE,
    });
    const market = runMarketEvidenceAgent({ listing, signals: validator.accepted });
    const product = runProductValueAgent({ listing });

    report.agents = {
      marketEvidence: market,
      productValue: product,
      validator,
    };

    report.productIdentity = {
      ...product.identity,
      claims: product.findings,
    };

    const totalCost = evaluateTotalCost(listing);
    report.totalCost = totalCost;

    if (market.sold?.hasVerifiedSold) {
      report.marketValues.verifiedSoldRange = {
        low: market.sold.low,
        high: market.sold.high,
        median: market.sold.median,
        claimType: CLAIM_TYPES.VERIFIED_FACT,
      };
      report.marketValues.limitations.push(
        market.sold.count < 2 ? "Thin sold sample in supplied evidence." : "Based on supplied comparables only."
      );
    } else {
      report.marketValues.limitations.push("Verified sold range unavailable — no authorized sold comps.");
    }

    report.sellerEvidence.trustLevel =
      sellerTrustIndex(listing) > 0.65 ? "trusted" : sellerTrustIndex(listing) > 0.4 ? "moderate" : "caution";
    if (Number(listing.sellerFeedbackPercent) < 93) {
      report.sellerEvidence.warnings.push("Seller feedback below 93%.");
    }
    if (Number(listing.sellerFeedbackCount) < 50) {
      report.sellerEvidence.warnings.push("Low feedback count.");
    }
    if (listing.authenticityGuaranteeStatus === "eligible") {
      report.sellerEvidence.positives.push("Marketplace authenticity program eligible (fixture/live claim).");
    }

    const evidenceConfidence = mapConfidence(
      market.sold?.hasVerifiedSold,
      product.identity.confidence,
      totalCost.complete
    );
    report.evidenceConfidence = evidenceConfidence;

    const rarity = assessDealRarity({
      evidenceConfidence,
      hasVerifiedSold: market.sold?.hasVerifiedSold,
      priceAdvantagePct: market.priceAdvantagePct,
      sellerTrustIndex: sellerTrustIndex(listing),
      conditionScore: /new|sealed|psa|cgc|open box/i.test(String(listing.condition || "")) ? 0.75 : 0.5,
      competitionScore: 0.4,
      identityMatch: product.identity.matchQuality === "high" ? 0.9 : product.identity.matchQuality === "medium" ? 0.55 : 0.3,
      claimedRetailInflation: product.claimedRetailInflation,
    });
    report.rarity = rarity;
    report.riskScore = rarity.riskScore;

    if (!totalCost.complete) {
      report.risks.push("Total landed cost incomplete — shipping or fees unknown.");
      report.recommendedVerification.push("Confirm shipping, tax, and buyer protection fees before purchase.");
    }
    if (!market.sold?.hasVerifiedSold) {
      report.risks.push("Resale estimate not supported without authorized sold comparables.");
    }
    if (product.identity.specificity === "generic") {
      report.risks.push("Product identity too generic for high-confidence valuation.");
    }

    if (market.priceAdvantagePct != null && market.sold?.hasVerifiedSold) {
      const spread = market.sold.median - (totalCost.disclosedTotal || listing.price);
      report.resaleOpportunity = {
        estimateNet: spread > 0 ? Math.round(spread * 100) / 100 : null,
        claimType: CLAIM_TYPES.ESTIMATE,
        costsConsidered: ["listing", totalCost.shipping != null ? "shipping" : null, totalCost.fees != null ? "fees" : null].filter(Boolean),
        disclaimer: "Illustrative spread vs supplied median sold — not a profit guarantee.",
      };
    }

    report.warrantyAndReturns = {
      summary: [listing.warrantySummary, listing.returnsSummary].filter(Boolean).join(" "),
      claimType: CLAIM_TYPES.USER_CLAIM,
      sources: listing.sourceUrl ? [{ url: listing.sourceUrl }] : [],
    };

    report.dataFreshness = {
      observedAt: listing.observedAt || null,
      ageLabel: listing.observedAt ? "fixture dated" : "unknown",
    };

    for (const s of validator.accepted) {
      if (s.sourceUrl) {
        report = attachSource(report, {
          url: s.sourceUrl,
          providerId: s.providerId,
          observedAt: s.observedAt,
          claimType: s.kind === "sold_comparable" ? CLAIM_TYPES.VERIFIED_FACT : CLAIM_TYPES.ESTIMATE,
          label: s.kind,
        });
      }
    }
    if (listing.sourceUrl) {
      report = attachSource(report, {
        url: listing.sourceUrl,
        providerId: "listing",
        claimType: CLAIM_TYPES.VERIFIED_FACT,
        label: "listing",
      });
    }

    report.scoutInsight =
      market.priceAdvantagePct > 0.05
        ? "Supported asking price sits below verified sold median — scout flags for review, not a buy command."
        : "Review seller trust and complete total cost before acting.";

    report = finalizeReport(report);

    if (input.stageReport !== false) {
      const slug = (listing.id || product.identity.model || "deal").toString();
      report.staging = await writeStagedReport(report, slug);
    }

    return report;
  });
}

export const toolHandlers = {
  async research_listing(args) {
    return generateIntelligenceReport({
      listing: args.listing,
      signals: args.signals || [],
      dataOrigin: args.dataOrigin,
      fixtureKey: args.fixtureKey,
      syntheticLabel: args.syntheticLabel,
    });
  },
  async match_product_identity(args) {
    const { runProductValueAgent: agent } = await import("./agents/productValueAgent.js");
    return agent({ listing: args.listing || { title: args.title } });
  },
  async compare_market_values(args) {
    const { runMarketEvidenceAgent: agent } = await import("./agents/marketEvidenceAgent.js");
    const { runEvidenceValidatorAgent: val } = await import("./agents/evidenceValidatorAgent.js");
    const v = val({ signals: args.signals || [], allowFixtures: args.allowFixtures !== false });
    return agent({ listing: args.listing, signals: v.accepted });
  },
  async inspect_seller_evidence(args) {
    const listing = args.listing || {};
    return {
      trustIndex: sellerTrustIndex(listing),
      warnings: [
        Number(listing.sellerFeedbackPercent) < 93 ? "Low feedback percent" : null,
        Number(listing.sellerFeedbackCount) < 50 ? "Low feedback volume" : null,
      ].filter(Boolean),
      authenticity: listing.authenticityGuaranteeStatus || "unknown",
    };
  },
  async evaluate_total_cost(args) {
    return evaluateTotalCost(args.listing || {});
  },
  async assess_deal_rarity(args) {
    return assessDealRarity(args);
  },
  async generate_intelligence_report(args) {
    return generateIntelligenceReport(args);
  },
};