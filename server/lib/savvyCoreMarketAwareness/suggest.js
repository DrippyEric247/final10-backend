import { nativeIdentifyProduct, nativeSearchIntent } from "../savvyCoreAi/nativeIntelligence.js";
import {
  ALTERNATIVE_MARKETPLACES,
  BEST_MOVE_COVERAGE_LABEL,
  EVIDENCE_CLASSES,
  INTEGRATED_MARKETPLACES,
  buildMarketplaceSearchUrl,
} from "./catalog.js";

const CATEGORY_ALIASES = {
  sneaker: "sneakers",
  sneakers: "sneakers",
  shoe: "sneakers",
  shoes: "sneakers",
  console: "consoles",
  consoles: "consoles",
  electronics: "electronics",
  phone: "phones",
  phones: "phones",
  watch: "watches",
  watches: "watches",
  card: "cards",
  cards: "cards",
  collectibles: "collectibles",
  pokemon: "cards",
};

function inferCategory({ query = "", category = "", identity = null } = {}) {
  const raw = `${category} ${identity?.category || ""} ${identity?.productType || ""} ${query}`.toLowerCase();
  if (/\bjordan|sneaker|yeezy|dunk|size\s*\d/.test(raw)) return "sneakers";
  if (/\bplaystation|ps5|xbox|nintendo|switch|console/.test(raw)) return "consoles";
  if (/\biphone|pixel|galaxy|phone/.test(raw)) return "phones";
  if (/\brolex|omega|watch|submariner/.test(raw)) return "watches";
  if (/\bpokemon|pokémon|tcg|charizard|card/.test(raw)) return "cards";
  if (identity?.category && CATEGORY_ALIASES[identity.category]) return CATEGORY_ALIASES[identity.category];
  if (CATEGORY_ALIASES[String(category || "").toLowerCase()]) return CATEGORY_ALIASES[String(category).toLowerCase()];
  return "general";
}

function conditionPreference(intent, explicit) {
  const value = String(explicit || intent?.condition || "").toLowerCase();
  if (value.includes("new")) return "new";
  if (value.includes("refurb")) return "refurbished";
  if (value.includes("used") || value.includes("pre")) return "used";
  return null;
}

function budgetValue(intent, explicit) {
  const n = Number(explicit ?? intent?.maxPrice);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function sanitizeVerifiedListings(listings = []) {
  return (Array.isArray(listings) ? listings : [])
    .map((item) => {
      const source = String(item.source || item.platform || item.listingProvenance || "").toLowerCase();
      const ebay = source.includes("ebay") || String(item.itemId || item.id || "").startsWith("v1|");
      if (!ebay) return null;
      const price = Number(item.currentBidPrice ?? item.buyNowPrice ?? item.price);
      return {
        evidenceClass: EVIDENCE_CLASSES.VERIFIED_LISTING,
        marketplace: "eBay",
        itemId: item.itemId || item.id || null,
        title: item.title || null,
        price: Number.isFinite(price) ? price : null,
        condition: item.condition || null,
        url: item.itemWebUrl || item.url || null,
        liveData: true,
      };
    })
    .filter(Boolean);
}

export function suggestAlternativeMarketplaces({
  query = "",
  category = "",
  condition = null,
  budget = null,
  intent = null,
} = {}) {
  const resolvedIntent = intent || nativeSearchIntent(query);
  const identity = nativeIdentifyProduct({ query });
  const resolvedCategory = inferCategory({ query, category, identity });
  const preferredCondition = conditionPreference(resolvedIntent, condition);
  const maxBudget = budgetValue(resolvedIntent, budget);

  const suggestions = ALTERNATIVE_MARKETPLACES
    .filter((marketplace) => marketplace.categories.includes(resolvedCategory) || (resolvedCategory === "general" && marketplace.categories.includes("general")))
    .filter((marketplace) => !preferredCondition || marketplace.conditions.includes(preferredCondition))
    .slice(0, 5)
    .map((marketplace) => ({
      id: marketplace.id,
      name: marketplace.name,
      evidenceClass: EVIDENCE_CLASSES.GENERAL_GUIDANCE,
      liveData: false,
      partnershipClaim: false,
      prices: null,
      availability: null,
      why: marketplace.why,
      outboundUrl: buildMarketplaceSearchUrl(marketplace, query),
      category: resolvedCategory,
      conditionPreference: preferredCondition,
      budget: maxBudget,
    }));

  return {
    query,
    category: resolvedCategory,
    intent: resolvedIntent,
    identity,
    coverageLabel: BEST_MOVE_COVERAGE_LABEL,
    integratedMarketplaces: INTEGRATED_MARKETPLACES,
    suggestions,
    webSearchUsed: false,
    fabricatedListings: false,
  };
}

export function compareCustomerOffer({
  offer = {},
  verifiedListings = [],
} = {}) {
  const price = Number(offer.price);
  const marketplace = String(offer.marketplace || "").trim();
  const title = String(offer.title || "").trim();
  if (!marketplace || !title || !Number.isFinite(price) || price <= 0) {
    return {
      ok: false,
      evidenceClass: EVIDENCE_CLASSES.CUSTOMER_SUBMITTED,
      reason: "Customer-submitted offers need a marketplace name, title, and price.",
    };
  }

  const verified = sanitizeVerifiedListings(verifiedListings).filter((row) => row.price != null);
  const cheaperVerified = verified.filter((row) => row.price < price);
  const bestVerified = verified.slice().sort((a, b) => a.price - b.price)[0] || null;

  return {
    ok: true,
    evidenceClass: EVIDENCE_CLASSES.CUSTOMER_SUBMITTED,
    liveData: false,
    partnershipClaim: false,
    verifiedByFinal10: false,
    offer: {
      marketplace,
      title,
      price,
      condition: offer.condition || null,
      url: offer.url || null,
      notes: offer.notes || null,
    },
    comparison: {
      verifiedCoverage: "eBay",
      verifiedCount: verified.length,
      bestVerifiedPrice: bestVerified?.price ?? null,
      customerOfferBeatsVerified: Boolean(bestVerified && price < bestVerified.price),
      cheaperVerifiedCount: cheaperVerified.length,
      note: "This comparison uses the price you entered. Final10 has not verified the external offer.",
    },
  };
}
