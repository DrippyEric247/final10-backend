/**
 * Demonstration-only PlayStation 5 comparison data.
 * Labels must stay visible — nothing here is live inventory or verified sale history.
 */

export const BUYER_PATHS = Object.freeze({
  savings: {
    id: "savings",
    title: "Maximize savings",
    subtitle: "For a strict budget: dependable purchase, lower total cost, fewer expensive mistakes.",
  },
  benefits: {
    id: "benefits",
    title: "Maximize benefits & long-term value",
    subtitle: "When you can invest more: quality, support, durability, and total cost of ownership.",
  },
});

/** @typedef {'demo_asking'} DemoPriceKind */

export const PS5_DEMO_OPTIONS = [
  {
    id: "ps5-demo-budget-disc",
    title: "PlayStation 5 Disc Edition (refurbished, demo listing)",
    demoAskingPrice: 419.99,
    currency: "USD",
    condition: "Certified refurbished (illustrative)",
    format: "Buy It Now",
    shippingFeesDemo: 18,
    sellerUsername: "demo-reliable-outlet",
    sellerTrustDemo: {
      label: "Savvy Trust · demo evidence",
      feedbackScore: 9842,
      positivePercent: 99.2,
      topRated: true,
      note: "Illustrative seller signals for the demo — not a live eBay score.",
    },
    benefitsDemo: {
      warrantyMonths: 3,
      includesExtraController: false,
      durabilityScore: 72,
      supportScore: 70,
    },
    priceKind: "demo_asking",
    sourceLabel: "Demo marketplace snapshot",
    ebayStyleUrl: null,
  },
  {
    id: "ps5-demo-mid-sealed",
    title: "PlayStation 5 Slim Digital Edition — sealed (demo listing)",
    demoAskingPrice: 449.99,
    currency: "USD",
    condition: "New (illustrative)",
    format: "Buy It Now",
    shippingFeesDemo: 0,
    sellerUsername: "demo-value-electronics",
    sellerTrustDemo: {
      label: "Savvy Trust · demo evidence",
      feedbackScore: 24100,
      positivePercent: 98.7,
      topRated: false,
      note: "Illustrative seller signals for the demo — not a live eBay score.",
    },
    benefitsDemo: {
      warrantyMonths: 12,
      includesExtraController: false,
      durabilityScore: 85,
      supportScore: 82,
    },
    priceKind: "demo_asking",
    sourceLabel: "Demo marketplace snapshot",
    ebayStyleUrl: null,
  },
  {
    id: "ps5-demo-bundle-warranty",
    title: "PlayStation 5 Disc + extra controller & 2-year protection (demo listing)",
    demoAskingPrice: 589.99,
    currency: "USD",
    condition: "New bundle (illustrative)",
    format: "Buy It Now",
    shippingFeesDemo: 0,
    sellerUsername: "demo-premium-games",
    sellerTrustDemo: {
      label: "Savvy Trust · demo evidence",
      feedbackScore: 5120,
      positivePercent: 99.8,
      topRated: true,
      note: "Illustrative seller signals for the demo — not a live eBay score.",
    },
    benefitsDemo: {
      warrantyMonths: 24,
      includesExtraController: true,
      durabilityScore: 90,
      supportScore: 92,
    },
    priceKind: "demo_asking",
    sourceLabel: "Demo marketplace snapshot",
    ebayStyleUrl: null,
  },
  {
    id: "ps5-demo-auction-snipe",
    title: "PlayStation 5 Disc Edition — demo auction ending soon",
    demoAskingPrice: 385,
    currency: "USD",
    condition: "Used — good (illustrative)",
    format: "Auction · current bid (demo)",
    shippingFeesDemo: 22,
    sellerUsername: "demo-auction-house",
    sellerTrustDemo: {
      label: "Savvy Trust · demo evidence",
      feedbackScore: 3100,
      positivePercent: 97.4,
      topRated: false,
      note: "Auction bids are not completed sales. Demo only.",
    },
    benefitsDemo: {
      warrantyMonths: 0,
      includesExtraController: false,
      durabilityScore: 68,
      supportScore: 55,
    },
    priceKind: "demo_asking",
    sourceLabel: "Demo auction snapshot",
    ebayStyleUrl: null,
  },
];

export const VALUE_PREF_DEFAULTS = Object.freeze({
  savings: {
    strictBudget: true,
    prioritizeShipping: true,
    avoidRiskySellers: true,
    minimizeFees: true,
  },
  benefits: {
    prioritizeWarranty: true,
    prioritizeDurability: true,
    includeAccessories: false,
    lowLifetimeCost: true,
  },
});

