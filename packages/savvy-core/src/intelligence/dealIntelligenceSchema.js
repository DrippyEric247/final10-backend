import { INTELLIGENCE_SCHEMA_VERSION, DATA_ORIGINS, CLAIM_TYPES } from "./constants.js";

function isObject(v) {
  return v && typeof v === "object" && !Array.isArray(v);
}

export function createEmptyDealIntelligence(overrides = {}) {
  const now = new Date().toISOString();
  return {
    schemaVersion: INTELLIGENCE_SCHEMA_VERSION,
    generatedAt: now,
    dataOrigin: DATA_ORIGINS.UNKNOWN,
    syntheticLabel: null,
    listing: {
      sourceUrl: null,
      title: null,
      price: null,
      currency: "USD",
      condition: null,
      availability: null,
      imageUrl: null,
    },
    productIdentity: {
      matchQuality: "unknown",
      brand: null,
      model: null,
      specifications: [],
      confidence: "insufficient",
      claims: [],
    },
    totalCost: {
      itemPrice: null,
      shipping: null,
      fees: null,
      disclosedTotal: null,
      complete: false,
      claimType: CLAIM_TYPES.UNKNOWN,
    },
    marketValues: {
      askingRange: null,
      verifiedSoldRange: null,
      observationDates: [],
      limitations: [],
    },
    sellerEvidence: {
      trustLevel: "unknown",
      warnings: [],
      positives: [],
      sources: [],
    },
    resaleOpportunity: {
      estimateNet: null,
      claimType: CLAIM_TYPES.UNKNOWN,
      costsConsidered: [],
      disclaimer: "Not a guarantee of profit.",
    },
    warrantyAndReturns: {
      summary: null,
      claimType: CLAIM_TYPES.UNKNOWN,
      sources: [],
    },
    risks: [],
    contradictions: [],
    evidenceConfidence: "insufficient",
    dataFreshness: { observedAt: null, ageLabel: "unknown" },
    rarity: {
      tier: "common",
      score: 0,
      explanation: [],
      cappedByEvidence: false,
    },
    riskScore: 50,
    sources: [],
    recommendedVerification: [],
    agents: {
      marketEvidence: { status: "pending", findings: [] },
      productValue: { status: "pending", findings: [] },
      validator: { status: "pending", accepted: [], rejected: [] },
    },
    reportMarkdown: "",
    ...overrides,
  };
}

export function validateListingInput(input) {
  const errors = [];
  if (!isObject(input)) {
    return { ok: false, errors: ["listing_required"] };
  }
  const title = String(input.title || "").trim();
  if (title.length < 3) errors.push("title");
  const price = Number(input.price);
  if (input.price != null && (!Number.isFinite(price) || price < 0)) errors.push("price");
  if (input.sourceUrl && !/^https:\/\//i.test(String(input.sourceUrl))) errors.push("source_url_https");
  return { ok: errors.length === 0, errors };
}

export function validateResearchListingToolArgs(args) {
  const errors = [];
  if (!isObject(args)) return { ok: false, errors: ["args"] };
  if (!args.listing && !args.listingUrl) errors.push("listing_or_url");
  if (args.dataOrigin && !Object.values(DATA_ORIGINS).includes(args.dataOrigin)) {
    errors.push("data_origin");
  }
  if (args.listing) {
    const v = validateListingInput(args.listing);
    if (!v.ok) errors.push(...v.errors.map((e) => `listing.${e}`));
  }
  return { ok: errors.length === 0, errors };
}

export function attachSource(report, { url, providerId, observedAt, claimType, label }) {
  if (!url || !/^https:\/\//i.test(String(url))) return report;
  const entry = {
    url: String(url),
    providerId: providerId ? String(providerId) : "local_research",
    observedAt: observedAt || report.generatedAt,
    claimType: claimType || CLAIM_TYPES.UNKNOWN,
    label: label || null,
  };
  return {
    ...report,
    sources: [...(report.sources || []), entry],
  };
}