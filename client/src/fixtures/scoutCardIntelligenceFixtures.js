/** Clearly labeled synthetic intelligence for Scout Cards prototype only. */

export const PS5_CARD_INTELLIGENCE = {
  dataOrigin: "synthetic_fixture",
  syntheticLabel: "Synthetic PS5 example — not a live listing.",
  listing: {
    title: "Sony PlayStation 5 Disc Edition Console CFI-1215A — Open Box",
    price: 389,
    currency: "USD",
    imageUrl:
      "https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=800",
    sourceUrl: "https://example.test/listings/ps5-disc-cfi-1215a",
    condition: "Open Box",
    timeRemainingSec: 86400,
  },
  totalCost: {
    itemPrice: 389,
    shipping: 18,
    fees: 0,
    disclosedTotal: 407,
    complete: true,
    claimType: "verified_fact",
  },
  marketValues: {
    verifiedSoldRange: { low: 435, high: 449, median: 442 },
    limitations: ["Based on synthetic sold comps for demo only."],
  },
  productIdentity: {
    matchQuality: "high",
    brand: "Sony",
    model: "PlayStation 5",
    confidence: "high",
  },
  sellerEvidence: {
    trustLevel: "trusted",
    warnings: [],
    positives: ["High feedback seller (fixture)."],
  },
  resaleOpportunity: {
    estimateNet: 35,
    disclaimer: "Illustrative — not a profit guarantee.",
  },
  evidenceConfidence: "medium",
  rarity: {
    tier: "rare",
    score: 38,
    explanation: ["Verified sold comps (fixture).", "Below median asking."],
  },
  riskScore: 32,
  scoutInsight:
    "Supported asking sits below fixture sold median — review total cost and seller before buying.",
  sources: [{ url: "https://example.test/sold/ps5-1", label: "sold_comp" }],
};

export const WATCH_CARD_INTELLIGENCE = {
  dataOrigin: "synthetic_fixture",
  syntheticLabel: "Synthetic Rolex example — incomplete total cost.",
  listing: {
    title: "Rolex Submariner Date 126610LN 2020 Black Dial",
    price: 11000,
    currency: "USD",
    imageUrl:
      "https://images.unsplash.com/photo-1523170335258-f5ed11844cb0?w=800",
    sourceUrl: "https://example.test/listings/submariner-126610ln",
    condition: "Used",
  },
  totalCost: {
    itemPrice: 11000,
    shipping: null,
    fees: null,
    disclosedTotal: 11000,
    complete: false,
  },
  marketValues: {
    verifiedSoldRange: { low: 13200, high: 13500, median: 13350 },
    limitations: ["Synthetic comps."],
  },
  productIdentity: {
    matchQuality: "high",
    brand: "Rolex",
    model: "Submariner Date 126610LN",
    confidence: "high",
  },
  sellerEvidence: {
    trustLevel: "moderate",
    warnings: ["Shipping/fees not disclosed on fixture."],
    positives: ["Authenticity program eligible (fixture)."],
  },
  evidenceConfidence: "medium",
  rarity: {
    tier: "epic",
    score: 52,
    explanation: ["Strong identity match.", "Below sold median but incomplete cost."],
  },
  riskScore: 48,
  scoutInsight: "Confirm landed cost before bidding — shipping unknown on this fixture.",
  risks: ["Total landed cost incomplete."],
};

export const SCOUT_CARD_FIXTURES = [PS5_CARD_INTELLIGENCE, WATCH_CARD_INTELLIGENCE];