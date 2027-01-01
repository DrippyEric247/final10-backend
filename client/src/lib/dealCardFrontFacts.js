import { extractListingIdentity } from "@savvy/core/marketplaceIntelligence";

const NOT_SPECIFIED = "Not specified";

function clean(value) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text || null;
}

function shown(value) {
  return clean(value) || NOT_SPECIFIED;
}

export function aspectMap(listing) {
  const aspects = {};
  const raw = listing?.aspects;
  if (Array.isArray(raw)) {
    raw.forEach((row) => {
      const name = clean(row?.name || row?.localizedName);
      const values = Array.isArray(row?.values)
        ? row.values.map((entry) => clean(entry?.value || entry)).filter(Boolean)
        : [];
      const value = clean(row?.value) || (values.length ? values.join(", ") : null);
      if (name && value) aspects[name.toLowerCase()] = value;
    });
  } else if (raw && typeof raw === "object") {
    Object.entries(raw).forEach(([key, value]) => {
      const text = clean(value);
      if (text) aspects[String(key).toLowerCase()] = text;
    });
  }
  return aspects;
}

function lookup(aspects, names) {
  for (const name of names) {
    if (aspects[name]) return aspects[name];
  }
  return null;
}

export function cardCategory(listing = {}, identity = {}) {
  const blob = `${listing.category || ""} ${identity.category || ""}`.toLowerCase();
  if (/sneaker|shoe|footwear/.test(blob)) return "sneakers";
  if (/cloth|apparel|shirt|pant|jean|dress|jacket|hoodie/.test(blob)) return "clothing";
  return "general";
}

function money(price, currency) {
  if ((typeof price !== "number" && typeof price !== "string") || String(price).trim() === "") return null;
  const amount = Number(price);
  if (!Number.isFinite(amount)) return null;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(amount);
  } catch {
    return `$${amount}`;
  }
}

function shippingText(listing, totalCost) {
  const summary = clean(listing.shippingSummary);
  if (summary) return summary;
  if (listing.freeShipping === true) return "Free shipping";
  const rawCost = clean(listing.shippingCost) ?? clean(totalCost?.shipping);
  if (rawCost !== null && Number(rawCost) === 0) return "Free shipping";
  const cost = money(rawCost, listing.currency);
  return cost ? `Shipping ${cost}` : null;
}

function listingTitleText(intelligence) {
  const listing = intelligence?.listing || {};
  return (
    clean(listing.title)
    || clean(listing.name)
    || clean(listing.listingTitle)
    || clean(intelligence?.title)
    || null
  );
}

export function dealCardFrontFacts(intelligence) {
  const listing = intelligence?.listing || {};
  const identity = intelligence?.productIdentity || {};
  const aspects = aspectMap(listing);
  const extracted = extractListingIdentity({
    title: listingTitleText(intelligence),
    shortDescription: listing.shortDescription,
    brand: identity.brand || listing.brand,
    model: identity.model || listing.model,
    size: listing.size,
    aspects: listing.aspects,
    condition: listing.condition,
    category: listing.category || identity.category,
  });
  const category = cardCategory(listing, { ...identity, category: identity.category || extracted.category });
  const spec = (label, value) => ({ label, value: shown(value) });
  const size = lookup(aspects, ["size", "clothing size"]) || clean(listing.size) || (!extracted.sizeAmbiguous ? extracted.size : null);
  const shoeSize = lookup(aspects, ["shoe size", "us shoe size"]) || (!extracted.sizeAmbiguous ? extracted.size : null);
  const specs = category === "clothing"
    ? [
        spec("Size", size),
        spec("Waist", lookup(aspects, ["waist", "waist size"])),
        spec("Inseam", lookup(aspects, ["inseam"])),
        spec("Fit", lookup(aspects, ["fit", "fit type"])),
      ]
    : category === "sneakers"
      ? [spec("Shoe size", shoeSize || size)]
      : [
          ...(shoeSize ? [spec("Shoe size", shoeSize)] : size ? [spec("Size", size)] : []),
          spec("Category", clean(listing.category) || clean(identity.category)),
        ];

  const description = clean(listing.shortDescription);
  const brand = clean(identity.brand) || lookup(aspects, ["brand"]) || clean(listing.brand) || extracted.brand;
  const model = clean(identity.model) || lookup(aspects, ["model"]) || clean(listing.model) || extracted.model;
  return {
    title: shown(listingTitleText(intelligence)),
    price: shown(money(listing.price, listing.currency)),
    brand: shown(brand),
    model: shown(model),
    specs,
    condition: shown(listing.condition),
    description: description ? description.slice(0, 280) : NOT_SPECIFIED,
    shipping: shown(shippingText(listing, intelligence?.totalCost)),
    category,
    provenance: {
      brand: brand ? identity.brandSource || extracted.brandSource || (lookup(aspects, ["brand"]) ? "ebay_item_specifics" : listing.brand ? "listing" : null) : null,
      model: model ? identity.modelSource || extracted.modelSource || (lookup(aspects, ["model"]) ? "ebay_item_specifics" : listing.model ? "listing" : null) : null,
      size: extracted.sizeAmbiguous ? extracted.sizeReason : extracted.sizeSource,
      description: description ? "listing" : null,
    },
  };
}