function totalPurchaseDemo(option) {
  return option.demoAskingPrice + (option.shippingFeesDemo || 0);
}

function savingsScore(option, prefs) {
  const total = totalPurchaseDemo(option);
  let score = 1000 - total;
  const trust = option.sellerTrustDemo;
  if (prefs.avoidRiskySellers && trust.positivePercent < 98) score -= 40;
  if (prefs.avoidRiskySellers && !trust.topRated) score -= 10;
  if (prefs.prioritizeShipping && option.shippingFeesDemo === 0) score += 15;
  if (prefs.minimizeFees && option.shippingFeesDemo > 15) score -= 12;
  if (option.format.includes("Auction")) score -= 8;
  return score;
}

function benefitsScore(option, prefs) {
  const b = option.benefitsDemo;
  let score = b.durabilityScore * 1.2 + b.supportScore;
  if (prefs.prioritizeWarranty) score += b.warrantyMonths * 2.5;
  if (prefs.includeAccessories && b.includesExtraController) score += 35;
  if (prefs.lowLifetimeCost) score += Math.max(0, 95 - totalPurchaseDemo(option) / 10);
  if (prefs.prioritizeDurability) score += b.durabilityScore * 0.4;
  return score;
}

export function lowestAskingDemo(options = PS5_DEMO_OPTIONS) {
  return [...options].sort((a, b) => a.demoAskingPrice - b.demoAskingPrice)[0];
}

export function rankPs5DemoOptions(pathId, prefs, options = PS5_DEMO_OPTIONS) {
  const path = pathId === "benefits" ? "benefits" : "savings";
  const scoreFn = path === "savings" ? savingsScore : benefitsScore;
  const mergedPrefs = { ...VALUE_PREF_DEFAULTS[path], ...(prefs || {}) };
  const ranked = options
    .map((option) => ({
      option,
      score: scoreFn(option, mergedPrefs),
      totalDemo: totalPurchaseDemo(option),
    }))
    .sort((a, b) => b.score - a.score);
  return {
    path,
    prefs: mergedPrefs,
    ranked,
    recommended: ranked[0]?.option || null,
    lowestAsking: lowestAskingDemo(options),
  };
}

export function buildRecommendationCopy(result) {
  const { recommended, lowestAsking, path, ranked } = result;
  if (!recommended) {
    return {
      headline: "No demo recommendation",
      why: "Add demo options to compare.",
      tradeoffs: [],
      evidenceNotes: [],
    };
  }
  const isSameAsCheapest = recommended.id === lowestAsking.id;
  const runnerUp = ranked[1]?.option;
  const lines = [];
  lines.push("All prices are demonstration asking prices — not verified completed sales.");
  if (path === "savings") {
    lines.push(
      `Savvy highlights ${recommended.title} because it balances total demo cost ($${totalPurchaseDemo(recommended).toFixed(2)}) with illustrative seller reliability.`
    );
    if (!isSameAsCheapest && runnerUp) {
      lines.push(
        `Lowest demo asking price is ${lowestAsking.title} at $${lowestAsking.demoAskingPrice.toFixed(2)}; Savvy did not pick it automatically because your savings preferences weight trust and fees.`
      );
    }
  } else {
    lines.push(
      `Savvy highlights ${recommended.title} because warranty, support, and durability scores outweigh the lowest demo price for your benefits preferences.`
    );
    if (!isSameAsCheapest) {
      lines.push(
        `The lowest demo asking price (${lowestAsking.demoAskingPrice.toFixed(2)} USD) is not the automatic winner — a higher-priced bundle can be smarter when benefits are proven in the demo data.`
      );
    } else {
      lines.push("Even on the benefits path, the demo data can still align with a lower-priced option when benefits evidence is weak.");
    }
  }
  const tradeoffs = [];
  if (runnerUp) {
    tradeoffs.push(
      `Compared with ${runnerUp.title}: you give up about $${Math.abs(totalPurchaseDemo(recommended) - totalPurchaseDemo(runnerUp)).toFixed(2)} in demo total cost for different warranty and accessory tradeoffs.`
    );
  }
  tradeoffs.push("Price-history trends and forecasts are not shown — the demo does not have verified historical series for these items.");
  return {
    headline: path === "savings" ? "Best demo value for your budget" : "Best demo long-term value for your priorities",
    why: lines.join(" "),
    tradeoffs,
    evidenceNotes: [
      recommended.sellerTrustDemo.note,
      "Savvy Points examples elsewhere in this demo are illustrative — not a promise of live rewards.",
    ],
  };
}