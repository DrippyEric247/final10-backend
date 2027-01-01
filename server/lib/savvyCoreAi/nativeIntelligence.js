const ACCESSORY_RE = /\b(case|cover|charger|cable|skin|strap|band only|replacement|ear\s?pads?|screen protector|dock only|controller only|box only|empty box)\b/i;
const BUNDLE_RE = /\b(bundle|lot of|kit with|with case|console \+|&\s*\d+\s*games)\b/i;
const REPLICA_RE = /\b(replica|fake|inspired by|dupe|unauthorized|ua\b|1:1|mirror quality)\b/i;
const PARTS_RE = /\b(for parts|parts only|not working|broken|as[- ]is)\b/i;

const PRODUCT_RULES = [
  { re: /\bplaystation\s*5\b|\bps5\b/i, brand: "Sony", model: "PlayStation 5", category: "electronics", productType: "console" },
  { re: /\bplaystation\s*4\b|\bps4\b/i, brand: "Sony", model: "PlayStation 4", category: "electronics", productType: "console" },
  { re: /\biphone\s*(\d{1,2})\b/i, brand: "Apple", model: "iPhone", category: "electronics", productType: "phone" },
  { re: /\bjordan\s*1\b|\baj1\b/i, brand: "Jordan", model: "Air Jordan 1", category: "sneakers", productType: "sneaker" },
  { re: /\bjordan\s*2\b|\baj2\b/i, brand: "Jordan", model: "Air Jordan 2", category: "sneakers", productType: "sneaker" },
  { re: /\bjordan\s*3\b|\baj3\b/i, brand: "Jordan", model: "Air Jordan 3", category: "sneakers", productType: "sneaker" },
  { re: /\bjordan\s*4\b|\baj4\b/i, brand: "Jordan", model: "Air Jordan 4", category: "sneakers", productType: "sneaker" },
  { re: /\bjordan\s*5\b|\baj5\b/i, brand: "Jordan", model: "Air Jordan 5", category: "sneakers", productType: "sneaker" },
  { re: /\bjordan\s*6\b|\baj6\b/i, brand: "Jordan", model: "Air Jordan 6", category: "sneakers", productType: "sneaker" },
  { re: /\bjordan\s*11\b|\baj11\b/i, brand: "Jordan", model: "Air Jordan 11", category: "sneakers", productType: "sneaker" },
  { re: /\bjordan\s*12\b|\baj12\b/i, brand: "Jordan", model: "Air Jordan 12", category: "sneakers", productType: "sneaker" },
  { re: /\bdunk\s+low\b/i, brand: "Nike", model: "Dunk Low", category: "sneakers", productType: "sneaker" },
  { re: /\bdunk\s+high\b/i, brand: "Nike", model: "Dunk High", category: "sneakers", productType: "sneaker" },
  { re: /\bair\s+force\s*1\b|\baf1\b/i, brand: "Nike", model: "Air Force 1", category: "sneakers", productType: "sneaker" },
  { re: /\brolex\s+submariner\b|\b126610ln\b/i, brand: "Rolex", model: "Submariner", category: "watches", productType: "watch" },
  { re: /\bnintendo\s*switch\b|\bswitch\s*oled\b/i, brand: "Nintendo", model: "Switch", category: "electronics", productType: "console" },
  { re: /\bpokemon\b|\bpokémon\b|\bcharizard\b/i, brand: "Pokemon", model: "Pokemon cards", category: "cards", productType: "collectible" },
  { re: /\bmacbook\b/i, brand: "Apple", model: "MacBook", category: "electronics", productType: "laptop" },
];

function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function nativeClassifyListing({ title = "", description = "" } = {}) {
  const text = `${title} ${description}`.trim();
  const labels = [];
  if (ACCESSORY_RE.test(text)) labels.push("accessory");
  if (BUNDLE_RE.test(text)) labels.push("bundle");
  if (REPLICA_RE.test(text)) labels.push("replica");
  if (PARTS_RE.test(text)) labels.push("parts");
  const completeProduct = labels.length === 0 && text.length >= 6;
  return {
    source: "savvy_native",
    completeProduct,
    accessory: labels.includes("accessory"),
    bundle: labels.includes("bundle"),
    replica: labels.includes("replica"),
    parts: labels.includes("parts"),
    labels: completeProduct ? ["complete_product"] : labels,
    confidence: labels.length ? "medium" : completeProduct ? "medium" : "low",
  };
}

export function nativeIdentifyProduct({ title = "", query = "" } = {}) {
  const raw = `${title || query}`.trim();
  for (const rule of PRODUCT_RULES) {
    if (rule.re.test(raw)) {
      return {
        source: "savvy_native",
        matchQuality: "high",
        brand: rule.brand,
        model: rule.model,
        category: rule.category,
        productType: rule.productType,
        confidence: "high",
        raw,
      };
    }
  }
  return {
    source: "savvy_native",
    matchQuality: raw.length > 12 ? "medium" : "low",
    brand: null,
    model: null,
    category: null,
    productType: null,
    confidence: raw.length > 12 ? "medium" : "low",
    raw,
  };
}

export function nativeSearchIntent(query = "") {
  const raw = String(query || "").trim();
  const lower = raw.toLowerCase();
  const size = (lower.match(/\b(?:size|sz)\s*([0-9]+(?:\.[0-9])?)\b/) || lower.match(/\b([0-9]{1,2}(?:\.[05])?)\s*(?:m|w|us)\b/))?.[1] || null;
  const budget = money(
    (lower.match(/\$\s*([0-9]{2,5}(?:\.[0-9]{1,2})?)/) ||
      lower.match(/\b(?:under|below|max)\s*\$?\s*([0-9]{2,5}(?:\.[0-9]{1,2})?)/) ||
      [])[1]
  );
  const identity = nativeIdentifyProduct({ query: raw });
  return {
    source: "savvy_native",
    query: raw,
    brand: identity.brand,
    model: identity.model,
    category: identity.category,
    productType: identity.productType,
    size,
    maxPrice: budget,
    condition: /\bnew\b/.test(lower) ? "new" : /\bused\b/.test(lower) ? "used" : null,
    authenticityRequired: /\bauthentic|authenticated|legit\b/.test(lower),
    accessoryIntent: ACCESSORY_RE.test(lower),
  };
}

export function nativeBestMoveExplanation(evidence = {}) {
  const facts = [];
  const price = money(evidence.price ?? evidence.currentBidPrice ?? evidence.buyNowPrice);
  const market = money(evidence.marketValue);
  const bids = money(evidence.bidCount);
  const seconds = money(evidence.secondsRemaining);
  if (price != null) facts.push(`Listed at $${price.toFixed(2)}`);
  if (market != null) facts.push(`Marketplace market value is $${market.toFixed(2)}`);
  if (bids != null) facts.push(`${bids} bid${bids === 1 ? "" : "s"} so far`);
  if (seconds != null && seconds > 0) facts.push(`${Math.max(1, Math.round(seconds / 60))} minutes remaining`);
  if (evidence.condition) facts.push(`Condition: ${evidence.condition}`);
  if (evidence.itemId) facts.push(`Listing ${evidence.itemId}`);
  return {
    source: "savvy_native",
    explanation: facts.length
      ? `Savvy ranked this listing from marketplace evidence only: ${facts.join("; ")}.`
      : "Savvy could not explain this Best Move because marketplace evidence was incomplete.",
    citedFacts: facts,
    fabricated: false,
  };
}
