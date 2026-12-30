export const EVIDENCE_CLASSES = Object.freeze({
  VERIFIED_LISTING: "verified_marketplace_listing",
  PERMITTED_RESEARCH: "permitted_market_research",
  GENERAL_GUIDANCE: "general_marketplace_guidance",
  CUSTOMER_SUBMITTED: "customer_submitted_offer",
});

export const BEST_MOVE_COVERAGE_LABEL =
  "Best Move is the best verified option within Final10's current marketplace coverage.";

export const INTEGRATED_MARKETPLACES = Object.freeze([
  {
    id: "ebay",
    name: "eBay",
    evidenceClass: EVIDENCE_CLASSES.VERIFIED_LISTING,
    integrated: true,
    partnershipClaim: false,
    liveData: true,
  },
]);

function searchUrl(template, query) {
  return template.replace("{q}", encodeURIComponent(String(query || "").trim() || "search"));
}

export const ALTERNATIVE_MARKETPLACES = Object.freeze([
  {
    id: "stockx",
    name: "StockX",
    categories: ["sneakers", "streetwear"],
    conditions: ["new", "used"],
    why: "Useful for checking current sneaker asks and sales history yourself. Final10 does not currently show live StockX listings to customers.",
    searchUrl: "https://stockx.com/search?s={q}",
  },
  {
    id: "goat",
    name: "GOAT",
    categories: ["sneakers"],
    conditions: ["new", "used"],
    why: "Another sneaker marketplace worth checking for size-specific availability.",
    searchUrl: "https://www.goat.com/search?query={q}",
  },
  {
    id: "flightclub",
    name: "Flight Club",
    categories: ["sneakers"],
    conditions: ["new", "used"],
    why: "Specialty sneaker retailer that can be useful for authenticated pairs.",
    searchUrl: "https://www.flightclub.com/catalogsearch/result?q={q}",
  },
  {
    id: "bestbuy",
    name: "Best Buy",
    categories: ["electronics", "consoles", "phones"],
    conditions: ["new"],
    why: "Retail pricing and new-condition availability for electronics.",
    searchUrl: "https://www.bestbuy.com/site/searchpage.jsp?st={q}",
  },
  {
    id: "amazon",
    name: "Amazon",
    categories: ["electronics", "consoles", "phones", "general"],
    conditions: ["new", "used"],
    why: "Broad retail coverage for new and renewed electronics.",
    searchUrl: "https://www.amazon.com/s?k={q}",
  },
  {
    id: "walmart",
    name: "Walmart",
    categories: ["electronics", "consoles", "general"],
    conditions: ["new"],
    why: "Retail alternative for new electronics and household goods.",
    searchUrl: "https://www.walmart.com/search?q={q}",
  },
  {
    id: "backmarket",
    name: "Back Market",
    categories: ["electronics", "phones"],
    conditions: ["used", "refurbished"],
    why: "Refurbished electronics marketplace worth checking when condition preference is used or refurbished.",
    searchUrl: "https://www.backmarket.com/en-us/search?q={q}",
  },
  {
    id: "swappa",
    name: "Swappa",
    categories: ["phones", "electronics"],
    conditions: ["used"],
    why: "Used phones and electronics marketplace with seller listings you can review directly.",
    searchUrl: "https://swappa.com/search?q={q}",
  },
  {
    id: "chrono24",
    name: "Chrono24",
    categories: ["watches"],
    conditions: ["new", "used"],
    why: "Watch marketplace with dealer and private listings. Final10 does not ingest Chrono24 inventory.",
    searchUrl: "https://www.chrono24.com/search/index.htm?query={q}",
  },
  {
    id: "bobswatches",
    name: "Bob's Watches",
    categories: ["watches"],
    conditions: ["used"],
    why: "Pre-owned luxury watch dealer worth checking for authenticated inventory.",
    searchUrl: "https://www.bobswatches.com/shop/?s={q}",
  },
  {
    id: "tcgplayer",
    name: "TCGplayer",
    categories: ["cards", "collectibles"],
    conditions: ["new", "used"],
    why: "Trading-card marketplace for singles and sealed product.",
    searchUrl: "https://www.tcgplayer.com/search/all/product?q={q}",
  },
  {
    id: "comc",
    name: "COMC",
    categories: ["cards", "collectibles"],
    conditions: ["used"],
    why: "Consignment marketplace often used for sports and trading cards.",
    searchUrl: "https://www.comc.com/Cards,=",
  },
  {
    id: "mercari",
    name: "Mercari",
    categories: ["general", "electronics", "sneakers", "collectibles"],
    conditions: ["new", "used"],
    why: "General resale marketplace. Final10 does not currently verify Mercari listings.",
    searchUrl: "https://www.mercari.com/search/?keyword={q}",
  },
  {
    id: "facebook",
    name: "Facebook Marketplace",
    categories: ["general", "electronics", "local"],
    conditions: ["used"],
    why: "Local used-market option. Final10 does not ingest Facebook Marketplace listings.",
    searchUrl: "https://www.facebook.com/marketplace/search/?query={q}",
  },
]);

export function buildMarketplaceSearchUrl(marketplace, query) {
  if (marketplace.id === "comc") {
    return `https://www.comc.com/Cards,${encodeURIComponent(String(query || "").trim())}`;
  }
  return searchUrl(marketplace.searchUrl, query);
}
